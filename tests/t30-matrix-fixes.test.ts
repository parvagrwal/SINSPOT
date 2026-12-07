import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { Scope as RunAsScope } from '@devvit/protos/json/reddit/devvit/app_permission/v1/app_permission.js';
import { parseAppConfigJson } from '@devvit/shared-types/schemas/config-file.v1.js';
import { MemoryKv, MemoryRedditApi } from '../src/server/adapters/memory';
import { puzzleForDay } from '../src/server/core/generator';
import { createServerApp } from '../src/server/index';
import type { InitResponse, TapResponse } from '../src/shared/api';

test('T30 Row 6: fresh player init rings 1 L1 sin via coachTargetId, tapping hits, and reload/practice omit it', async () => {
  const nowMs = Date.parse('2026-12-07T12:00:00Z'); // Day 4
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: {
      subredditName: 'sinspot_daily',
      postId: 't3_matrix_d4',
      postDataDay: 4,
      userId: 't2_fresh_user',
      username: 'fresh_reviewer',
    },
  });

  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));
  const puzzle = puzzleForDay(4);
  const l1SinIds = new Set(puzzle.sins.filter((s) => s.level === 'L1').map((s) => s.targetId));

  // 1. First-ever ready load provides one L1 target ID for the red-ring coach mark
  const initRes = await app.request('/api/init');
  assert.equal(initRes.status, 200);
  const initPayload = (await initRes.json()) as InitResponse;
  assert.ok(initPayload.coachTargetId, 'Fresh ready daily init should include coachTargetId');
  assert.equal(
    l1SinIds.has(initPayload.coachTargetId),
    true,
    'coachTargetId must point to an L1 sin',
  );

  // 2. Practice load omits coachTargetId even for fresh players
  const practiceRes = await app.request('/api/init?day=1&practice=true');
  assert.equal(practiceRes.status, 200);
  const practicePayload = (await practiceRes.json()) as InitResponse;
  assert.equal(practicePayload.coachTargetId, undefined);

  // 3. Tapping the ringed L1 element registers as a valid hit
  const tapRes = await app.request('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      day: 4,
      targetId: initPayload.coachTargetId,
      elapsedMs: 1400,
    }),
  });
  assert.equal(tapRes.status, 200);
  const tapPayload = (await tapRes.json()) as TapResponse;
  assert.equal(tapPayload.outcome, 'hit');
  assert.equal(tapPayload.sin?.targetId, initPayload.coachTargetId);

  // 4. Mid-round reload omits coachTargetId once progress has started
  const midReload = await app.request('/api/init');
  assert.equal(midReload.status, 200);
  const midPayload = (await midReload.json()) as InitResponse;
  assert.equal(midPayload.round.status, 'in-progress');
  assert.equal(midPayload.coachTargetId, undefined);
});

test('T30 Row 18: devvit.json grants only SUBSCRIBE_TO_SUBREDDIT under permissions.reddit.asUser', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'devvit.json'), 'utf8');
  const json = JSON.parse(raw) as { permissions?: { reddit?: { asUser?: unknown } } };
  const parsed = parseAppConfigJson(json as never, false);
  assert.equal(parsed.permissions.reddit.enable, true);
  assert.deepEqual(json.permissions?.reddit?.asUser, ['SUBSCRIBE_TO_SUBREDDIT']);
  assert.deepEqual(parsed.permissions.reddit.asUser, [RunAsScope.SUBSCRIBE_TO_SUBREDDIT]);
});

test('T30 Rows 2, 4, 6 & 12: 100dvh game containers, margin-note precedence, practice tags, and StartCard <3 benchmark gate', () => {
  const clientRoot = path.resolve(process.cwd(), 'src/client');
  const gameTsx = fs.readFileSync(path.join(clientRoot, 'game.tsx'), 'utf8');
  const playStageTsx = fs.readFileSync(path.join(clientRoot, 'components/PlayStage.tsx'), 'utf8');
  const gameHeaderTsx = fs.readFileSync(path.join(clientRoot, 'components/GameHeader.tsx'), 'utf8');
  const startCardTsx = fs.readFileSync(path.join(clientRoot, 'components/StartCard.tsx'), 'utf8');
  const resultCardTsx = fs.readFileSync(path.join(clientRoot, 'components/ResultCard.tsx'), 'utf8');
  const indexCss = fs.readFileSync(path.join(clientRoot, 'index.css'), 'utf8');

  assert.equal(gameTsx.includes('h-screen'), false, 'game.tsx must use h-dvh instead of h-screen');
  assert.match(gameTsx, /h-dvh w-full overflow-hidden/);
  assert.match(gameTsx, /firstRunCoachTarget/);
  assert.match(gameTsx, /tap Join to follow SINSPOT/);

  const hintIdx = playStageTsx.indexOf('{activeHint ? (');
  const feedbackIdx = playStageTsx.indexOf(': state.tapFeedback ? (');
  const coachIdx = playStageTsx.indexOf(': state.round.showCoachMark ? (');
  assert.ok(hintIdx > 0 && feedbackIdx > hintIdx && coachIdx > feedbackIdx);

  assert.match(gameHeaderTsx, /PRACTICE · UNSCORED/);
  assert.match(startCardTsx, /!state\.isPractice && state\.community\.plays >= 3/);
  assert.match(
    resultCardTsx,
    /flex flex-col @\[520px\]:flex-row @\[520px\]:items-baseline @\[520px\]:justify-between/,
    'Answer Key rows must stack title and spec vertically on narrow phones',
  );
  assert.equal(
    resultCardTsx.includes('hidden @[380px]:inline'),
    false,
    'Answer Key spec must not use @[380px] inline row squeeze that overlaps on phones',
  );
  assert.match(indexCss, /--ink-muted:\s*#a69d90;/);
  assert.match(indexCss, /--bg-paper-elevated:\s*#2c2722;/);
  assert.match(indexCss, /--proof-red-fill:\s*#c93323;/);
  assert.match(indexCss, /--approval-forest-fill:\s*#187046;/);
});
