import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseAppConfigJson } from '@devvit/shared-types/schemas/config-file.v1.js';
import {
  MemoryKv,
  MemoryRedditApi,
  MemoryTelemetryPort,
} from '../src/server/adapters/memory';
import { archetypeForDay } from '../src/server/core/generator';
import { createServerApp } from '../src/server/index';
import type { InitResponse } from '../src/shared/api';
import { weekdayOf } from '../src/shared/day';

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('T27.5 devvit.json enables journeys telemetry and keeps @devvit/* isolated from core and non-host client modules', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'devvit.json'), 'utf8');
  const parsed = parseAppConfigJson(JSON.parse(raw) as never, false);
  assert.equal(parsed.permissions.journeys, true);
  assert.equal(parsed.permissions.redis, true);
  assert.equal(parsed.permissions.reddit.enable, true);
  assert.equal(parsed.dev?.subreddit, 'sinspot_dev');

  const devvitImportRegex = /(?:from|import\s*\(|require\s*\()\s*['"]@devvit\//;

  for (const file of listTsFiles(path.resolve(process.cwd(), 'src/server/core'))) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(devvitImportRegex.test(src), false, `${file} must remain free of @devvit/* imports`);
  }

  for (const file of listTsFiles(path.resolve(process.cwd(), 'src/client'))) {
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
    if (rel === 'src/client/lib/host.ts') continue;
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(
      devvitImportRegex.test(src),
      false,
      `${rel} must isolate @devvit/* (including @devvit/analytics) inside src/client/lib/host.ts`,
    );
  }
});

test('T27.5 /api/telemetry/journey/* routes validate payloads, return userProgress signals, and degrade silently when denied', async () => {
  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_dev', userId: 't2_j1', username: 'journey_tester' },
  });
  const telemetry = new MemoryTelemetryPort({ receiptStatus: 'JOURNEY_RECEIPT_VALID', shouldNotifyClient: true });
  const app = createServerApp(() => ({ kv, reddit, telemetry, nowMs: () => nowMs }));

  // 1. app-ready
  const readyRes = await app.request('/api/telemetry/journey/app-ready', { method: 'POST' });
  assert.equal(readyRes.status, 200);
  const readyBody = (await readyRes.json()) as { receipt: { status: string } };
  assert.equal(readyBody.receipt.status, 'JOURNEY_RECEIPT_VALID');

  // 2. start
  const startRes = await app.request('/api/telemetry/journey/start', { method: 'POST' });
  assert.equal(startRes.status, 200);
  const startBody = (await startRes.json()) as { journeyId: string; receipt: { status: string } };
  assert.ok(startBody.journeyId.startsWith('journey_mem_'));

  // 3. validation guard on invalid progress (> 1)
  const badProgRes = await app.request('/api/telemetry/journey/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ journeyId: startBody.journeyId, progress: 1.5 }),
  });
  assert.equal(badProgRes.status, 400);

  // 4. valid progress & interaction & end
  const progRes = await app.request('/api/telemetry/journey/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      journeyId: startBody.journeyId,
      progress: 0.5,
      action: 'sin_found',
      actionDetails: 'L1',
    }),
  });
  assert.equal(progRes.status, 200);
  const progBody = (await progRes.json()) as { receipt: { status: string }; shouldNotifyClient: boolean };
  assert.equal(progBody.shouldNotifyClient, true);

  const intRes = await app.request('/api/telemetry/journey/interaction', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      journeyId: startBody.journeyId,
      action: 'worst_sin_vote',
      actionDetails: 'sin_01',
    }),
  });
  assert.equal(intRes.status, 200);

  const endRes = await app.request('/api/telemetry/journey/end', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      journeyId: startBody.journeyId,
      complete: true,
      game: { win: true, score: 575 },
    }),
  });
  assert.equal(endRes.status, 200);
  const endBody = (await endRes.json()) as { receipt: { status: string }; shouldNotifyClient: boolean };
  assert.equal(endBody.receipt.status, 'JOURNEY_RECEIPT_VALID');
  assert.equal(endBody.shouldNotifyClient, true);

  assert.equal(telemetry.events.length, 5);
  assert.equal(telemetry.events[0]!.kind, 'appReady');
  assert.equal(telemetry.events[4]!.kind, 'endJourney');

  // 5. Denied playtest / non-allowlisted receipt still returns clean 200 without failing requests
  telemetry.setReceiptStatus('JOURNEY_RECEIPT_DENIED_PLAYTEST', false);
  const deniedEndRes = await app.request('/api/telemetry/journey/end', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      journeyId: startBody.journeyId,
      complete: true,
      game: { win: false, score: 200 },
    }),
  });
  assert.equal(deniedEndRes.status, 200);
  const deniedBody = (await deniedEndRes.json()) as { receipt: { status: string }; shouldNotifyClient: boolean };
  assert.equal(deniedBody.receipt.status, 'JOURNEY_RECEIPT_DENIED_PLAYTEST');
  assert.equal(deniedBody.shouldNotifyClient, false);
});

test('T27.5 tomorrowHook on /api/init previews next issue schedule cleanly without spoiling answers', async () => {
  const nowMs = Date.parse('2026-12-08T12:00:00Z'); // Day 5 (NO. 006)
  const kv = new MemoryKv(() => nowMs);
  const reddit = new MemoryRedditApi({
    context: { subredditName: 'sinspot_dev', postId: 't3_t275', postDataDay: 5 },
  });
  const app = createServerApp(() => ({ kv, reddit, nowMs: () => nowMs }));

  const initRes = await app.request('/api/init');
  assert.equal(initRes.status, 200);
  const body = (await initRes.json()) as InitResponse;

  const tomorrowArch = archetypeForDay(6);
  const tomorrowCurve = weekdayOf(6);
  assert.ok(body.tomorrowHook.includes('NO. 007'));
  assert.ok(body.tomorrowHook.includes(tomorrowArch.productName));
  assert.ok(body.tomorrowHook.includes(`${tomorrowCurve.sinCount} sins`));
  assert.ok(body.tomorrowHook.includes('00:00 UTC'));
});
