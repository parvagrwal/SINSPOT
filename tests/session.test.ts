import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { puzzleForDay } from '../src/server/core/generator';
import { createPost } from '../src/server/core/post';
import {
  applyFinish,
  applyGiveUp,
  applyHint,
  applyTap,
  clampElapsedMs,
  createInitialSession,
  isTerminalStatus,
  resolveAncestorSinHit,
  toRoundSnapshot,
} from '../src/server/core/session';
import {
  REDIS_KEYS,
  SESSION_TTL_SECONDS,
  loadSession,
  saveSession,
} from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import { MAX_SESSION_ELAPSED_MS, MAX_STRIKES } from '../src/shared/config';
import type { SceneNode } from '../src/shared/scene';

function findNonSinNodeId(puzzle: ReturnType<typeof puzzleForDay>): string {
  const stack: SceneNode[] = [puzzle.scene.root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (
      cur.id !== puzzle.scene.root.id &&
      !resolveAncestorSinHit(cur.id, puzzle)
    ) {
      return cur.id;
    }
    if ('children' in cur && Array.isArray(cur.children)) {
      for (const c of cur.children) stack.push(c);
    }
  }
  throw new Error('Expected at least one non-sin node in puzzle scene');
}

function findDescendantNodeId(root: SceneNode, targetContainerId: string): string | null {
  function findNode(n: SceneNode): SceneNode | null {
    if (n.id === targetContainerId) return n;
    if ('children' in n && Array.isArray(n.children)) {
      for (const c of n.children) {
        const res = findNode(c);
        if (res) return res;
      }
    }
    return null;
  }
  const container = findNode(root);
  if (!container || !('children' in container) || container.children.length === 0) {
    return null;
  }
  const child = container.children[0]!;
  return child.id;
}

test('T15 core architecture: zero @devvit/* imports anywhere inside src/server/core/', () => {
  const coreDir = path.resolve(process.cwd(), 'src', 'server', 'core');
  const files = fs.readdirSync(coreDir).filter((f) => f.endsWith('.ts'));
  assert.ok(files.length >= 4);
  for (const file of files) {
    const content = fs.readFileSync(path.join(coreDir, file), 'utf8');
    const stripped = content
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    assert.ok(
      !stripped.includes('@devvit/'),
      `Boundary violation: src/server/core/${file} must not import @devvit/*`,
    );
  }
});

test('T15 session: hit, ancestor-chain hit, duplicate hit, and clean-sweep immutability', () => {
  // Day 13 or scan days 0..20 to find a puzzle containing a sin container with children
  let puzzleWithContainer = puzzleForDay(0);
  let childOfSin: string | null = null;
  let parentSinId: string | null = null;
  for (let d = 0; d < 20; d += 1) {
    const p = puzzleForDay(d);
    for (const s of p.sins) {
      const desc = findDescendantNodeId(p.scene.root, s.targetId);
      if (desc) {
        puzzleWithContainer = p;
        childOfSin = desc;
        parentSinId = s.id;
        break;
      }
    }
    if (childOfSin) break;
  }
  assert.ok(childOfSin && parentSinId, 'Expected at least one container sin in days 0..19');

  const initial = createInitialSession(puzzleWithContainer.day);
  const initialSnapshot = JSON.stringify(initial);

  // Tap deep descendant -> hits owning parent sin
  const hit1 = applyTap(initial, puzzleWithContainer, {
    targetId: childOfSin,
    elapsedMs: 1200,
    nowMs: 1_000_000,
  });
  assert.equal(hit1.outcome, 'hit');
  assert.equal(hit1.sin?.id, parentSinId);
  assert.equal(hit1.lockRejected, false);
  assert.equal(hit1.session.status, 'in-progress');
  assert.equal(hit1.session.startedAtMs, 1_000_000);
  assert.deepEqual(hit1.session.foundSinIds, [parentSinId]);
  assert.deepEqual(hit1.session.tapHistory, ['found']);
  assert.equal(JSON.stringify(initial), initialSnapshot, 'applyTap mutated input session');

  // Tapping the same sin directly or via descendant is an idempotent duplicate (no penalty)
  const parentTargetId = puzzleWithContainer.sins.find((s) => s.id === parentSinId)!.targetId;
  const dup = applyTap(hit1.session, puzzleWithContainer, {
    targetId: parentTargetId,
    elapsedMs: 2400,
    nowMs: 1_001_200,
  });
  assert.equal(dup.outcome, 'duplicate');
  assert.equal(dup.sin?.id, parentSinId);
  assert.equal(dup.session.strikes, 0);
  assert.deepEqual(dup.session.foundSinIds, [parentSinId]);
  assert.deepEqual(dup.session.tapHistory, ['found']);

  // Find remaining sins to reach clean-sweep
  let state = dup.session;
  const remaining = puzzleWithContainer.sins.filter((s) => s.id !== parentSinId);
  for (let i = 0; i < remaining.length; i += 1) {
    const res = applyTap(state, puzzleWithContainer, {
      targetId: remaining[i]!.targetId,
      elapsedMs: 3000 + i * 1000,
      nowMs: 1_002_000 + i * 1000,
    });
    assert.equal(res.outcome, 'hit');
    state = res.session;
    if (i === remaining.length - 1) {
      assert.equal(res.completedNow, true);
      assert.equal(state.status, 'clean-sweep');
      assert.ok(state.finishedAtMs !== null);
    }
  }

  // Post-finish tap must be ignored safely
  const postTap = applyTap(state, puzzleWithContainer, {
    targetId: findNonSinNodeId(puzzleWithContainer),
    elapsedMs: 99_000,
    nowMs: 1_099_000,
  });
  assert.equal(postTap.lockRejected, true);
  assert.deepEqual(postTap.session, state);

  // Idempotent finish on terminal round returns completedNow=false without overwriting finishedAtMs
  const refFinish = applyFinish(state, puzzleWithContainer, {
    reason: 'give-up',
    elapsedMs: 999_999,
    nowMs: 9_999_999,
  });
  assert.equal(refFinish.completedNow, false);
  assert.deepEqual(refFinish.session, state);
});

test('T15 session: 3 misses end round as struck-out and give-up is idempotent', () => {
  const puzzle = puzzleForDay(4); // Monday (3x L1)
  const safeDecoy = findNonSinNodeId(puzzle);

  let state = createInitialSession(puzzle.day);
  for (let i = 1; i <= MAX_STRIKES; i += 1) {
    const res = applyTap(state, puzzle, {
      targetId: safeDecoy,
      elapsedMs: i * 1500,
      nowMs: 5_000_000 + i * 1500,
    });
    assert.equal(res.outcome, 'miss');
    assert.equal(res.sin, null);
    assert.equal(res.session.strikes, i);
    state = res.session;
    if (i < MAX_STRIKES) {
      assert.equal(state.status, 'in-progress');
      assert.equal(res.completedNow, false);
    } else {
      assert.equal(state.status, 'struck-out');
      assert.equal(res.completedNow, true);
      assert.equal(isTerminalStatus(state.status), true);
    }
  }
  assert.deepEqual(state.tapHistory, ['strike', 'strike', 'strike']);

  // Mid-round give-up scenario
  const mid = applyTap(createInitialSession(puzzle.day), puzzle, {
    targetId: puzzle.sins[0]!.targetId,
    elapsedMs: 4000,
    nowMs: 2_000_000,
  }).session;
  const gaveUp1 = applyGiveUp(mid, { elapsedMs: 6500, nowMs: 2_002_500 });
  assert.equal(gaveUp1.completedNow, true);
  assert.equal(gaveUp1.session.status, 'gave-up');
  assert.deepEqual(gaveUp1.session.foundSinIds, [puzzle.sins[0]!.id]);
  assert.equal(gaveUp1.session.finishedAtMs, 2_002_500);

  const gaveUp2 = applyGiveUp(gaveUp1.session, { elapsedMs: 99_999, nowMs: 9_999_999 });
  assert.equal(gaveUp2.completedNow, false);
  assert.deepEqual(gaveUp2.session, gaveUp1.session);

  // Server-authoritative complete check: premature 'complete' becomes 'gave-up'
  const premature = applyFinish(mid, puzzle, {
    reason: 'complete',
    elapsedMs: 7000,
    nowMs: 2_003_000,
  });
  assert.equal(premature.completedNow, true);
  assert.equal(premature.session.status, 'gave-up');
});

test('T15 session: elapsed clamp and idle hint idempotency', () => {
  assert.equal(clampElapsedMs(-500), 0);
  assert.equal(clampElapsedMs(Number.NaN, 12_000), 12_000);
  assert.equal(clampElapsedMs(8_000, 12_000), 12_000); // monotonic floor
  assert.equal(clampElapsedMs(MAX_SESSION_ELAPSED_MS + 50_000, 1000), MAX_SESSION_ELAPSED_MS);

  const puzzle = puzzleForDay(5);
  const s0 = createInitialSession(puzzle.day);
  const h1 = applyHint(s0, puzzle);
  assert.equal(h1.session.hintUsed, true);
  assert.equal(h1.targetSin?.id, puzzle.sins[0]!.id);

  // Idempotent repeat returns same hinted target
  const h2 = applyHint(h1.session, puzzle);
  assert.equal(h2.targetSin?.id, h1.targetSin?.id);

  // Snapshot mapper preserves public fields without adding extra keys
  const snap = toRoundSnapshot(h2.session);
  assert.equal(snap.hintUsed, true);
  assert.equal(snap.hintedTargetId, h1.targetSin?.targetId);
});

test('T15 adapters: MemoryKv, MemoryRedditApi, SessionStore, and createPost work seamlessly', async () => {
  let now = 1_700_000_000_000;
  const kv = new MemoryKv(() => now);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', userId: 't2_parv', username: 'parv' },
    settings: { dayOffset: 0 },
  });

  // NX lock + hash + zset behavior
  assert.equal(await kv.hSetNX(REDIS_KEYS.postMap, '5', 'pending'), true);
  assert.equal(await kv.hSetNX(REDIS_KEYS.postMap, '5', 'other'), false);
  await kv.hSet(REDIS_KEYS.postMap, { '5': 't3_abc' });
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, '5'), 't3_abc');
  assert.equal(await kv.hIncrBy(REDIS_KEYS.dayStats(5), 'plays', 2), 2);
  await kv.zAdd(REDIS_KEYS.dayLeaders(5), 't2_u1', 12000);
  await kv.zAdd(REDIS_KEYS.dayLeaders(5), 't2_u2', 9500);
  const leaders = await kv.zRange(REDIS_KEYS.dayLeaders(5), 0, 2);
  assert.deepEqual(
    leaders.map((l) => l.member),
    ['t2_u2', 't2_u1'],
  );

  // Session save / load / 90-day TTL expiration
  const s = createInitialSession(5);
  await saveSession(kv, 't2_parv', s);
  const loaded = await loadSession(kv, 't2_parv', 5);
  assert.deepEqual(loaded, s);

  now += SESSION_TTL_SECONDS * 1000 + 1;
  assert.equal(await loadSession(kv, 't2_parv', 5), null);

  // Core post creation uses pure RedditApi seam
  const created = await createPost(reddit, { day: 5 });
  assert.ok(created.id.startsWith('t3_'));
  assert.equal(reddit.posts.length, 1);
});

test('T15 server Hono routes return 0 server 500s across api, menu, scheduler, and triggers', async () => {
  const kv = new MemoryKv();
  const reddit = new MemoryRedditApi();
  const app = createServerApp(() => ({ kv, reddit }));

  const pingRes = await app.request('/api/ping');
  assert.equal(pingRes.status, 200);
  assert.deepEqual(await pingRes.json(), { type: 'ping', result: 'pong' });

  const tplRes = await app.request('/api/t12/templates');
  assert.equal(tplRes.status, 200);
  const tplBody = (await tplRes.json()) as { templates: unknown[] };
  assert.equal(tplBody.templates.length, 14);

  const initStub = await app.request('/api/init');
  assert.equal(initStub.status, 501);

  const dailyRes = await app.request('/internal/scheduler/daily-post', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'daily-post', data: {} }),
  });
  assert.equal(dailyRes.status, 200);

  const healRes = await app.request('/internal/scheduler/heal-post', { method: 'POST' });
  assert.equal(healRes.status, 200);

  const installRes = await app.request('/internal/triggers/on-app-install', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'AppInstall' }),
  });
  assert.equal(installRes.status, 200);
  assert.equal(reddit.posts.length, 1);

  const upgradeRes = await app.request('/internal/triggers/on-app-upgrade', { method: 'POST' });
  assert.equal(upgradeRes.status, 200);

  const delRes = await app.request('/internal/triggers/on-post-delete', { method: 'POST' });
  assert.equal(delRes.status, 200);

  const menuRes = await app.request('/internal/menu/post-create', { method: 'POST' });
  assert.equal(menuRes.status, 200);
  assert.equal(reddit.posts.length, 2);

  const missingRes = await app.request('/api/does-not-exist');
  assert.equal(missingRes.status, 404);
});
