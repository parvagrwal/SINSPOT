import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ApiClientError,
  buildRetryTapFeedback,
  initResponseToScreenState,
  mergeTapResponse,
  shouldRetryTapError,
  toMockErrorNotice,
} from '../src/client/lib/api';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { puzzleForDay } from '../src/server/core/generator';
import { ensureDailyPost } from '../src/server/core/post';
import {
  REDIS_KEYS,
  type Kv,
  type KvSetOptions,
  type KvZMember,
  type KvZRangeOptions,
} from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type {
  ApiErrorResponse,
  FinishResponse,
  HintResponse,
  InitResponse,
  TapResponse,
} from '../src/shared/api';

function createWriteFailingKv(inner: Kv, shouldFailWrite: () => boolean): Kv {
  const failIfNeeded = () => {
    if (shouldFailWrite()) {
      throw new Error('ERR max daily request quota exceeded');
    }
  };

  return {
    get: (key) => inner.get(key),
    set: async (key: string, value: string, options?: KvSetOptions) => {
      failIfNeeded();
      return inner.set(key, value, options);
    },
    del: async (...keys: string[]) => {
      failIfNeeded();
      return inner.del(...keys);
    },
    expire: async (key: string, ttlSeconds: number) => {
      failIfNeeded();
      return inner.expire(key, ttlSeconds);
    },
    incrBy: async (key: string, delta: number) => {
      failIfNeeded();
      return inner.incrBy(key, delta);
    },
    hGet: (key, field) => inner.hGet(key, field),
    hSet: async (key: string, fieldValues: Readonly<Record<string, string>>) => {
      failIfNeeded();
      return inner.hSet(key, fieldValues);
    },
    hSetNX: async (key: string, field: string, value: string) => {
      failIfNeeded();
      return inner.hSetNX(key, field, value);
    },
    hDel: async (key: string, ...fields: string[]) => {
      failIfNeeded();
      return inner.hDel(key, ...fields);
    },
    watchClaimHashField: async (key: string, field: string, value: string) => {
      failIfNeeded();
      return inner.watchClaimHashField(key, field, value);
    },
    hGetAll: (key) => inner.hGetAll(key),
    hIncrBy: async (key: string, field: string, delta: number) => {
      failIfNeeded();
      return inner.hIncrBy(key, field, delta);
    },
    zAdd: async (key: string, member: string, score: number) => {
      failIfNeeded();
      return inner.zAdd(key, member, score);
    },
    zRange: (key: string, start: number, stop: number, options?: KvZRangeOptions): Promise<readonly KvZMember[]> =>
      inner.zRange(key, start, stop, options),
  };
}

function listFilesRecursive(dir: string, exts: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, exts));
    } else if (exts.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

test('T29 Redis write quota failures degrade gracefully to saved: false across init, tap, hint, finish, and vote', async () => {
  const nowMs = Date.parse('2026-12-08T12:00:00Z'); // Day 5
  const backingKv = new MemoryKv(() => nowMs);
  let failWrites = true;
  const kv = createWriteFailingKv(backingKv, () => failWrites);

  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      postId: 't3_quota_today',
      postDataDay: 5,
      userId: 't2_quota_player',
      username: 'quota_player',
    },
  });

  // Pre-seed today postMap without meta so init tests its best-effort meta backfill under quota failure
  await backingKv.hSet(REDIS_KEYS.postMap, { '5': 't3_quota_today' });

  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));
  const puzzle = puzzleForDay(5);

  // 1. GET /api/init still succeeds 200 even when savePostMeta throws
  const initRes = await app.request('/api/init');
  assert.equal(initRes.status, 200);
  let initPayload = (await initRes.json()) as InitResponse;
  assert.equal(initPayload.day, 5);
  assert.equal(initPayload.puzzle.sinCount, puzzle.sins.length);

  // 2. POST /api/hint degrades gracefully without 500 when saveSession write throws
  const hintRes = await app.request('/api/hint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5 }),
  });
  assert.equal(hintRes.status, 200);
  const hintPayload = (await hintRes.json()) as HintResponse;
  assert.ok(hintPayload.targetId);
  assert.ok(hintPayload.hintText);

  // 3. POST /api/tap mid-round degrades cleanly with saved: false
  const midTapRes = await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 5,
      targetId: puzzle.sins[0]!.targetId,
      elapsedMs: 1200,
    }),
  });
  assert.equal(midTapRes.status, 200);
  const midTapPayload = (await midTapRes.json()) as TapResponse;
  assert.equal(midTapPayload.outcome, 'hit');
  assert.equal(midTapPayload.saved, false);

  // Allow intermediate taps to persist so we can drive the final round completion under quota exhaustion
  failWrites = false;
  for (let i = 0; i < puzzle.sins.length - 1; i += 1) {
    const r = await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        day: 5,
        targetId: puzzle.sins[i]!.targetId,
        elapsedMs: 4000 + i * 500,
      }),
    });
    assert.equal(r.status, 200);
    initPayload = mergeTapResponse(initPayload, (await r.json()) as TapResponse);
  }

  // 4. Final tap fails on Redis persistence -> completes client round cleanly with saved: false and full reveal
  failWrites = true;
  const finalSin = puzzle.sins[puzzle.sins.length - 1]!;
  const finalTapRes = await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 5,
      targetId: finalSin.targetId,
      elapsedMs: 12_000,
    }),
  });
  assert.equal(finalTapRes.status, 200);
  const finalTapPayload = (await finalTapRes.json()) as TapResponse;
  assert.equal(finalTapPayload.completed, true);
  assert.equal(finalTapPayload.saved, false);
  assert.equal(finalTapPayload.revealedSins.length, puzzle.sins.length);

  const mergedCompleted = mergeTapResponse(initPayload, finalTapPayload);
  const screenState = initResponseToScreenState(mergedCompleted, {
    surfaceMode: 'expanded',
    saved: finalTapPayload.saved !== false,
  });
  assert.equal(screenState.round.saved, false);

  // 5. POST /api/finish (give-up) degrades gracefully to saved: false on write quota failure
  const guestHeaders = { 'Content-Type': 'application/json', 'x-sinspot-guest': 'guest_finish_quota' };
  const finishRes = await app.request('/api/finish', {
    method: 'POST',
    headers: guestHeaders,
    body: JSON.stringify({
      day: 5,
      reason: 'give-up',
      elapsedMs: 9000,
    }),
  });
  assert.equal(finishRes.status, 200);
  const finishPayload = (await finishRes.json()) as FinishResponse;
  assert.equal(finishPayload.round.status, 'gave-up');
  assert.equal(finishPayload.saved, false);
  assert.equal(finishPayload.revealedSins.length, puzzle.sins.length);

  // 6. POST /api/vote returns structured 503 RATE_LIMITED rather than unhandled 500
  const voteRes = await app.request('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, sinId: puzzle.sins[0]!.id }),
  });
  assert.equal(voteRes.status, 503);
  const voteErr = (await voteRes.json()) as ApiErrorResponse;
  assert.equal(voteErr.type, 'error');
  assert.equal(voteErr.code, 'RATE_LIMITED');
});

test('T29 missing postData falls back through postMeta then todayDay, and onPostDelete cleans missing-meta & bare IDs', async () => {
  const nowMs = Date.parse('2026-12-08T12:00:00Z'); // Day 5
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', userId: 't2_mod', username: 'mod_parv' },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  // Ensure Day 2 post and Day 5 post both exist
  const day2Created = await ensureDailyPost(reddit, { kv, day: 2, nowMs });
  const day5Created = await ensureDailyPost(reddit, { kv, day: 5, nowMs });
  assert.equal(day2Created.day, 2);
  assert.equal(day5Created.day, 5);
  const day2PostId = day2Created.created ? day2Created.post.id : day2Created.postId;
  const day5PostId = day5Created.created ? day5Created.post.id : day5Created.postId;

  // A. Missing postData (null) with valid Day 2 postId resolves Day 2 via postMeta fallback
  reddit.setContext({ postId: day2PostId, postDataDay: null });
  const fallbackMetaInit = await app.request('/api/init');
  assert.equal(fallbackMetaInit.status, 200);
  const metaPayload = (await fallbackMetaInit.json()) as InitResponse;
  assert.equal(metaPayload.day, 2);
  assert.equal(metaPayload.isPractice, true);

  // B. Missing postData AND missing postId/postMeta resolves cleanly to todayDay (Day 5)
  reddit.setContext({ postId: 't3_unknown_deleted', postDataDay: null });
  const fallbackTodayInit = await app.request('/api/init');
  assert.equal(fallbackTodayInit.status, 200);
  const todayPayload = (await fallbackTodayInit.json()) as InitResponse;
  assert.equal(todayPayload.day, 5);
  assert.equal(todayPayload.isPractice, false);

  // C. Delete Day 5 postMeta prematurely, then send bare postId (no `t3_` prefix) to on-post-delete
  await kv.del(REDIS_KEYS.postMeta(day5PostId));
  const bareId = day5PostId.replace(/^t3_/, '');
  const delRes = await app.request('/internal/triggers/on-post-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'PostDelete', postId: bareId }),
  });
  assert.equal(delRes.status, 200);
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, '5'), null);

  // Subsequent ensureDailyPost heals Day 5 with a new post
  const healed = await ensureDailyPost(reddit, { kv, day: 5, nowMs });
  assert.equal(healed.status, 'created');
  const healedPostId = healed.created ? healed.post.id : healed.postId;
  assert.notEqual(healedPostId, day5PostId);

  // D. on-post-delete catches KV write errors without returning HTTP 500
  let blowUp = true;
  const faultyApp = createServerApp(() => ({
    kv: createWriteFailingKv(kv, () => blowUp),
    reddit,
    nowMs: () => nowMs,
  }));
  const faultyDel = await faultyApp.request('/internal/triggers/on-post-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'PostDelete', postId: healedPostId }),
  });
  assert.equal(faultyDel.status, 200);
  blowUp = false;
});

test('T29 client retry helpers build non-strike offline MarginNote feedback and dynamic subreddit notices', () => {
  assert.equal(shouldRetryTapError(new ApiClientError('NETWORK_ERROR', 0, 'offline')), true);
  assert.equal(shouldRetryTapError(new ApiClientError('INTERNAL', 503, 'upstream error')), true);
  assert.equal(shouldRetryTapError(new ApiClientError('ROUND_LOCKED', 409, 'locked')), false);
  assert.equal(shouldRetryTapError(new ApiClientError('BAD_REQUEST', 400, 'invalid')), false);
  assert.equal(shouldRetryTapError(new TypeError('Failed to fetch')), true);

  const retryFeedback = buildRetryTapFeedback('n_cta', new ApiClientError('NETWORK_ERROR', 0, 'Failed to fetch'));
  assert.equal(retryFeedback.kind, 'retry');
  assert.equal(retryFeedback.spec, 'RETRY TAP');
  assert.equal(retryFeedback.targetElementId, 'n_cta');

  const notice = toMockErrorNotice(new ApiClientError('NETWORK_ERROR', 0, 'offline'), {
    subredditName: 'sinspot_dev',
  });
  assert.equal(notice.code, 'network');
  assert.equal(notice.secondaryLabel, 'Open r/sinspot_dev');
});

test('T29 Devvit compliance sweep: no free-text inputs, no prohibited APIs/URLs, no @devvit/web/client leaks, and clean README', () => {
  const root = process.cwd();
  const srcFiles = listFilesRecursive(
    path.join(root, 'src'),
    new Set(['.ts', '.tsx', '.css', '.html']),
  );
  assert.ok(srcFiles.length > 20);

  const urlRegex = /https?:\/\/[^\s"'`)<>]+/g;

  for (const file of srcFiles) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');

    assert.equal(content.includes('@devvit/public-api'), false, `${rel} must not use @devvit/public-api`);
    assert.equal(/runAs\s*:\s*['"]USER['"]/.test(content), false, `${rel} must never use runAs: 'USER'`);
    assert.equal(/<(input|textarea)\b/i.test(content), false, `${rel} must not render free-text HTML inputs`);
    assert.equal(/contentEditable/i.test(content), false, `${rel} must not enable contentEditable`);

    if (rel.startsWith('src/server/')) {
      assert.equal(/\bfetch\s*\(/.test(content), false, `${rel} must not perform server-side external fetch()`);
    }

    if (rel.startsWith('src/client/') && rel !== 'src/client/lib/host.ts') {
      assert.equal(
        content.includes('@devvit/web/client'),
        false,
        `${rel} must isolate @devvit/web/client imports inside src/client/lib/host.ts`,
      );
    }

    const urls = content.match(urlRegex) ?? [];
    for (const url of urls) {
      const allowed =
        url.startsWith('https://www.reddit.com') ||
        url.startsWith('https://reddit.com') ||
        url.startsWith('http://www.w3.org/');
      assert.equal(allowed, true, `${rel} contains disallowed external URL: ${url}`);
    }
  }

  const devvitJson = fs.readFileSync(path.join(root, 'devvit.json'), 'utf8');
  assert.equal(/runAs\s*:\s*['"]USER['"]/.test(devvitJson), false);

  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.equal(readme.includes('Devvit React Starter'), false);
  assert.equal(readme.includes('Node 22'), false);
  assert.ok(readme.includes('# SINSPOT'));
  assert.ok(readme.includes('devvit upload'));
});
