import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { archetypeForDay, puzzleForDay } from '../src/server/core/generator';
import {
  buildDiscussionCommentText,
  createPost,
  ensureDailyDiscussionComment,
} from '../src/server/core/post';
import { loadDayStats } from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type { FinishResponse, InitResponse, TapResponse } from '../src/shared/api';

test('T21 each new post receives 1 spoiler-free distinguished app discussion comment (and catches distinguish failure)', async () => {
  const nowMs = Date.parse('2026-12-08T00:05:00Z'); // Day 5
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', userId: 't2_mod', username: 'mod_parv' },
    allowDistinguish: true,
  });

  const post1 = await createPost(reddit, { day: 5, kv, nowMs });
  assert.equal(reddit.comments.length, 1);
  const comment1 = reddit.comments[0]!;
  assert.equal(comment1.postId, post1.id);
  assert.equal(comment1.sticky, true);

  // Tailored screen-specific discussion prompt, never leaking injected sin titles
  const arch5 = archetypeForDay(5);
  const p5 = puzzleForDay(5);
  assert.ok(comment1.text.includes(arch5.productName));
  assert.ok(comment1.text.includes('Design prompt:'));
  for (const sin of p5.sins) {
    assert.equal(
      comment1.text.includes(sin.title),
      false,
      `Discussion comment must never spoil sin title: ${sin.title}`,
    );
  }

  // Calling ensureDailyDiscussionComment again for the same post is a strict no-op (still 1 comment)
  const again = await ensureDailyDiscussionComment(reddit, post1.id, 5, kv);
  assert.equal(again, comment1.id);
  assert.equal(reddit.comments.length, 1);

  // Unpermitted distinguish does not fail post/comment creation
  const redditNoDistinguish = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily' },
    allowDistinguish: false,
  });
  redditNoDistinguish.distinguishComment = async () => {
    throw new Error('403 Forbidden: moderator permission required');
  };
  const post2 = await createPost(redditNoDistinguish, { day: 6, kv: new MemoryKv(), nowMs });
  assert.ok(post2.id.startsWith('t3_'));
  assert.equal(redditNoDistinguish.comments.length, 1);
  assert.equal(buildDiscussionCommentText(6).includes(archetypeForDay(6).productName), true);
});

test('T21 anonymous community aggregates hide benchmarks below 3 plays and populate at 3+ plays', async () => {
  const nowMs = Date.parse('2026-12-08T12:00:00Z'); // Day 5
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', postId: 't3_agg5', postDataDay: 5 },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));
  const p5 = puzzleForDay(5);

  // Player 1: Clean sweep (all sins found, 12s)
  reddit.setContext({ userId: 't2_p1', username: 'user_one' });
  let res1: TapResponse | null = null;
  for (const sin of p5.sins) {
    const r = await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 5, targetId: sin.targetId, elapsedMs: 12_000 }),
    });
    res1 = (await r.json()) as TapResponse;
  }
  assert.equal(res1?.community.plays, 1);
  assert.equal(res1?.community.avgFound, 0, 'Benchmarks stay hidden at 1 play');
  assert.equal(res1?.community.winRate, 0);
  assert.equal(res1?.community.mostMissedTitle, null);

  // Player 2: Finds sins[0] only, then gives up (elapsed 18s)
  reddit.setContext({ userId: 't2_p2', username: 'user_two' });
  await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, targetId: p5.sins[0]!.targetId, elapsedMs: 10_000 }),
  });
  const fin2Res = await app.request('/api/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, reason: 'give-up', elapsedMs: 18_000 }),
  });
  const fin2 = (await fin2Res.json()) as FinishResponse;
  assert.equal(fin2.community.plays, 2);
  assert.equal(fin2.community.avgFound, 0, 'Benchmarks stay hidden below 3 plays');
  assert.equal(fin2.community.mostMissedTitle, null);

  // Player 3 (guest): Finds sins[0] and sins[1] (misses last sin), gives up (elapsed 30s)
  reddit.setContext({ userId: null, username: null });
  const guestHeaders = {
    'Content-Type': 'application/json',
    'X-Sinspot-Guest': 'guest_comm_333',
  };
  await app.request('/api/tap', {
    method: 'POST',
    headers: guestHeaders,
    body: JSON.stringify({ day: 5, targetId: p5.sins[0]!.targetId, elapsedMs: 8_000 }),
  });
  if (p5.sins.length >= 2) {
    await app.request('/api/tap', {
      method: 'POST',
      headers: guestHeaders,
      body: JSON.stringify({ day: 5, targetId: p5.sins[1]!.targetId, elapsedMs: 14_000 }),
    });
  }
  const fin3Res = await app.request('/api/finish', {
    method: 'POST',
    headers: guestHeaders,
    body: JSON.stringify({ day: 5, reason: 'give-up', elapsedMs: 30_000 }),
  });
  const fin3 = (await fin3Res.json()) as FinishResponse;

  // At 3 plays: averages, winRate, avgElapsedMs, and mostMissed populate accurately!
  assert.equal(fin3.community.plays, 3);
  const expectedFoundTotal = p5.sinCount + 1 + Math.min(2, p5.sins.length);
  assert.equal(
    fin3.community.avgFound,
    Number((expectedFoundTotal / 3).toFixed(2)),
  );
  assert.equal(fin3.community.winRate, 33); // 1/3 sweeps -> 33%
  assert.equal(fin3.community.avgElapsedMs, 20_000); // (12s + 18s + 30s)/3

  const lastSin = p5.sins[p5.sins.length - 1]!;
  assert.equal(fin3.community.mostMissedSinId, lastSin.id);
  assert.equal(fin3.community.mostMissedTitle, lastSin.title);
  assert.equal(fin3.community.mostMissedPct, 67); // missed by 2/3 players

  // Re-reading /api/init reflects the same benchmarks & practice play does NOT pollute them
  const practiceTap = await app.request('/api/tap', {
    method: 'POST',
    headers: guestHeaders,
    body: JSON.stringify({ day: 4, targetId: puzzleForDay(4).sins[0]!.targetId, elapsedMs: 5000, practice: true }),
  });
  assert.equal(practiceTap.status, 200);
  await app.request('/api/finish', {
    method: 'POST',
    headers: guestHeaders,
    body: JSON.stringify({ day: 4, reason: 'give-up', elapsedMs: 5000, practice: true }),
  });
  const day4Stats = await loadDayStats(kv, 4);
  assert.equal(day4Stats.plays, 0);

  reddit.setContext({ userId: 't2_p1', username: 'user_one' });
  const initCheck = (await (await app.request('/api/init')).json()) as InitResponse;
  assert.equal(initCheck.community.plays, 3);
  assert.equal(initCheck.community.winRate, 33);
});
