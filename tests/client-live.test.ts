import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ApiClientError,
  archiveSummaryToItems,
  buildLiveShareText,
  buildTapFeedback,
  initResponseToScreenState,
  mapRoundStatus,
  mergeFinishResponse,
  mergeHintResponse,
  mergeTapResponse,
  readNodeLabelFromScene,
  toMockErrorNotice,
} from '../src/client/lib/api';
import {
  advanceActiveElapsedMs,
  clampElapsedMs,
  computeIdleMs,
  getOrCreateGuestToken,
  isIdleHintUnlocked,
  parseLaunchQuery,
  shouldShowFirstRunCoachMark,
} from '../src/client/lib/time';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { puzzleForDay } from '../src/server/core/generator';
import { resolveAncestorSinHit } from '../src/server/core/session';
import { createServerApp } from '../src/server/index';
import type {
  FinishResponse,
  HintResponse,
  InitResponse,
  TapResponse,
} from '../src/shared/api';
import { HINT_IDLE_MS, MAX_SESSION_ELAPSED_MS, TAP_DEBOUNCE_MS } from '../src/shared/config';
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

function createTestServer(nowMs: number = Date.parse('2026-12-08T10:00:00Z')) {
  const kv = new MemoryKv();
  const reddit = new MemoryRedditApi({
    context: {
      username: 'audit_tester',
      userId: 't2_audit_tester',
      postId: 't3_t17test',
      subredditName: 'sinspot_dev',
    },
  });
  const app = createServerApp(() => ({
    kv,
    reddit,
    context: {
      postId: 't3_t17test',
      subredditName: 'sinspot_dev',
      postData: undefined,
    },
    nowMs: () => nowMs,
  }));
  return { app, kv, reddit };
}

test('T17 time helpers clamp, track visibility/idle durations, and parse query safely', () => {
  assert.equal(clampElapsedMs(-50), 0);
  assert.equal(clampElapsedMs(Number.NaN), 0);
  assert.equal(clampElapsedMs(MAX_SESSION_ELAPSED_MS + 9999), MAX_SESSION_ELAPSED_MS);

  // Paused accumulator does not advance
  assert.equal(advanceActiveElapsedMs(12_000, 10_000, 25_000, false), 12_000);
  assert.equal(advanceActiveElapsedMs(12_000, null, 25_000, true), 12_000);
  // Active running accumulator advances linearly
  assert.equal(advanceActiveElapsedMs(12_000, 10_000, 25_500, true), 27_500);

  // Idle hint unlocks cleanly at HINT_IDLE_MS (45s) while round is active
  assert.equal(computeIdleMs(1000, 5000, true), 4000);
  assert.equal(computeIdleMs(1000, 5000, false), 0);
  assert.equal(isIdleHintUnlocked(HINT_IDLE_MS - 1, false, true), false);
  assert.equal(isIdleHintUnlocked(HINT_IDLE_MS, false, true), true);
  assert.equal(isIdleHintUnlocked(HINT_IDLE_MS + 5000, true, true), false);
  assert.equal(isIdleHintUnlocked(HINT_IDLE_MS + 5000, false, false), false);

  // First-run coach mark helper
  assert.equal(shouldShowFirstRunCoachMark(0, 'ready', false), true);
  assert.equal(shouldShowFirstRunCoachMark(1, 'ready', false), false);
  assert.equal(shouldShowFirstRunCoachMark(0, 'in-progress', false), false);
  assert.equal(shouldShowFirstRunCoachMark(0, 'ready', true), false);

  // Query parsing & guest token fallback in non-DOM environment
  assert.deepEqual(parseLaunchQuery('?day=4&practice=true'), { day: 4, practice: true });
  assert.deepEqual(parseLaunchQuery('?day=-1&practice=invalid'), {});
  assert.match(getOrCreateGuestToken(), /^[A-Za-z0-9_-]{8,48}$/);
  assert.equal(TAP_DEBOUNCE_MS, 250);
});

test('T17 api mappers translate live server round flow cleanly into Phase B UI states', async () => {
  const { app } = createTestServer();

  // 1. Fetch init for day 5
  const initHttp = await app.request('/api/init?day=5');
  assert.equal(initHttp.status, 200);
  const initData = (await initHttp.json()) as InitResponse;

  // Inline StartCard maps 'ready' -> 'idle' without leaking unfound answers
  const inlineState = initResponseToScreenState(initData, {
    surfaceMode: 'inline',
    treatReadyAsPlaying: false,
  });
  assert.equal(inlineState.round.status, 'idle');
  assert.equal(inlineState.sins.length, 0);
  assert.equal(inlineState.puzzle.dateLabel, initData.puzzle.shortDate);
  assert.equal(inlineState.user.username, 'audit_tester');
  assert.equal(inlineState.user.loggedIn, true);
  assert.equal(archiveSummaryToItems(initData.archive).length, initData.archive.length);

  // Expanded PlayStage maps 'ready' -> 'playing'
  const playState0 = initResponseToScreenState(initData, {
    surfaceMode: 'expanded',
    treatReadyAsPlaying: true,
    showCoachMark: true,
  });
  assert.equal(playState0.round.status, 'playing');
  assert.equal(playState0.round.showCoachMark, true);

  // 2. Request hint mid-round
  const hintHttp = await app.request('/api/hint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day: 5, practice: false }),
  });
  assert.equal(hintHttp.status, 200);
  const hintData = (await hintHttp.json()) as HintResponse;
  assert.ok(hintData.targetId);
  assert.ok(hintData.hintText);

  const afterHint = mergeHintResponse(initData, hintData);
  assert.equal(afterHint.round.hintUsed, true);
  assert.equal(afterHint.round.hintedTargetId, hintData.targetId);

  // 3. Submit a miss tap on a verified non-sin node
  const nonSinNid = findNonSinNodeId(5);
  const nodeLabel = readNodeLabelFromScene(initData.puzzle.scene, nonSinNid);
  const missHttp = await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 5,
      targetId: nonSinNid,
      ...(nodeLabel ? { nodeLabel } : {}),
      elapsedMs: 4200,
      practice: false,
    }),
  });
  assert.equal(missHttp.status, 200);
  const missData = (await missHttp.json()) as TapResponse;
  assert.equal(missData.outcome, 'miss');
  const missFeedback = buildTapFeedback(missData);
  assert.equal(missFeedback?.kind, 'miss');
  assert.equal(missFeedback?.spec, 'STRIKE 1 OF 3');

  const afterMiss = mergeTapResponse(afterHint, missData);
  const playAfterMiss = initResponseToScreenState(afterMiss, {
    surfaceMode: 'expanded',
    treatReadyAsPlaying: true,
    tapFeedback: missFeedback,
  });
  assert.equal(playAfterMiss.round.strikes, 1);
  assert.equal(playAfterMiss.round.status, 'playing');

  // 4. Submit hit on hinted sin target
  const hitHttp = await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 5,
      targetId: hintData.targetId,
      elapsedMs: 9100,
      practice: false,
    }),
  });
  assert.equal(hitHttp.status, 200);
  const hitData = (await hitHttp.json()) as TapResponse;
  assert.equal(hitData.outcome, 'hit');
  const hitFeedback = buildTapFeedback(hitData);
  assert.equal(hitFeedback?.kind, 'hit');
  assert.equal(hitFeedback?.targetElementId, hintData.targetId);
  const afterHit = mergeTapResponse(afterMiss, hitData);
  assert.equal(afterHit.revealedSins.length, 1);

  // 4b. Reloading GET /api/init mid-round restores strikes, found sins, elapsedMs, and hintedTargetId
  const reloadMidHttp = await app.request('/api/init?day=5');
  assert.equal(reloadMidHttp.status, 200);
  const reloadMidData = (await reloadMidHttp.json()) as InitResponse;
  assert.equal(reloadMidData.round.status, 'in-progress');
  assert.equal(reloadMidData.round.strikes, 1);
  assert.equal(reloadMidData.round.foundTargetIds.length, 1);
  assert.equal(reloadMidData.round.elapsedMs, 9100);
  assert.equal(reloadMidData.round.hintedTargetId, hintData.targetId);

  // 5. Give up finishes round and reveals all sins cleanly
  const finishHttp = await app.request('/api/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 5,
      reason: 'give-up',
      elapsedMs: 12_300,
      practice: false,
    }),
  });
  assert.equal(finishHttp.status, 200);
  const finishData = (await finishHttp.json()) as FinishResponse;
  const completedState = mergeFinishResponse(afterHit, finishData);
  assert.equal(completedState.round.status, 'gave-up');
  assert.equal(completedState.revealedSins.length, completedState.puzzle.sinCount);

  // 5b. Tapping after round finish returns 409 ROUND_LOCKED
  const lockedHttp = await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 5,
      targetId: nonSinNid,
      elapsedMs: 13_000,
      practice: false,
    }),
  });
  assert.equal(lockedHttp.status, 409);

  const resultUiState = initResponseToScreenState(completedState, {
    surfaceMode: 'expanded',
  });
  assert.equal(resultUiState.round.status, 'gave-up');
  assert.equal(mapRoundStatus('struck-out'), 'out-of-strikes');

  const shareText = buildLiveShareText(
    completedState.puzzle,
    completedState.round,
    completedState.revealedSins,
    false,
  );
  assert.match(shareText, /^Sinspot #6 · /);
  assert.match(shareText, /00:12 · 1 strike/);

  // 6. Error classification helper
  const invalidDayNotice = toMockErrorNotice(
    new ApiClientError('INVALID_DAY', 400, 'Issue day is out of range.'),
  );
  assert.equal(invalidDayNotice.code, 'missing-post');
  const netNotice = toMockErrorNotice(new Error('offline'), { hasCustomDay: true });
  assert.equal(netNotice.code, 'network');
  assert.equal(netNotice.secondaryLabel, 'Load today’s issue');
});

test('T17 entrypoints contain zero fixture state imports or direct Devvit SDK calls', () => {
  const splashSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/client/splash.tsx'),
    'utf8',
  );
  const gameSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/client/game.tsx'),
    'utf8',
  );
  const apiSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/client/lib/api.ts'),
    'utf8',
  );

  for (const src of [splashSrc, gameSrc, apiSrc]) {
    assert.equal(src.includes('MOCK_STATES'), false, 'Found forbidden MOCK_STATES import');
    assert.equal(src.includes('/api/t12/templates'), false, 'Found forbidden T12 fixture endpoint');
    assert.equal(src.includes('@devvit/'), false, 'Client code outside host.ts must not import @devvit/*');
  }
});
