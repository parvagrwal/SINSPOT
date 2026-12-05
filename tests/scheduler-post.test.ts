import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseAppConfigJson } from '@devvit/shared-types/schemas/config-file.v1.js';
import type { UiResponse } from '@devvit/web/shared';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { ensureDailyPost } from '../src/server/core/post';
import { POST_LOCK_TTL_SECONDS, REDIS_KEYS, type Kv } from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type { InitResponse } from '../src/shared/api';

test('T19 devvit.json declares valid scheduler tasks, triggers, forms, and mod menu items', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'devvit.json'), 'utf8');
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const config = parseAppConfigJson(parsed as never, false);

  assert.equal(config.scheduler?.tasks['daily-post']?.cron, '5 0 * * *');
  assert.equal(
    config.scheduler?.tasks['daily-post']?.endpoint,
    '/internal/scheduler/daily-post',
  );
  assert.equal(config.scheduler?.tasks['heal-post']?.cron, '25 * * * *');
  assert.equal(
    config.scheduler?.tasks['heal-post']?.endpoint,
    '/internal/scheduler/heal-post',
  );

  assert.equal(config.triggers?.onAppInstall, '/internal/triggers/on-app-install');
  assert.equal(config.triggers?.onAppUpgrade, '/internal/triggers/on-app-upgrade');
  assert.equal(config.triggers?.onPostDelete, '/internal/triggers/on-post-delete');

  assert.equal(config.forms?.specificDayForm, '/internal/form/post-specific');

  const labels = config.menu?.items.map((item) => item.label) ?? [];
  assert.deepEqual(labels, [
    "Post today's Sinspot",
    'Post a specific Sinspot',
    "Reset today's Sinspot",
  ]);
});

test('T19 double-fire across daily-post, heal-post, and triggers creates strictly 1 post', async () => {
  const nowMs = Date.parse('2026-12-08T00:05:00Z'); // Day 5
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', userId: 't2_mod', username: 'mod_parv' },
  });

  // Simulate small async delay in submitCustomPost so Promise.all collides cleanly
  const baseSubmit = reddit.submitCustomPost.bind(reddit);
  reddit.submitCustomPost = async (opts) => {
    await Promise.resolve();
    return baseSubmit(opts);
  };

  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  const responses = await Promise.all([
    app.request('/internal/scheduler/daily-post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'daily-post' }),
    }),
    app.request('/internal/scheduler/daily-post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'daily-post' }),
    }),
    app.request('/internal/scheduler/heal-post', { method: 'POST' }),
    app.request('/internal/triggers/on-app-install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'AppInstall' }),
    }),
    app.request('/internal/triggers/on-app-upgrade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'AppUpgrade' }),
    }),
  ]);

  for (const r of responses) {
    assert.equal(r.status, 200);
  }
  assert.equal(reddit.posts.length, 1);

  const createdPost = reddit.posts[0]!;
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, '5'), createdPost.id);

  // Calling "Post today's Sinspot" navigates to existing post instead of creating a second one
  const menuToday = await app.request('/internal/menu/post-today', { method: 'POST' });
  assert.equal(menuToday.status, 200);
  const menuUi = (await menuToday.json()) as UiResponse;
  assert.ok(typeof menuUi.navigateTo === 'string' && menuUi.navigateTo.includes('t3_mem') === false);
  assert.equal(reddit.posts.length, 1);

  // Logged-out visitor on the daily post receives playable /api/init (status 200)
  reddit.setContext({
    postId: createdPost.id,
    postDataDay: 5,
    userId: null,
    username: null,
  });
  const guestInitRes = await app.request('/api/init');
  assert.equal(guestInitRes.status, 200);
  const guestInit = (await guestInitRes.json()) as InitResponse;
  assert.equal(guestInit.day, 5);
  assert.equal(guestInit.isPractice, false);
  assert.equal(guestInit.user.authenticated, false);
});

test('T19 hSetNX lock falls back cleanly to watch/multi/exec and handles lock release/stale recovery', async () => {
  let nowMs = Date.parse('2026-12-08T00:05:00Z');
  const backing = new MemoryKv(() => nowMs);
  let watchCalls = 0;

  const fallbackKv: Kv = {
    get: backing.get.bind(backing),
    set: backing.set.bind(backing),
    del: backing.del.bind(backing),
    expire: backing.expire.bind(backing),
    incrBy: backing.incrBy.bind(backing),
    hGet: backing.hGet.bind(backing),
    hSet: backing.hSet.bind(backing),
    hSetNX: async () => {
      throw new Error('HSETNX disabled in simulated cluster');
    },
    hDel: backing.hDel.bind(backing),
    watchClaimHashField: async (key, field, value) => {
      watchCalls += 1;
      return backing.watchClaimHashField(key, field, value);
    },
    hGetAll: backing.hGetAll.bind(backing),
    hIncrBy: backing.hIncrBy.bind(backing),
    zAdd: backing.zAdd.bind(backing),
    zRange: backing.zRange.bind(backing),
  };

  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily' },
  });

  // 1. Failing submit releases lock cleanly so subsequent run succeeds
  const origSubmit = reddit.submitCustomPost.bind(reddit);
  let shouldFail = true;
  reddit.submitCustomPost = async (opts) => {
    if (shouldFail) throw new Error('Simulated Reddit blip');
    return origSubmit(opts);
  };

  await assert.rejects(() =>
    ensureDailyPost(reddit, { kv: fallbackKv, nowMs, lockToken: 'attempt-1' }),
  );
  assert.equal(watchCalls, 1);
  assert.equal(await fallbackKv.hGet(REDIS_KEYS.postMap, '5'), null);

  // 2. Concurrent calls via watch fallback create strictly 1 post
  shouldFail = false;
  const [r1, r2] = await Promise.all([
    ensureDailyPost(reddit, { kv: fallbackKv, nowMs, lockToken: 'w1' }),
    ensureDailyPost(reddit, { kv: fallbackKv, nowMs, lockToken: 'w2' }),
  ]);
  assert.equal(reddit.posts.length, 1);
  assert.ok(r1.created || r2.created);
  assert.ok(!(r1.created && r2.created));

  // 3. Stale pending lock older than POST_LOCK_TTL_SECONDS is automatically recovered
  await backing.hSet(REDIS_KEYS.postMap, { '6': `pending:${nowMs}:crashed` });
  nowMs += POST_LOCK_TTL_SECONDS * 1000 + 50;
  const recovered = await ensureDailyPost(reddit, {
    kv: fallbackKv,
    day: 6,
    nowMs,
    lockToken: 'heal',
  });
  assert.equal(recovered.status, 'created');
  assert.equal(recovered.day, 6);
});

test('T19 mod menus (specific day + reset today) and on-post-delete heal properly', async () => {
  const nowMs = Date.parse('2026-12-08T10:00:00Z'); // Day 5
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', userId: 't2_mod', username: 'mod_parv' },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  // 1. Create today's post (day 5)
  const postTodayRes = await app.request('/internal/menu/post-today', { method: 'POST' });
  assert.equal(postTodayRes.status, 200);
  assert.equal(reddit.posts.length, 1);
  const todayPostId = reddit.posts[0]!.id;

  // 2. "Post a specific Sinspot" opens specificDayForm prefilled with today's day
  const specificMenu = await app.request('/internal/menu/post-specific', { method: 'POST' });
  assert.equal(specificMenu.status, 200);
  const formUi = (await specificMenu.json()) as UiResponse;
  assert.equal(formUi.showForm?.name, 'specificDayForm');
  assert.equal(formUi.showForm?.form.fields[0]?.defaultValue, 5);

  // Invalid negative input rejected cleanly with toast (no post created)
  const badFormRes = await app.request('/internal/form/post-specific', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: -2 }),
  });
  assert.equal(badFormRes.status, 200);
  assert.equal(reddit.posts.length, 1);

  // Valid day = 1 submission creates post bound to day 1 without disturbing day 5
  const goodFormRes = await app.request('/internal/form/post-specific', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 1 }),
  });
  assert.equal(goodFormRes.status, 200);
  assert.equal(reddit.posts.length, 2);
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, '5'), todayPostId);
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, '1'), reddit.posts[1]!.id);

  // 3. "Reset today's Sinspot" clears today's lock/mapping -> next post-today reposts
  const resetRes = await app.request('/internal/menu/reset-today', { method: 'POST' });
  assert.equal(resetRes.status, 200);
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, '5'), null);

  const repostRes = await app.request('/internal/menu/post-today', { method: 'POST' });
  assert.equal(repostRes.status, 200);
  assert.equal(reddit.posts.length, 3);
  const newTodayPostId = reddit.posts[2]!.id;
  assert.notEqual(newTodayPostId, todayPostId);

  // 4. Deleting today's post triggers cleanup so heal-post self-heals a replacement post
  const delRes = await app.request('/internal/triggers/on-post-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'PostDelete', postId: newTodayPostId }),
  });
  assert.equal(delRes.status, 200);
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, '5'), null);

  const healRes = await app.request('/internal/scheduler/heal-post', { method: 'POST' });
  assert.equal(healRes.status, 200);
  assert.equal(reddit.posts.length, 4);
});
