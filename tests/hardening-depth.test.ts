import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { puzzleForDay, validateGeneratedPuzzle } from '../src/server/core/generator';
import { applyTap, createInitialSession, resolveAncestorSinHit } from '../src/server/core/session';
import { applyCompletedRoundToUser } from '../src/server/core/stats';
import { REDIS_KEYS } from '../src/server/core/store';
import { createServerApp } from '../src/server/index';
import type {
  BlitzRoundDeal,
  BlitzTapResponse,
  FocusVoteResponse,
  InitResponse,
  PeerPassDonateResponse,
  PeerPassUseResponse,
  TapResponse,
} from '../src/shared/api';
import type { SceneNode } from '../src/shared/scene';

function findNonSinNodeId(puzzle: ReturnType<typeof puzzleForDay>): string {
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
  throw new Error('Expected at least one non-sin node in puzzle');
}

test('A1: /api/init strips sinFlags & sin-* answer strings and installSalt rotates day >= 7 while locking day <= 6', async () => {
  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_dev',
      userId: 't2_sec',
      username: 'sec_tester',
      postId: 't3_sec5',
      postDataDay: 5,
    },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  const initRes = await app.request('/api/init');
  assert.equal(initRes.status, 200);
  const initBody = (await initRes.json()) as InitResponse;
  const serializedScene = JSON.stringify(initBody.puzzle.scene);
  assert.equal(serializedScene.includes('sinFlags'), false, 'Client scene must not expose sinFlags');
  assert.equal(serializedScene.includes('sin-'), false, 'Client scene must not leak sin-* flag names');

  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/client/game-effects.css'), 'utf8');
  assert.equal(/\n\.sin-/.test(css), false, 'game-effects.css must not expose .sin-* DOM classes');

  // Install trigger seeds secret salt; day <= 6 stays locked, day >= 7 shifts deterministically
  const installRes = await app.request('/internal/triggers/on-app-install', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'AppInstall' }),
  });
  assert.equal(installRes.status, 200);
  const storedSalt = await kv.get(REDIS_KEYS.installSalt);
  assert.ok(storedSalt && storedSalt.length >= 16);

  assert.deepEqual(puzzleForDay(5, { salt: storedSalt }), puzzleForDay(5));
  assert.notEqual(
    puzzleForDay(7, { salt: storedSalt }).sins[0]?.targetId,
    puzzleForDay(7).sins[0]?.targetId,
  );
});

test('A2: server timing integrity blocks sub-human/parallel sweeps from top-3 leaders and prevents active downward spoofing', async () => {
  let nowMs = Date.parse('2026-12-08T12:00:00Z');
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_daily', postId: 't3_a2', postDataDay: 5 },
    users: {
      t2_bot: { id: 't2_bot', username: 'fast_bot', snoovatarUrl: null },
      t2_u1: { id: 't2_u1', username: 'real_a', snoovatarUrl: null },
      t2_u2: { id: 't2_u2', username: 'real_b', snoovatarUrl: null },
      t2_u3: { id: 't2_u3', username: 'real_c', snoovatarUrl: null },
    },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));
  const p5 = puzzleForDay(5);

  // Instant 0ms parallel sweep with spoofed elapsedMs=1200 must NOT enter leaderboard
  reddit.setContext({ userId: 't2_bot', username: 'fast_bot' });
  for (const sin of p5.sins) {
    await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 5, targetId: sin.targetId, elapsedMs: 1200 }),
    });
  }
  const zAfterBot = await kv.zRange(REDIS_KEYS.dayLeaders(5), 0, 10);
  assert.equal(zAfterBot.some((m) => m.member === 't2_bot'), false);

  // Continuous active step downward spoof check in applyTap: taking 20s wall time between taps enforces floor
  let session = createInitialSession(5);
  const tap1 = applyTap(session, p5, {
    targetId: p5.sins[0]!.targetId,
    elapsedMs: 1000,
    nowMs: 1_000_000,
  });
  session = tap1.session;
  const tap2Spoofed = applyTap(session, p5, {
    targetId: p5.sins[1]!.targetId,
    elapsedMs: 1200,
    nowMs: 1_020_000, // 20s active elapsed on server!
  });
  assert.ok(
    tap2Spoofed.session.elapsedMs >= 17_000,
    `Expected server active floor >= 17000ms, got ${tap2Spoofed.session.elapsedMs}`,
  );
});

test('A3: CI runs full npm test, launch refuses devvit publish, and self-hosted OFL 1.1 notices exist', () => {
  const root = process.cwd();
  const ciYaml = fs.readFileSync(path.join(root, '.github/workflows/ci.yaml'), 'utf8');
  assert.match(ciYaml, /run:\s*npm test\b/);

  const pkgRaw = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  assert.equal(pkgRaw.scripts?.launch?.includes('devvit publish'), false);

  assert.ok(fs.existsSync(path.join(root, 'public/fonts/OFL-1.1.txt')));
  assert.ok(fs.existsSync(path.join(root, 'public/fonts/ATTRIBUTION.md')));
});

test('B1: Crowd Audit Focus vote on Day 7 shapes Day 8 strict-two-strikes rules & Peer Pass rescues with live username attribution', async () => {
  const nowMs = Date.parse('2026-12-10T10:00:00Z'); // Day 7
  const kv = new MemoryKv(() => nowMs);
  let dayOffset = 0;
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      userId: 't2_donor',
      username: 'donor_hero',
      postId: 't3_d7',
      postDataDay: 7,
    },
    users: {
      t2_donor: { id: 't2_donor', username: 'donor_hero', snoovatarUrl: null },
      t2_rescue: { id: 't2_rescue', username: 'close_call', snoovatarUrl: null },
    },
  });
  reddit.getSettingNumber = async (name, fallback = 0) => (name === 'dayOffset' ? dayOffset : fallback);
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  // 1. Donor votes strict-two-strikes for tomorrow (Day 8)
  const voteRes = await app.request('/api/focus-vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 7, focusId: 'strict-two-strikes' }),
  });
  assert.equal(voteRes.status, 200);
  const voteBody = (await voteRes.json()) as FocusVoteResponse;
  assert.equal(voteBody.tomorrowFocus.userFocusVoteId, 'strict-two-strikes');
  assert.equal(voteBody.tomorrowFocus.votesByFocus['strict-two-strikes'], 1);

  // 2. Roll over to Day 8 -> High-Stakes Strict Audit applies automatically (maxStrikes = 2)
  dayOffset = 1;
  reddit.setContext({ postId: 't3_d8', postDataDay: 8 });
  const initD8 = (await (await app.request('/api/init')).json()) as InitResponse;
  assert.equal(initD8.community.activeFocus?.id, 'strict-two-strikes');
  assert.equal(initD8.round.maxStrikes, 2);

  // 3. Donor completes Day 8 clean sweep and donates a Peer Pass
  const p8 = puzzleForDay(8);
  for (const sin of p8.sins) {
    await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 8, targetId: sin.targetId, elapsedMs: 12_000 }),
    });
  }
  const donateRes = await app.request('/api/peer-pass/donate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 8 }),
  });
  assert.equal(donateRes.status, 200);
  const donateBody = (await donateRes.json()) as PeerPassDonateResponse;
  assert.equal(donateBody.donatedNow, true);
  assert.equal(donateBody.peerPassPool, 1);
  assert.deepEqual(donateBody.peerPassDonors, ['donor_hero']);

  // Verify zero usernames in Peer Pass Redis keys
  const rawDonorsHash = await kv.hGetAll(REDIS_KEYS.dayPeerDonors(8));
  assert.equal(JSON.stringify(rawDonorsHash).includes('donor_hero'), false);

  // 4. Second player takes 1 strike on strict Day 8 (now 1/2 = final strike) -> uses Peer Pass rescue
  reddit.setContext({ userId: 't2_rescue', username: 'close_call' });
  const safeId = findNonSinNodeId(p8);
  await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 8, targetId: safeId, elapsedMs: 3000 }),
  });

  const rescueRes = await app.request('/api/peer-pass/use', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 8, practice: false }),
  });
  assert.equal(rescueRes.status, 200);
  const rescueBody = (await rescueRes.json()) as PeerPassUseResponse;
  assert.equal(rescueBody.donorUsername, 'donor_hero');
  assert.equal(rescueBody.peerPassPool, 0);
  assert.equal(rescueBody.round.peerPassUsed, true);
  assert.ok(p8.sins.some((s) => s.targetId === rescueBody.targetId));

  // Second miss ends strict round cleanly at 2/2 strikes
  const miss2 = (await (
    await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 8, targetId: safeId, elapsedMs: 6000 }),
    })
  ).json()) as TapResponse;
  assert.equal(miss2.round.status, 'struck-out');
  assert.equal(miss2.round.strikes, 2);
});

test('B2: Streak Shield absorbs 1 missed day at streak >= 3, Stamps track unique archetypes, Blitz runs unscored, and cycle >= 1 refreshes copy', async () => {
  // 1. Streak Shield + Stamp Passport
  let rec = {
    streak: 0,
    bestStreak: 0,
    lastDay: null as number | null,
    plays: 0,
    sweeps: 0,
    subscribed: false,
    streakShields: 0,
    shieldSavedDay: null as number | null,
    unlockedArchetypes: [] as readonly string[],
    blitzBest: 0,
  };
  const makeSession = (day: number) => ({
    day,
    status: 'clean-sweep' as const,
    foundSinIds: ['s1', 's2', 's3'],
    foundTargetIds: ['a', 'b', 'c'],
    strikes: 0,
    maxStrikes: 3,
    elapsedMs: 12_000,
    hintUsed: false,
    hintedTargetId: null,
    startedAtMs: 1000,
    lastActionAtMs: 13_000,
    serverActiveMs: 12_000,
    finishedAtMs: 13_000,
    tapHistory: ['found', 'found', 'found'] as const,
  });

  for (const [d, arch] of [
    [1, 'bank-transfer'],
    [2, 'music-player'],
    [3, 'shopping-cart'],
  ] as const) {
    rec = {
      ...rec,
      ...applyCompletedRoundToUser(rec, {
        day: d,
        session: makeSession(d),
        isPractice: false,
        archetypeId: arch,
      }).record,
    };
  }
  assert.equal(rec.streak, 3);
  assert.equal(rec.streakShields, 1);
  assert.equal(rec.unlockedArchetypes?.length, 3);

  // Miss Day 4 (gap === 2 from Day 3 to Day 5) -> shield absorbs miss & continues streak to 4
  const savedRes = applyCompletedRoundToUser(rec, {
    day: 5,
    session: makeSession(5),
    isPractice: false,
    archetypeId: 'food-checkout',
  });
  assert.equal(savedRes.updated, true);
  assert.equal(savedRes.record.streak, 4);
  assert.equal(savedRes.record.streakShields, 0);
  assert.equal(savedRes.record.shieldSavedDay, 5);
  assert.equal(savedRes.record.unlockedArchetypes?.length, 4);

  // 2. Endless Audit Blitz deals randomized screens & scores without touching daily streak
  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_dev', userId: 't2_bz', username: 'blitz_ace' },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  const dealRes = await app.request('/api/blitz/next');
  assert.equal(dealRes.status, 200);
  const deal = (await dealRes.json()) as BlitzRoundDeal;
  assert.equal(JSON.stringify(deal.puzzle.scene).includes('sinFlags'), false);

  // Tap an arbitrary non-root node in blitz puzzle cleanly (verifies validation path & zero crash)
  const firstChild = deal.puzzle.scene.root.children[0]!;
  const tapRes = await app.request('/api/blitz/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: deal.token,
      targetId: firstChild.id,
      foundTargetIds: [],
      strikes: 0,
      score: 0,
    }),
  });
  assert.equal(tapRes.status, 200);
  const tapBody = (await tapRes.json()) as BlitzTapResponse;
  assert.ok(tapBody.outcome === 'hit' || tapBody.outcome === 'miss');

  // 3. Multi-cycle copy variants refresh day >= 14 while validating cleanly over 60 days
  for (let d = 0; d < 60; d += 1) {
    const p = puzzleForDay(d);
    assert.deepEqual(validateGeneratedPuzzle(p), []);
  }
  const day5 = puzzleForDay(5);
  const day19 = puzzleForDay(19);
  assert.notEqual(day5.productName, day19.productName);
});

test('C1: 0.0.7 regressions — Practice Peer Pass preview preserves daily pool, subscribe fallback persists followOpened, and Blitz timer runs independently', async () => {
  const nowMs = Date.parse('2026-12-09T12:00:00Z'); // Day 6
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_dev',
      userId: 't2_donor6',
      username: 'donor_six',
      postId: 't3_d6',
      postDataDay: 6,
    },
    users: {
      t2_donor6: { id: 't2_donor6', username: 'donor_six', snoovatarUrl: null },
      t2_pract: { id: 't2_pract', username: 'prac_tester', snoovatarUrl: null },
    },
    allowSubscribe: false,
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  // 1. Donor sweeps Day 6 and donates a Peer Pass into Day 6's live pool
  const p6 = puzzleForDay(6);
  for (const sin of p6.sins) {
    await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 6, targetId: sin.targetId, elapsedMs: 12_000 }),
    });
  }
  const donateRes = await app.request('/api/peer-pass/donate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 6 }),
  });
  assert.equal(donateRes.status, 200);
  assert.equal(await kv.get(REDIS_KEYS.dayPeerPool(6)), '1');

  // 2. Second player opens Practice Issue #3 (day 2, own pool 0) -> inherits Day 6 rescue preview
  reddit.setContext({ userId: 't2_pract', username: 'prac_tester' });
  const initPractice = (await (
    await app.request('/api/init?day=2&practice=1')
  ).json()) as InitResponse;
  assert.equal(initPractice.isPractice, true);
  assert.equal(initPractice.community.peerPassPool, 1);
  assert.deepEqual(initPractice.community.peerPassDonors, ['donor_six']);

  // Take 2 wrong strikes on Practice Day 2, then redeem Peer Pass -> succeeds without depleting Day 6 pool
  const p2 = puzzleForDay(2);
  const safe2 = findNonSinNodeId(p2);
  for (const t of [3000, 6000]) {
    await app.request('/api/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 2, practice: true, targetId: safe2, elapsedMs: t }),
    });
  }
  const pracRescue = await app.request('/api/peer-pass/use', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 2, practice: true }),
  });
  assert.equal(pracRescue.status, 200);
  const pracBody = (await pracRescue.json()) as PeerPassUseResponse;
  assert.equal(pracBody.donorUsername, 'donor_six');
  assert.equal(pracBody.round.peerPassUsed, true);
  assert.equal(await kv.get(REDIS_KEYS.dayPeerPool(6)), '1');

  // 2b. Even if today's pool moves to 0 on rollover (Day 7), Practice finds active pool from Day 6 without mutating it
  const nowDay7Ms = Date.parse('2026-12-10T12:00:00Z'); // Day 7
  const appDay7 = createServerApp(() => ({ kv, reddit, nowMs: () => nowDay7Ms }));
  const initD7Prac = (await (
    await appDay7.request('/api/init?day=3&practice=1')
  ).json()) as InitResponse;
  assert.equal(initD7Prac.community.peerPassPool, 1);
  assert.deepEqual(initD7Prac.community.peerPassDonors, ['donor_six']);

  // 3. Denied native subscribe persists followOpened across reopen without claiming subscribed=true
  const subRes = await app.request('/api/subscribe', { method: 'POST' });
  assert.equal(subRes.status, 200);
  const reInit = (await (await app.request('/api/init')).json()) as InitResponse;
  assert.equal(reInit.user.subscribed, false);
  assert.equal(reInit.user.followOpened, true);

  // 4. Client UI & Blitz timer structural guarantees
  const playStageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/client/components/PlayStage.tsx'),
    'utf8',
  );
  assert.match(playStageSrc, /aria-label="Peer Pass rescue prompt"/);
  assert.match(playStageSrc, /aria-label="Peer Pass pool indicator"/);
  assert.match(playStageSrc, /flex-wrap items-center justify-between/);

  const gameSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/client/game.tsx'), 'utf8');
  assert.match(gameSrc, /const timerResetKey = blitz \? `blitz:\$\{blitzRunEpoch\}` : resetKey/);
  assert.match(gameSrc, /followOpened=\{followOpened\}/);
});
