import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseAppConfigJson } from '@devvit/shared-types/schemas/config-file.v1.js';
import { resolveTodayNavigationTarget } from '../src/client/lib/api';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { createPost, normalizeRedditPermalink } from '../src/server/core/post';
import { REDIS_KEYS, savePostMeta } from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type { InitResponse } from '../src/shared/api';
import { dayIndex } from '../src/shared/day';

test('T18 devvit.json declares valid subreddit setting dayOffset matching Devvit config schema', () => {
  const rawJson = fs.readFileSync(path.resolve(process.cwd(), 'devvit.json'), 'utf8');
  const parsedJson = JSON.parse(rawJson) as Record<string, unknown>;
  const config = parseAppConfigJson(parsedJson as never, false);

  assert.equal(config.name, 'sinspot');
  const dayOffsetSetting = config.settings?.subreddit?.dayOffset;
  assert.ok(dayOffsetSetting, 'Expected settings.subreddit.dayOffset in devvit.json');
  assert.equal(dayOffsetSetting.type, 'number');
  if (dayOffsetSetting.type === 'number') {
    assert.equal(dayOffsetSetting.defaultValue, 0);
  }
});

test('T18 day binding, UTC rollover, dayOffset=1 practice mode & todayPost permalink flow', async () => {
  const kv = new MemoryKv();
  // Anchor: 2026-12-03 -> 2026-12-08 is day 5
  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  const baseDay = dayIndex(nowMs);
  assert.equal(baseDay, 5);

  const settingsMap: Record<string, number> = { dayOffset: 0 };
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_dev',
      userId: 't2_rollover',
      username: 'rollover_tester',
      postId: null,
      postDataDay: null,
    },
  });

  // Override getSettingNumber dynamically so we can flip dayOffset 0 -> 1 -> 0 live
  reddit.getSettingNumber = async (name: string, fallback = 0) =>
    settingsMap[name] ?? fallback;

  const app = createServerApp(() => ({
    kv,
    reddit,
    nowMs: () => nowMs,
  }));

  // 1. With dayOffset = 0, create today's post (day 5) via mod menu
  const oldCreated = await createPost(reddit, { kv, nowMs });
  assert.equal(reddit.posts.length, 1);
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, String(baseDay)), oldCreated.id);

  // Visit old post at dayOffset = 0 -> scored (isPractice = false)
  reddit.setContext({ postId: oldCreated.id, postDataDay: baseDay });
  let res = await app.request('/api/init');
  assert.equal(res.status, 200);
  let init = (await res.json()) as InitResponse;
  assert.equal(init.day, 5);
  assert.equal(init.todayDay, 5);
  assert.equal(init.isPractice, false);
  assert.ok(init.todayPost);
  assert.equal(init.todayPost.day, 5);
  assert.equal(init.todayPost.postId, oldCreated.id);

  // 2. Flip moderator setting dayOffset = 1 and post new issue (day 6) via mod menu
  settingsMap.dayOffset = 1;
  const menuRes = await app.request('/internal/menu/post-create', { method: 'POST' });
  assert.equal(menuRes.status, 200);
  assert.equal(reddit.posts.length, 2);
  const newCreated = reddit.posts[1]!;
  const newPermalink = normalizeRedditPermalink(newCreated.permalink, 'sinspot_dev', newCreated.id);
  assert.equal(await kv.hGet(REDIS_KEYS.postMap, '6'), newCreated.id);

  // Visit OLD post (day 5) while dayOffset = 1 (todayDay = 6) -> PRACTICE + todayPost.permalink!
  reddit.setContext({ postId: oldCreated.id, postDataDay: 5 });
  res = await app.request('/api/init');
  assert.equal(res.status, 200);
  init = (await res.json()) as InitResponse;
  assert.equal(init.day, 5);
  assert.equal(init.todayDay, 6);
  assert.equal(init.isPractice, true);
  assert.deepEqual(init.todayPost, {
    day: 6,
    postId: newCreated.id,
    permalink: newPermalink,
  });

  // Inside Reddit, "Play today's issue" navigates to todayPost.permalink; locally it reloads
  assert.deepEqual(resolveTodayNavigationTarget(init, true), {
    kind: 'permalink',
    url: newPermalink,
  });
  assert.deepEqual(resolveTodayNavigationTarget(init, false), {
    kind: 'reload',
    day: 6,
  });

  // Visit NEW post (day 6) while dayOffset = 1 -> scored (isPractice = false)
  reddit.setContext({ postId: newCreated.id, postDataDay: 6 });
  res = await app.request('/api/init');
  assert.equal(res.status, 200);
  init = (await res.json()) as InitResponse;
  assert.equal(init.day, 6);
  assert.equal(init.todayDay, 6);
  assert.equal(init.isPractice, false);
  // Already on today's post -> "Play today's issue" reloads cleanly rather than self-navigating
  assert.deepEqual(resolveTodayNavigationTarget(init, true), {
    kind: 'reload',
    day: 6,
  });

  // 3. Reset dayOffset = 0 -> old post returns to scored, future post safely clamps to day 5
  settingsMap.dayOffset = 0;
  reddit.setContext({ postId: oldCreated.id, postDataDay: 5 });
  res = await app.request('/api/init');
  init = (await res.json()) as InitResponse;
  assert.equal(init.day, 5);
  assert.equal(init.todayDay, 5);
  assert.equal(init.isPractice, false);

  reddit.setContext({ postId: newCreated.id, postDataDay: 6 });
  res = await app.request('/api/init');
  init = (await res.json()) as InitResponse;
  assert.equal(init.day, 5);
  assert.equal(init.todayDay, 5);
  assert.equal(init.isPractice, false);
});

test('T18 /api/init recovers post day from Redis postMeta when postData is absent and falls back to today otherwise', async () => {
  const kv = new MemoryKv();
  const nowMs = Date.parse('2026-12-08T12:00:00Z'); // day 5
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_dev',
      postId: 't3_recovered',
      postDataDay: null,
    },
  });
  const app = createServerApp(() => ({
    kv,
    reddit,
    nowMs: () => nowMs,
  }));

  // Case 1: Redis postMeta restores bound day (day 3) even when postDataDay is null
  await savePostMeta(kv, {
    day: 3,
    postId: 't3_recovered',
    permalink: 'https://www.reddit.com/r/sinspot_dev/comments/recovered/',
    createdAtMs: nowMs - 2 * 86_400_000,
  });
  let res = await app.request('/api/init');
  assert.equal(res.status, 200);
  let init = (await res.json()) as InitResponse;
  assert.equal(init.day, 3);
  assert.equal(init.todayDay, 5);
  assert.equal(init.isPractice, true);
  assert.equal(init.todayPost, null);

  // Case 2: Completely unknown post with no postData falls back to today (day 5)
  reddit.setContext({ postId: 't3_unknown', postDataDay: null });
  res = await app.request('/api/init');
  assert.equal(res.status, 200);
  init = (await res.json()) as InitResponse;
  assert.equal(init.day, 5);
  assert.equal(init.todayDay, 5);
  assert.equal(init.isPractice, false);
});
