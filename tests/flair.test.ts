import assert from 'node:assert/strict';
import test from 'node:test';
import { initResponseToScreenState } from '../src/client/lib/api';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import {
  flairForStreak,
  isSinspotManagedFlair,
  syncStreakFlairSilent,
} from '../src/server/core/flair';
import { puzzleForDay } from '../src/server/core/generator';
import { createServerApp } from '../src/server/index';
import type { InitResponse, TapResponse } from '../src/shared/api';

test('T25 streak flair tiers map cleanly and preserve existing custom user flair', async () => {
  assert.equal(flairForStreak(0), null);
  assert.equal(flairForStreak(1), '🔍 Sinspoter');
  assert.equal(flairForStreak(2), '🔍 Sinspoter');
  assert.equal(flairForStreak(3), '🔍 Sharp eye');
  assert.equal(flairForStreak(6), '🔍 Sharp eye');
  assert.equal(flairForStreak(7), '🔍 Week streak');
  assert.equal(flairForStreak(14), '🔍 Fortnight');
  assert.equal(flairForStreak(30), '🔍 Month');

  assert.equal(isSinspotManagedFlair(null), true);
  assert.equal(isSinspotManagedFlair(''), true);
  assert.equal(isSinspotManagedFlair('🔍 Sharp eye'), true);
  assert.equal(isSinspotManagedFlair('Senior UX Mod'), false);

  // Preserves existing custom flair via getUserFlair
  const redditCustom = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily' },
    flairs: { veteran_dev: { text: 'Senior UX Mod', cssClass: 'mod' } },
  });
  const preserved = await syncStreakFlairSilent({
    redditApi: redditCustom,
    subredditName: 'sinspot_daily',
    username: 'veteran_dev',
    streak: 14,
  });
  assert.equal(preserved.applied, false);
  assert.equal(preserved.reason, 'preserved-custom');
  assert.equal(redditCustom.setFlairCalls.length, 0);
  assert.equal(
    (await redditCustom.getUserFlair('sinspot_daily', 'veteran_dev'))?.text,
    'Senior UX Mod',
  );

  // Silent fallback when Reddit rejects setUserFlair or throws permission errors
  redditCustom.getUserFlair = async () => null;
  redditCustom.setUserFlair = async () => {
    throw new Error('403 Missing mod flair permission');
  };
  const silentErr = await syncStreakFlairSilent({
    redditApi: redditCustom,
    subredditName: 'sinspot_daily',
    username: 'new_player',
    streak: 3,
  });
  assert.equal(silentErr.applied, false);
  assert.equal(silentErr.reason, 'error');
});

test('T25 dayOffset 0 -> 1 -> 2 upgrades flair silently to 🔍 Sharp eye at streak 3 and resolves Snoovatar', async () => {
  const nowMs = Date.parse('2026-12-08T10:00:00Z'); // Base day 5
  const kv = new MemoryKv(() => nowMs);
  const settingsMap: Record<string, number> = { dayOffset: 0 };

  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      userId: 't2_flair_tester',
      username: 'flair_tester',
      snoovatar: 'https://i.redd.it/snoovatar/avatars/flair_tester.png',
      postId: 't3_f5',
      postDataDay: 5,
    },
  });
  reddit.getSettingNumber = async (name, fallback = 0) => settingsMap[name] ?? fallback;

  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  // Verify live Snoovatar URL flows into /api/init & mapped ScreenState
  const initRes = await app.request('/api/init');
  assert.equal(initRes.status, 200);
  const initBody = (await initRes.json()) as InitResponse;
  assert.equal(
    initBody.user.avatarUrl,
    'https://i.redd.it/snoovatar/avatars/flair_tester.png',
  );
  const uiState = initResponseToScreenState(initBody, { surfaceMode: 'expanded' });
  assert.equal(
    uiState.user.avatarUrl,
    'https://i.redd.it/snoovatar/avatars/flair_tester.png',
  );

  // Complete Day 5 (dayOffset = 0) -> streak 1 -> 🔍 Sinspoter
  const sweepDay = async (day: number) => {
    const p = puzzleForDay(day);
    let last: TapResponse | null = null;
    for (const sin of p.sins) {
      const res = await app.request('/api/tap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ day, targetId: sin.targetId, elapsedMs: 12_000 }),
      });
      assert.equal(res.status, 200);
      last = (await res.json()) as TapResponse;
    }
    return last!;
  };

  const d5 = await sweepDay(5);
  assert.equal(d5.user.streak, 1);
  assert.equal(d5.user.flairLabel, '🔍 Sinspoter');
  assert.equal(
    (await reddit.getUserFlair('sinspot_daily', 'flair_tester'))?.text,
    '🔍 Sinspoter',
  );

  // Rollover dayOffset = 1 -> Day 6 -> streak 2 -> still 🔍 Sinspoter (no redundant setUserFlair call)
  settingsMap.dayOffset = 1;
  reddit.setContext({ postId: 't3_f6', postDataDay: 6 });
  const d6 = await sweepDay(6);
  assert.equal(d6.user.streak, 2);
  assert.equal(reddit.setFlairCalls.length, 1);

  // Rollover dayOffset = 2 -> Day 7 -> streak 3 -> upgrades to 🔍 Sharp eye!
  settingsMap.dayOffset = 2;
  reddit.setContext({ postId: 't3_f7', postDataDay: 7 });
  const d7 = await sweepDay(7);
  assert.equal(d7.user.streak, 3);
  assert.equal(d7.user.flairLabel, '🔍 Sharp eye');
  assert.equal(reddit.setFlairCalls.length, 2);
  assert.equal(
    (await reddit.getUserFlair('sinspot_daily', 'flair_tester'))?.text,
    '🔍 Sharp eye',
  );
});
