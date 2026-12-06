import assert from 'node:assert/strict';
import test from 'node:test';
import {
  archiveSummaryToItems,
  mergeTapResponse,
} from '../src/client/lib/api';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { puzzleForDay } from '../src/server/core/generator';
import { REDIS_KEYS } from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type {
  ArchiveResponse,
  InitResponse,
  TapResponse,
} from '../src/shared/api';
import { ANCHOR_UTC, ARCHIVE_LIMIT, MS_PER_DAY } from '../src/shared/config';

test('T27 GET /api/archive lists published issues up to ARCHIVE_LIMIT (14) in reverse chronological order', async () => {
  // Day 0 -> 1 issue (#1)
  const kv0 = new MemoryKv();
  const reddit0 = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', userId: 't2_arch', username: 'arch_user' },
  });
  const app0 = createServerApp(() => ({
    kv: kv0,
    reddit: reddit0,
    nowMs: () => ANCHOR_UTC + 12 * 3_600_000,
  }));
  const res0 = await app0.request('/api/archive');
  assert.equal(res0.status, 200);
  const body0 = (await res0.json()) as ArchiveResponse;
  assert.equal(body0.type, 'archive');
  assert.equal(body0.todayDay, 0);
  assert.equal(body0.issues.length, 1);
  assert.equal(body0.issues[0]?.issueCode, 'NO. 001');
  assert.equal(body0.issues[0]?.isToday, true);

  // Day 5 -> 6 issues (#6 down to #1)
  const day5Ms = ANCHOR_UTC + 5 * MS_PER_DAY + 12 * 3_600_000;
  const app5 = createServerApp(() => ({
    kv: new MemoryKv(),
    reddit: reddit0,
    nowMs: () => day5Ms,
  }));
  const res5 = await app5.request('/api/archive');
  assert.equal(res5.status, 200);
  const body5 = (await res5.json()) as ArchiveResponse;
  assert.equal(body5.todayDay, 5);
  assert.equal(body5.issues.length, 6);
  assert.deepEqual(
    body5.issues.map((i) => i.day),
    [5, 4, 3, 2, 1, 0],
  );
  assert.equal(body5.issues[0]?.isToday, true);
  assert.equal(body5.issues[5]?.issueCode, 'NO. 001');
  assert.equal(body5.issues[2]?.editionTag, 'Sunday Audit');

  // Day 20 -> capped at ARCHIVE_LIMIT (14) issues (day 20 down to day 7)
  const day20Ms = ANCHOR_UTC + 20 * MS_PER_DAY + 12 * 3_600_000;
  const app20 = createServerApp(() => ({
    kv: new MemoryKv(),
    reddit: reddit0,
    nowMs: () => day20Ms,
  }));
  const res20 = await app20.request('/api/archive');
  assert.equal(res20.status, 200);
  const body20 = (await res20.json()) as ArchiveResponse;
  assert.equal(body20.todayDay, 20);
  assert.equal(body20.issues.length, ARCHIVE_LIMIT);
  assert.equal(body20.issues[0]?.day, 20);
  assert.equal(body20.issues[ARCHIVE_LIMIT - 1]?.day, 20 - ARCHIVE_LIMIT + 1);
});

test('T27 opening Issue #1 from archive plays cleanly in practice mode with zero streak mutation', async () => {
  const settingsMap: Record<string, number> = { dayOffset: 0 };
  let activeDay = 4;
  const kv = new MemoryKv(() => ANCHOR_UTC + activeDay * MS_PER_DAY + 12 * 3_600_000);
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      postId: 't3_arch_post',
      userId: 't2_reader',
      username: 'careful_reader',
    },
    users: {
      t2_reader: { id: 't2_reader', username: 'careful_reader', snoovatarUrl: null },
    },
  });
  reddit.getSettingNumber = async (name: string, fallback = 0) => settingsMap[name] ?? fallback;

  const app = createServerApp(() => ({
    kv,
    reddit,
    nowMs: () => ANCHOR_UTC + activeDay * MS_PER_DAY + 12 * 3_600_000,
  }));

  // Step 1: Complete day 4 in scored mode so user starts with a baseline streak of 1.
  const puzzle4 = puzzleForDay(4);
  for (const sin of puzzle4.sins) {
    const res = await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 4, targetId: sin.targetId, elapsedMs: 14_000 }),
    });
    assert.equal(res.status, 200);
  }

  // Advance clock to day 5 (today is NO. 006)
  activeDay = 5;

  // Step 2: Open Issue #1 (day 0, NO. 001) in archive practice mode.
  const initRes = await app.request('/api/init?day=0&practice=true');
  assert.equal(initRes.status, 200);
  let clientInit = (await initRes.json()) as InitResponse;
  assert.equal(clientInit.day, 0);
  assert.equal(clientInit.todayDay, 5);
  assert.equal(clientInit.isPractice, true);
  assert.equal(clientInit.puzzle.issueCode, 'NO. 001');
  assert.equal(clientInit.user.streak, 1);
  assert.equal(clientInit.user.bestStreak, 1);
  assert.equal(clientInit.user.totalPlayed, 1);
  assert.equal(clientInit.user.totalSweeps, 1);
  assert.equal(clientInit.archive.length, 6);
  assert.equal(clientInit.archive.find((item) => item.day === 0)?.completed, false);

  // Play Issue #1 cleanly through /api/tap to clean sweep
  const puzzle0 = puzzleForDay(0);
  let lastTap: TapResponse | null = null;
  for (const sin of puzzle0.sins) {
    const tapRes = await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        day: 0,
        targetId: sin.targetId,
        elapsedMs: 11_500,
        practice: true,
      }),
    });
    assert.equal(tapRes.status, 200);
    lastTap = (await tapRes.json()) as TapResponse;
    clientInit = mergeTapResponse(clientInit, lastTap);
  }

  assert.ok(lastTap);
  assert.equal(lastTap.completed, true);
  assert.equal(lastTap.round.status, 'clean-sweep');

  // Verify ZERO streak/stats/leaderboard mutation
  assert.equal(lastTap.user.streak, 1);
  assert.equal(lastTap.user.bestStreak, 1);
  assert.equal(lastTap.user.totalPlayed, 1);
  assert.equal(lastTap.user.totalSweeps, 1);
  assert.equal(lastTap.user.lastDay, 4);
  assert.equal(lastTap.community.plays, 0);
  assert.deepEqual(lastTap.community.leaders, []);
  assert.equal((await kv.zRange(REDIS_KEYS.dayLeaders(0), 0, 10)).length, 0);

  // Verify optimistic client archive progression + live GET /api/archive match
  const optimisticItems = archiveSummaryToItems(clientInit.archive);
  const optimisticDay0 = optimisticItems.find((item) => item.day === 0);
  assert.equal(optimisticDay0?.completed, true);
  assert.equal(optimisticDay0?.foundCount, puzzle0.sinCount);

  const archiveRes = await app.request('/api/archive');
  assert.equal(archiveRes.status, 200);
  const archiveBody = (await archiveRes.json()) as ArchiveResponse;
  const serverDay0 = archiveBody.issues.find((item) => item.day === 0);
  const serverDay4 = archiveBody.issues.find((item) => item.day === 4);
  const serverDay5 = archiveBody.issues.find((item) => item.day === 5);

  assert.equal(serverDay0?.completed, true);
  assert.equal(serverDay0?.foundCount, puzzle0.sinCount);
  assert.equal(serverDay4?.completed, true);
  assert.equal(serverDay5?.completed, false);
  assert.equal(serverDay5?.isToday, true);
});
