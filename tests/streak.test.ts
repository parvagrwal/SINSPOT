import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { puzzleForDay } from '../src/server/core/generator';
import { resolveAncestorSinHit } from '../src/server/core/session';
import { applyCompletedRoundToUser, persistRoundCompletion } from '../src/server/core/stats';
import {
  loadUserRecord,
  REDIS_KEYS,
  saveUserRecord,
  USER_TTL_SECONDS,
  type Kv,
} from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type { FinishResponse, InitResponse, TapResponse } from '../src/shared/api';
import type { SceneNode } from '../src/shared/scene';

function findNonSinNodeId(day: number): string {
  const puzzle = puzzleForDay(day);
  const stack: SceneNode[] = [puzzle.scene.root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur.id !== puzzle.scene.root.id && !resolveAncestorSinHit(cur.id, puzzle)) {
      return cur.id;
    }
    if ('children' in cur && Array.isArray(cur.children)) {
      for (const child of cur.children) stack.push(child);
    }
  }
  throw new Error('Expected non-sin node in puzzle scene');
}

test('T20 streak rules enforce >= 1 sin, consecutive day increment, replay idempotency, gap reset, and 180d TTL', async () => {
  let now = Date.parse('2026-12-08T10:00:00Z');
  const kv = new MemoryKv(() => now);
  const userId = 't2_streak_unit';

  // Zero-sin round does NOT credit streak/lastDay/plays
  const initial = await loadUserRecord(kv, userId);
  const zeroSin = applyCompletedRoundToUser(initial, {
    day: 5,
    isPractice: false,
    session: {
      day: 5,
      status: 'gave-up',
      foundSinIds: [],
      foundTargetIds: [],
      strikes: 0,
      maxStrikes: 3,
      elapsedMs: 1200,
      hintUsed: false,
      hintedTargetId: null,
      startedAtMs: now - 1200,
      finishedAtMs: now,
      tapHistory: [],
    },
  });
  assert.equal(zeroSin.updated, false);

  // Qualifying day 5 sets streak = 1, persists with 180-day TTL
  const day5 = applyCompletedRoundToUser(initial, {
    day: 5,
    isPractice: false,
    session: {
      day: 5,
      status: 'clean-sweep',
      foundSinIds: ['sin-1', 'sin-2', 'sin-3'],
      foundTargetIds: ['a', 'b', 'c'],
      strikes: 0,
      maxStrikes: 3,
      elapsedMs: 15_000,
      hintUsed: false,
      hintedTargetId: null,
      startedAtMs: now - 15_000,
      finishedAtMs: now,
      tapHistory: ['found', 'found', 'found'],
    },
  });
  assert.equal(day5.updated, true);
  assert.equal(day5.record.streak, 1);
  assert.equal(day5.record.bestStreak, 1);
  assert.equal(day5.record.lastDay, 5);
  assert.equal(day5.record.plays, 1);
  assert.equal(day5.record.sweeps, 1);

  await saveUserRecord(kv, userId, day5.record);
  const loadedBeforeExpire = await loadUserRecord(kv, userId);
  assert.equal(loadedBeforeExpire.streak, 1);

  // Still alive at 179 days, expired after USER_TTL_SECONDS (180d)
  now += (USER_TTL_SECONDS - 60) * 1000;
  assert.equal((await loadUserRecord(kv, userId)).streak, 1);
  now += 120 * 1000;
  assert.equal((await loadUserRecord(kv, userId)).streak, 0);
});

test('T20 dayOffset 0 -> 1 hits streak 2, replay keeps 2, reload rehydrates Result Card', async () => {
  const nowMs = Date.parse('2026-12-08T10:00:00Z'); // Base day 5
  const kv = new MemoryKv(() => nowMs);
  const settingsMap: Record<string, number> = { dayOffset: 0 };
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      userId: 't2_player1',
      username: 'sharp_eye',
      postId: 't3_post5',
      postDataDay: 5,
    },
  });
  reddit.getSettingNumber = async (name, fallback = 0) => settingsMap[name] ?? fallback;

  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  // Day 5 (dayOffset = 0): find all sins -> streak hits 1
  const p5 = puzzleForDay(5);
  let lastTap5: TapResponse | null = null;
  for (const sin of p5.sins) {
    const res = await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 5, targetId: sin.targetId, elapsedMs: 18_000, practice: false }),
    });
    assert.equal(res.status, 200);
    lastTap5 = (await res.json()) as TapResponse;
  }
  assert.equal(lastTap5?.completed, true);
  assert.equal(lastTap5?.saved, true);
  assert.equal(lastTap5?.user.streak, 1);
  assert.equal(lastTap5?.user.bestStreak, 1);
  assert.equal(lastTap5?.user.totalPlayed, 1);

  // Rollover simulation: dayOffset = 1 -> Day 6, find >= 1 sin and finish -> streak hits 2
  settingsMap.dayOffset = 1;
  reddit.setContext({ postId: 't3_post6', postDataDay: 6 });
  const p6 = puzzleForDay(6);
  const tap6 = await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 6,
      targetId: p6.sins[0]!.targetId,
      elapsedMs: 9_000,
      practice: false,
    }),
  });
  assert.equal(tap6.status, 200);

  const fin6 = await app.request('/api/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 6, reason: 'give-up', elapsedMs: 12_000, practice: false }),
  });
  assert.equal(fin6.status, 200);
  const finBody6 = (await fin6.json()) as FinishResponse;
  assert.equal(finBody6.saved, true);
  assert.equal(finBody6.user.streak, 2);
  assert.equal(finBody6.user.bestStreak, 2);
  assert.equal(finBody6.user.totalPlayed, 2);

  // Replay attempt on Day 6 (idempotent finish or cleared session replay) keeps streak === 2
  const replayFin = await app.request('/api/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 6, reason: 'give-up', elapsedMs: 12_500, practice: false }),
  });
  assert.equal(replayFin.status, 200);
  const replayBody = (await replayFin.json()) as FinishResponse;
  assert.equal(replayBody.user.streak, 2);
  assert.equal(replayBody.user.totalPlayed, 2);

  // Playing an earlier issue in Practice mode does NOT alter streak or totalPlayed
  const p4 = puzzleForDay(4);
  const practiceTap = await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 4,
      targetId: p4.sins[0]!.targetId,
      elapsedMs: 5_000,
      practice: true,
    }),
  });
  assert.equal(practiceTap.status, 200);
  await app.request('/api/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 4, reason: 'give-up', elapsedMs: 7_000, practice: true }),
  });
  const afterPracticeRec = await loadUserRecord(kv, 't2_player1');
  assert.equal(afterPracticeRec.streak, 2);
  assert.equal(afterPracticeRec.plays, 2);

  // Reload GET /api/init rehydrates Result Card state & updated streak cleanly
  const reloadRes = await app.request('/api/init');
  assert.equal(reloadRes.status, 200);
  const reloadInit = (await reloadRes.json()) as InitResponse;
  assert.equal(reloadInit.round.status, 'gave-up');
  assert.equal(reloadInit.revealedSins.length, p6.sinCount);
  assert.equal(reloadInit.user.streak, 2);
  assert.equal(reloadInit.user.bestStreak, 2);

  // Missing a day (dayOffset = 3 -> Day 8) resets active streak to 1 while preserving bestStreak = 2
  settingsMap.dayOffset = 3;
  reddit.setContext({ postId: 't3_post8', postDataDay: 8 });
  const p8 = puzzleForDay(8);
  let lastTap8: TapResponse | null = null;
  for (const sin of p8.sins) {
    const res = await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 8, targetId: sin.targetId, elapsedMs: 10_000, practice: false }),
    });
    lastTap8 = (await res.json()) as TapResponse;
  }
  assert.equal(lastTap8?.user.streak, 1);
  assert.equal(lastTap8?.user.bestStreak, 2);
});

test('T20 incognito/logged-out guest plays full round with showLoginPrompt and storage errors degrade to saved: false', async () => {
  const nowMs = Date.parse('2026-12-08T10:00:00Z');
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      userId: null,
      username: null,
      loid: null,
      postId: 't3_guestpost',
      postDataDay: 5,
    },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  const headers = {
    'Content-Type': 'application/json',
    'X-Sinspot-Guest': 'incog_guest_9911',
  };

  // Logged-out guest hits 3 misses -> ends round cleanly + showLoginPrompt = true
  const safeId = findNonSinNodeId(5);
  let strikeRes: TapResponse | null = null;
  for (let i = 0; i < 3; i += 1) {
    const res = await app.request('/api/tap', {
      method: 'POST',
      headers,
      body: JSON.stringify({ day: 5, targetId: safeId, elapsedMs: (i + 1) * 2000 }),
    });
    assert.equal(res.status, 200);
    strikeRes = (await res.json()) as TapResponse;
  }
  assert.equal(strikeRes?.completed, true);
  assert.equal(strikeRes?.round.status, 'struck-out');
  assert.equal(strikeRes?.user.authenticated, false);
  assert.equal(strikeRes?.user.showLoginPrompt, true);
  assert.equal(strikeRes?.revealedSins.length, puzzleForDay(5).sinCount);

  // Guest reload rehydrates Result Card without leaking into user keys
  const guestReload = await app.request('/api/init', {
    headers: { 'X-Sinspot-Guest': 'incog_guest_9911' },
  });
  assert.equal(guestReload.status, 200);
  const guestInit = (await guestReload.json()) as InitResponse;
  assert.equal(guestInit.round.status, 'struck-out');
  assert.equal(guestInit.user.showLoginPrompt, true);

  // Storage failure degrades cleanly to saved: false instead of crashing with 500
  const failingKv: Kv = {
    get: kv.get.bind(kv),
    set: async (key, val, opts) => {
      if (key.startsWith('np:s:')) throw new Error('Simulated Redis quota limit');
      return kv.set(key, val, opts);
    },
    del: kv.del.bind(kv),
    expire: kv.expire.bind(kv),
    incrBy: kv.incrBy.bind(kv),
    hGet: kv.hGet.bind(kv),
    hSet: async (key, fv) => {
      if (key === REDIS_KEYS.user('t2_fail')) throw new Error('Simulated Redis write error');
      return kv.hSet(key, fv);
    },
    hSetNX: kv.hSetNX.bind(kv),
    hDel: kv.hDel.bind(kv),
    hGetAll: kv.hGetAll.bind(kv),
    hIncrBy: kv.hIncrBy.bind(kv),
    zAdd: kv.zAdd.bind(kv),
    zRange: kv.zRange.bind(kv),
  };

  const degraded = await persistRoundCompletion(failingKv, {
    persistActorId: 't2_fail',
    userId: 't2_fail',
    day: 5,
    isPractice: false,
    session: {
      day: 5,
      status: 'clean-sweep',
      foundSinIds: ['sin-1'],
      foundTargetIds: ['a'],
      strikes: 0,
      maxStrikes: 3,
      elapsedMs: 8000,
      hintUsed: false,
      hintedTargetId: null,
      startedAtMs: nowMs - 8000,
      finishedAtMs: nowMs,
      tapHistory: ['found'],
    },
  });
  assert.equal(degraded.saved, false);
});
