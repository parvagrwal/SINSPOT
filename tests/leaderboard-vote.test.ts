import assert from 'node:assert/strict';
import test from 'node:test';
import { initResponseToScreenState, mergeVoteResponse } from '../src/client/lib/api';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { puzzleForDay } from '../src/server/core/generator';
import { REDIS_KEYS } from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type {
  ApiErrorResponse,
  FinishResponse,
  InitResponse,
  TapResponse,
  VoteResponse,
} from '../src/shared/api';

async function completeCleanSweep(
  app: ReturnType<typeof createServerApp>,
  day: number,
  elapsedMs: number,
  options?: {
    readonly practice?: boolean;
    readonly guestToken?: string;
    readonly onStepAdvance?: (stepMs: number) => void;
  },
): Promise<TapResponse> {
  const puzzle = puzzleForDay(day);
  let last: TapResponse | null = null;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.guestToken ? { 'x-sinspot-guest': options.guestToken } : {}),
  };

  const stepElapsed = Math.max(500, Math.floor(elapsedMs / puzzle.sins.length));
  let curElapsed = 0;

  for (let i = 0; i < puzzle.sins.length; i += 1) {
    const sin = puzzle.sins[i]!;
    if (i > 0) {
      options?.onStepAdvance?.(stepElapsed);
    }
    curElapsed = i === puzzle.sins.length - 1 ? elapsedMs : stepElapsed * (i + 1);
    const res = await app.request('/api/tap', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        day,
        targetId: sin.targetId,
        elapsedMs: curElapsed,
        ...(options?.practice ? { practice: true } : {}),
      }),
    });
    assert.equal(res.status, 200);
    last = (await res.json()) as TapResponse;
  }

  assert.ok(last);
  return last;
}

test('T26 top-3 fastest clean sweeps stay hidden < 3, store userId only, resolve usernames live, and highlight current user', async () => {
  let nowMs = Date.parse('2026-12-08T12:00:00Z'); // Day 5
  const onStepAdvance = (deltaMs: number) => {
    nowMs += deltaMs;
  };
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', postId: 't3_lb5', postDataDay: 5 },
    users: {
      t2_p1: { id: 't2_p1', username: 'slow_runner', snoovatarUrl: null },
      t2_p2: { id: 't2_p2', username: 'mid_editor', snoovatarUrl: null },
      t2_p3: { id: 't2_p3', username: 'turbo_auditor', snoovatarUrl: null },
      t2_p4: { id: 't2_p4', username: 'flash_proofer', snoovatarUrl: null },
      t2_p5: { id: 't2_p5', username: 'gave_up_fast', snoovatarUrl: null },
      t2_p6: { id: 't2_p6', username: 'practice_ace', snoovatarUrl: null },
    },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  // Practice clean sweep & logged-out guest sweep must not count toward daily leaders.
  reddit.setContext({ userId: 't2_p6', username: 'practice_ace' });
  const practiceSweep = await completeCleanSweep(app, 5, 3_000, { practice: true });
  assert.equal(practiceSweep.community.leaders.length, 0);

  reddit.setContext({ userId: null, username: null });
  const guestSweep = await completeCleanSweep(app, 5, 4_000, { guestToken: 'guest_abc12345' });
  assert.equal(guestSweep.community.leaders.length, 0);

  // Give-up does not enter the clean-sweep zset.
  reddit.setContext({ userId: 't2_p5', username: 'gave_up_fast' });
  const giveUpRes = await app.request('/api/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, reason: 'give-up', elapsedMs: 2_500 }),
  });
  assert.equal(giveUpRes.status, 200);
  const giveUpBody = (await giveUpRes.json()) as FinishResponse;
  assert.equal(giveUpBody.community.leaders.length, 0);

  // Clean sweep #1 & #2 -> still hidden (< 3 sweeps)
  reddit.setContext({ userId: 't2_p1', username: 'slow_runner' });
  const sweep1 = await completeCleanSweep(app, 5, 42_000, { onStepAdvance });
  assert.equal(sweep1.community.leaders.length, 0);

  reddit.setContext({ userId: 't2_p2', username: 'mid_editor' });
  const sweep2 = await completeCleanSweep(app, 5, 31_200, { onStepAdvance });
  assert.equal(sweep2.community.leaders.length, 0);

  // Clean sweep #3 -> unlocks sorted top-3 fastest
  reddit.setContext({ userId: 't2_p3', username: 'turbo_auditor' });
  const sweep3 = await completeCleanSweep(app, 5, 19_500, { onStepAdvance });
  assert.deepEqual(
    sweep3.community.leaders.map((entry) => ({
      rank: entry.rank,
      username: entry.username,
      elapsedMs: entry.elapsedMs,
      isCurrentUser: entry.isCurrentUser,
    })),
    [
      { rank: 1, username: 'turbo_auditor', elapsedMs: 19_500, isCurrentUser: true },
      { rank: 2, username: 'mid_editor', elapsedMs: 31_200, isCurrentUser: false },
      { rank: 3, username: 'slow_runner', elapsedMs: 42_000, isCurrentUser: false },
    ],
  );

  // Clean sweep #4 beats #1 -> displaces 42_000 out of top 3
  reddit.setContext({ userId: 't2_p4', username: 'flash_proofer' });
  const sweep4 = await completeCleanSweep(app, 5, 14_800, { onStepAdvance });
  assert.deepEqual(
    sweep4.community.leaders.map((entry) => ({
      rank: entry.rank,
      username: entry.username,
      elapsedMs: entry.elapsedMs,
      isCurrentUser: entry.isCurrentUser,
    })),
    [
      { rank: 1, username: 'flash_proofer', elapsedMs: 14_800, isCurrentUser: true },
      { rank: 2, username: 'turbo_auditor', elapsedMs: 19_500, isCurrentUser: false },
      { rank: 3, username: 'mid_editor', elapsedMs: 31_200, isCurrentUser: false },
    ],
  );

  // Verify Redis zset stores only t2_* userIds — never usernames.
  const storedZset = await kv.zRange(REDIS_KEYS.dayLeaders(5), 0, 20, { by: 'rank' });
  assert.deepEqual(storedZset, [
    { member: 't2_p4', score: 14_800 },
    { member: 't2_p3', score: 19_500 },
    { member: 't2_p2', score: 31_200 },
    { member: 't2_p1', score: 42_000 },
  ]);

  // Verify GET /api/init persists sorted leaders & marks the caller (`t2_p2`) as `isCurrentUser`.
  reddit.setContext({ userId: 't2_p2', username: 'mid_editor' });
  const initRes = await app.request('/api/init');
  assert.equal(initRes.status, 200);
  const initBody = (await initRes.json()) as InitResponse;
  assert.equal(initBody.community.leaders.length, 3);
  assert.equal(initBody.community.leaders[0]?.username, 'flash_proofer');
  assert.equal(initBody.community.leaders[2]?.username, 'mid_editor');
  assert.equal(initBody.community.leaders[2]?.isCurrentUser, true);

  // Unresolvable / deleted account in zset is skipped, falling back to next resolved member.
  await kv.zAdd(REDIS_KEYS.dayLeaders(5), 't2_deleted_account', 5_000);
  const afterDeletedInit = await app.request('/api/init');
  const afterDeletedBody = (await afterDeletedInit.json()) as InitResponse;
  assert.deepEqual(
    afterDeletedBody.community.leaders.map((entry) => entry.username),
    ['flash_proofer', 'turbo_auditor', 'mid_editor'],
  );

  // If fewer than 3 resolved accounts remain, leaderboard hides cleanly ([]).
  const tinyKv = new MemoryKv(() => nowMs);
  await tinyKv.zAdd(REDIS_KEYS.dayLeaders(5), 't2_deleted_1', 10_000);
  await tinyKv.zAdd(REDIS_KEYS.dayLeaders(5), 't2_p1', 12_000);
  await tinyKv.zAdd(REDIS_KEYS.dayLeaders(5), 't2_p2', 15_000);
  const tinyApp = createServerApp(() => ({ kv: tinyKv, reddit, nowMs: () => nowMs }));
  const tinyInitRes = await tinyApp.request('/api/init');
  const tinyInit = (await tinyInitRes.json()) as InitResponse;
  assert.deepEqual(tinyInit.community.leaders, []);
});

test('T26 worst-sin vote enforces 1 vote per day via hSetNX, persists on reload, and maps to client ScreenState', async () => {
  const nowMs = Date.parse('2026-12-08T12:00:00Z'); // Day 5
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      postId: 't3_vote5',
      postDataDay: 5,
      userId: 't2_voter1',
      username: 'voter_one',
    },
    users: {
      t2_voter1: { id: 't2_voter1', username: 'voter_one', snoovatarUrl: null },
      t2_voter2: { id: 't2_voter2', username: 'voter_two', snoovatarUrl: null },
    },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));
  const p5 = puzzleForDay(5);
  const sinA = p5.sins[0]!;
  const sinB = p5.sins[1]!;

  // Validation errors: empty sinId, unknown sinId, future day, missing auth + guest token
  const badSinRes = await app.request('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, sinId: 'not_a_real_sin' }),
  });
  assert.equal(badSinRes.status, 400);
  const badSinErr = (await badSinRes.json()) as ApiErrorResponse;
  assert.equal(badSinErr.code, 'BAD_REQUEST');

  const futureDayRes = await app.request('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 6, sinId: sinA.id }),
  });
  assert.equal(futureDayRes.status, 400);

  reddit.setContext({ userId: null, username: null });
  const unauthRes = await app.request('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, sinId: sinA.id }),
  });
  assert.equal(unauthRes.status, 401);
  const unauthErr = (await unauthRes.json()) as ApiErrorResponse;
  assert.equal(unauthErr.code, 'UNAUTHORIZED');

  // Voter 1 votes for sinA -> 1 vote recorded
  reddit.setContext({ userId: 't2_voter1', username: 'voter_one' });
  const vote1Res = await app.request('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, sinId: sinA.id }),
  });
  assert.equal(vote1Res.status, 200);
  const vote1 = (await vote1Res.json()) as VoteResponse;
  assert.equal(vote1.type, 'vote');
  assert.equal(vote1.day, 5);
  assert.equal(vote1.userVoteId, sinA.id);
  assert.equal(vote1.totalVotes, 1);
  assert.equal(vote1.votesBySin[sinA.id], 1);

  // Voter 1 attempts a second vote for sinB -> locked to sinA, counts unchanged
  const duplicateVoteRes = await app.request('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, sinId: sinB.id }),
  });
  assert.equal(duplicateVoteRes.status, 200);
  const duplicateVote = (await duplicateVoteRes.json()) as VoteResponse;
  assert.equal(duplicateVote.userVoteId, sinA.id);
  assert.equal(duplicateVote.totalVotes, 1);
  assert.equal(duplicateVote.votesBySin[sinB.id] ?? 0, 0);

  // Voter 2 votes for sinB -> 2 total votes across sinA (1) and sinB (1)
  reddit.setContext({ userId: 't2_voter2', username: 'voter_two' });
  const vote2Res = await app.request('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, sinId: sinB.id }),
  });
  assert.equal(vote2Res.status, 200);
  const vote2 = (await vote2Res.json()) as VoteResponse;
  assert.equal(vote2.userVoteId, sinB.id);
  assert.equal(vote2.totalVotes, 2);
  assert.equal(vote2.votesBySin[sinA.id], 1);
  assert.equal(vote2.votesBySin[sinB.id], 1);

  // Guest visitor votes once for sinA -> 3 total votes; second vote stays locked
  reddit.setContext({ userId: null, username: null });
  const guestHeaders = {
    'Content-Type': 'application/json',
    'x-sinspot-guest': 'guest_vote_999',
  };
  const guestVoteRes = await app.request('/api/vote', {
    method: 'POST',
    headers: guestHeaders,
    body: JSON.stringify({ day: 5, sinId: sinA.id }),
  });
  assert.equal(guestVoteRes.status, 200);
  const guestVote = (await guestVoteRes.json()) as VoteResponse;
  assert.equal(guestVote.userVoteId, sinA.id);
  assert.equal(guestVote.totalVotes, 3);
  assert.equal(guestVote.votesBySin[sinA.id], 2);

  // Archive issue day 4 has its own isolated poll
  const p4 = puzzleForDay(4);
  const archiveVoteRes = await app.request('/api/vote', {
    method: 'POST',
    headers: guestHeaders,
    body: JSON.stringify({ day: 4, sinId: p4.sins[0]!.id }),
  });
  assert.equal(archiveVoteRes.status, 200);
  const archiveVote = (await archiveVoteRes.json()) as VoteResponse;
  assert.equal(archiveVote.day, 4);
  assert.equal(archiveVote.totalVotes, 1);

  // Complete Voter 1's round so Result Card reveals all sins, then reload GET /api/init
  reddit.setContext({ userId: 't2_voter1', username: 'voter_one' });
  const finishRes = await app.request('/api/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, reason: 'give-up', elapsedMs: 18_000 }),
  });
  assert.equal(finishRes.status, 200);

  const reloadInitRes = await app.request('/api/init');
  assert.equal(reloadInitRes.status, 200);
  const reloadInit = (await reloadInitRes.json()) as InitResponse;
  assert.equal(reloadInit.community.userVoteId, sinA.id);
  assert.equal(reloadInit.community.totalVotes, 3);
  assert.equal(reloadInit.community.votesBySin[sinA.id], 2);
  assert.equal(reloadInit.community.votesBySin[sinB.id], 1);

  // Client state mapping reflects updated vote percentages and leader current-user highlight
  const merged = mergeVoteResponse(reloadInit, {
    type: 'vote',
    day: 5,
    userVoteId: sinA.id,
    votesBySin: { [sinA.id]: 3, [sinB.id]: 1 },
    totalVotes: 4,
  });
  const screen = initResponseToScreenState(merged, { surfaceMode: 'expanded' });
  assert.equal(screen.community.userVoteId, sinA.id);
  assert.equal(screen.sins.find((s) => s.id === sinA.id)?.votes, 3);
  assert.equal(screen.sins.find((s) => s.id === sinB.id)?.votes, 1);
});
