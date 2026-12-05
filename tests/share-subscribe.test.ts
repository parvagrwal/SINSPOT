import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveCommentsPermalink } from '../src/client/lib/api';
import { copyTextWithFallback } from '../src/client/lib/clipboard';
import {
  formatSinspotShareCard,
  shareScoreResult,
} from '../src/client/lib/share';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { loadUserRecord, saveUserRecord } from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type { InitResponse, RevealSin, SubscribeResponse } from '../src/shared/api';

function mockSin(id: string, found: boolean): RevealSin {
  return {
    id,
    targetId: `el-${id}`,
    level: 'L1',
    title: 'Sample sin',
    spec: '4px',
    location: 'Footer',
    reason: 'Clipped CTA',
    found,
  };
}

test('T22 formatSinspotShareCard produces exact plan grid format and zero spoilers', () => {
  const text = formatSinspotShareCard({
    issueNumber: 6,
    productName: 'Food-delivery checkout',
    sinCount: 3,
    revealedSins: [
      mockSin('s1', true),
      mockSin('s2', true),
      mockSin('s3', false),
    ],
    round: {
      elapsedMs: 41_800,
      strikes: 1,
      tapHistory: ['found', 'strike', 'found'],
    },
    isPractice: false,
  });

  assert.equal(
    text,
    'Sinspot #6 · Food-delivery checkout\n🟩🟩🟥 2/3 · 00:41 · 1 strike',
  );

  // Plural strikes & Practice suffix
  const practiceText = formatSinspotShareCard({
    issueNumber: 1,
    productName: 'Transit departures',
    sinCount: 4,
    revealedSins: [
      mockSin('a', false),
      mockSin('b', false),
      mockSin('c', false),
      mockSin('d', false),
    ],
    round: {
      elapsedMs: 65_000,
      strikes: 3,
      tapHistory: ['strike', 'strike', 'strike'],
    },
    isPractice: true,
  });
  assert.equal(
    practiceText,
    'Sinspot #1 · Transit departures (Practice)\n🟥🟥🟥🟥 0/4 · 01:05 · 3 strikes',
  );
});

test('T22 clipboard & share helpers degrade gracefully outside browser DOM', async () => {
  assert.equal(await copyTextWithFallback('test grid'), false);
  const outcome = await shareScoreResult({
    title: 'Sinspot #6',
    text: 'Sinspot #6 · Food-delivery checkout\n🟩🟩🟥 2/3 · 00:41 · 1 strike',
  });
  assert.equal(outcome.method, 'failed');
  assert.match(outcome.text, /🟩🟩🟥/);
});

test('T22 resolveCommentsPermalink picks active post permalink with host fallback', () => {
  const baseInit = {
    type: 'init',
    postId: 't3_abc123',
    postPermalink: 'https://www.reddit.com/r/sinspot_daily/comments/abc123/sinspot_issue_6/',
    day: 5,
    todayDay: 5,
    isPractice: false,
    todayPost: {
      day: 5,
      postId: 't3_abc123',
      permalink: 'https://www.reddit.com/r/sinspot_daily/comments/abc123/sinspot_issue_6/',
    },
  } as InitResponse;

  assert.equal(
    resolveCommentsPermalink(baseInit, {
      postId: 't3_abc123',
      subredditName: 'sinspot_daily',
    }),
    'https://www.reddit.com/r/sinspot_daily/comments/abc123/sinspot_issue_6/',
  );

  const noMetaInit = {
    ...baseInit,
    postPermalink: null,
    todayPost: null,
  } as InitResponse;
  assert.equal(
    resolveCommentsPermalink(noMetaInit, {
      postId: 't3_xyz987',
      subredditName: 'sinspot_dev',
    }),
    'https://www.reddit.com/r/sinspot_dev/comments/xyz987/',
  );
});

test('T22 POST /api/subscribe subscribes authenticated users and returns subreddit URL fallback on failure or guest', async () => {
  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  const kv = new MemoryKv(() => nowMs);

  // 1. Authenticated + allowSubscribe = true -> subscribed & persisted on user record
  const redditOk = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      userId: 't2_subuser',
      username: 'sub_fan',
      postId: 't3_p5',
    },
    allowSubscribe: true,
  });
  await saveUserRecord(kv, 't2_subuser', {
    streak: 1,
    bestStreak: 1,
    lastDay: 5,
    plays: 1,
    sweeps: 1,
    subscribed: false,
  });

  const appOk = createServerApp(() => ({ kv, reddit: redditOk, nowMs: () => nowMs }));
  const subResOk = await appOk.request('/api/subscribe', { method: 'POST' });
  assert.equal(subResOk.status, 200);
  const subBodyOk = (await subResOk.json()) as SubscribeResponse;
  assert.equal(subBodyOk.type, 'subscribe');
  assert.equal(subBodyOk.subscribed, true);
  assert.equal((await loadUserRecord(kv, 't2_subuser')).subscribed, true);

  // 2. Native subscribe rejected (e.g. unpublished permission or restriction) -> fallbackUrl
  const redditFallback = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      userId: 't2_subuser2',
      username: 'sub_fan2',
      postId: 't3_p5',
    },
    allowSubscribe: false,
  });
  const appFallback = createServerApp(() => ({ kv, reddit: redditFallback, nowMs: () => nowMs }));
  const subResFb = await appFallback.request('/api/subscribe', { method: 'POST' });
  assert.equal(subResFb.status, 200);
  const subBodyFb = (await subResFb.json()) as SubscribeResponse;
  assert.equal(subBodyFb.subscribed, false);
  assert.equal(subBodyFb.fallbackUrl, 'https://www.reddit.com/r/sinspot_daily/');

  // 3. Logged-out guest -> returns subreddit URL fallback cleanly
  redditFallback.setContext({ userId: null, username: null });
  const subResGuest = await appFallback.request('/api/subscribe', { method: 'POST' });
  assert.equal(subResGuest.status, 200);
  const subBodyGuest = (await subResGuest.json()) as SubscribeResponse;
  assert.equal(subBodyGuest.subscribed, false);
  assert.equal(subBodyGuest.fallbackUrl, 'https://www.reddit.com/r/sinspot_daily/');
});
