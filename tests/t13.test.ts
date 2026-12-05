import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANCHOR_UTC,
  ANCHOR_UTC_ISO,
  ARCHETYPE_ROTATION_DAYS,
  ARCHIVE_LIMIT,
  COMMUNITY_MIN_PLAYS,
  HINT_IDLE_MS,
  LEADERS_MIN_ENTRIES,
  MAX_STRIKES,
  MS_PER_DAY,
  TAP_DEBOUNCE_MS,
  WEEKDAY_CURVE,
  type UtcWeekdayNumber,
} from '../src/shared/config';
import {
  clampDayIndex,
  dateLabel,
  dayIndex,
  formatCountdownUtc,
  issueCodeOf,
  issueNumberOf,
  issueOf,
  msUntilNextReset,
  shortDateOf,
  utcStartOfDay,
  weekdayOf,
} from '../src/shared/day';
import {
  hashSeed,
  mulberry32,
  nextInt,
  pickOne,
  sampleDistinct,
  seededShuffle,
} from '../src/shared/rng';
import type {
  ApiErrorResponse,
  InitResponse,
  TapRequest,
  TapResponse,
} from '../src/shared/api';

test('T13 config constants lock SINSPOT rules', () => {
  assert.equal(ANCHOR_UTC_ISO, '2026-12-03T00:00:00Z');
  assert.equal(ANCHOR_UTC, Date.parse('2026-12-03T00:00:00Z'));
  assert.equal(MS_PER_DAY, 86_400_000);
  assert.equal(MAX_STRIKES, 3);
  assert.equal(ARCHIVE_LIMIT, 14);
  assert.equal(COMMUNITY_MIN_PLAYS, 3);
  assert.equal(LEADERS_MIN_ENTRIES, 3);
  assert.equal(ARCHETYPE_ROTATION_DAYS, 14);
  assert.equal(HINT_IDLE_MS, 45_000);
  assert.equal(TAP_DEBOUNCE_MS, 250);
});

test('T13 weekday difficulty curve matches locked tier sums', () => {
  const expected: Record<UtcWeekdayNumber, { total: number; mix: [number, number, number]; tag: string | null }> = {
    1: { total: 3, mix: [3, 0, 0], tag: null },
    2: { total: 3, mix: [2, 1, 0], tag: null },
    3: { total: 4, mix: [2, 2, 0], tag: null },
    4: { total: 4, mix: [1, 2, 1], tag: null },
    5: { total: 5, mix: [2, 2, 1], tag: null },
    6: { total: 5, mix: [1, 3, 1], tag: null },
    0: { total: 5, mix: [1, 2, 2], tag: 'Sunday Audit' },
  };

  for (const rawDay of [0, 1, 2, 3, 4, 5, 6] as const) {
    const spec = WEEKDAY_CURVE[rawDay];
    const exp = expected[rawDay];
    assert.equal(spec.utcDay, rawDay);
    assert.equal(spec.sinCount, exp.total);
    assert.equal(spec.tiers.L1 + spec.tiers.L2 + spec.tiers.L3, spec.sinCount);
    assert.deepEqual([...spec.tierMix], exp.mix);
    assert.deepEqual([spec.tiers.L1, spec.tiers.L2, spec.tiers.L3], exp.mix);
    assert.equal(spec.editionTag, exp.tag);
  }
});

test('T13 UTC day math handles pre-anchor clamp and 23:59:59Z -> 00:00:00Z rollover', () => {
  const preAnchor = Date.parse('2026-12-02T23:59:59Z');
  assert.equal(dayIndex(preAnchor), 0);
  assert.equal(issueNumberOf(dayIndex(preAnchor)), 1);
  assert.equal(issueOf(dayIndex(preAnchor)), 'Issue #1');
  assert.equal(dateLabel(0), 'NO. 001 · THU 3 DEC');

  const anchorStart = Date.parse('2026-12-03T00:00:00Z');
  assert.equal(dayIndex(anchorStart), 0);
  assert.equal(utcStartOfDay(0), anchorStart);
  assert.equal(msUntilNextReset(anchorStart), MS_PER_DAY);
  assert.equal(formatCountdownUtc(msUntilNextReset(anchorStart)), '24:00:00');

  const beforeRollover = Date.parse('2026-12-08T23:59:59Z');
  assert.equal(dayIndex(beforeRollover), 5);
  assert.equal(issueOf(5), 'Issue #6');
  assert.equal(issueCodeOf(5), 'NO. 006');
  assert.equal(shortDateOf(5), 'TUE 8 DEC');
  assert.equal(dateLabel(5), 'NO. 006 · TUE 8 DEC');
  assert.equal(msUntilNextReset(beforeRollover), 1000);
  assert.equal(formatCountdownUtc(msUntilNextReset(beforeRollover)), '00:00:01');

  const atRollover = Date.parse('2026-12-09T00:00:00Z');
  assert.equal(dayIndex(atRollover), 6);
  assert.equal(issueOf(6), 'Issue #7');
  assert.equal(dateLabel(6), 'NO. 007 · WED 9 DEC');
  assert.equal(msUntilNextReset(atRollover), MS_PER_DAY);

  assert.equal(clampDayIndex(-5), 0);
  assert.equal(clampDayIndex(Number.NaN), 0);
  assert.equal(formatCountdownUtc(-500), '00:00:00');
  assert.equal(formatCountdownUtc(3_661_000), '01:01:01');
});

test('T13 archive days 0..6 align with calendar dates and weekday curve', () => {
  const expectedDays = [
    { day: 0, shortDate: 'THU 3 DEC', key: 'thu', sins: 4, tag: null },
    { day: 1, shortDate: 'FRI 4 DEC', key: 'fri', sins: 5, tag: null },
    { day: 2, shortDate: 'SAT 5 DEC', key: 'sat', sins: 5, tag: null },
    { day: 3, shortDate: 'SUN 6 DEC', key: 'sun', sins: 5, tag: 'Sunday Audit' },
    { day: 4, shortDate: 'MON 7 DEC', key: 'mon', sins: 3, tag: null },
    { day: 5, shortDate: 'TUE 8 DEC', key: 'tue', sins: 3, tag: null },
    { day: 6, shortDate: 'WED 9 DEC', key: 'wed', sins: 4, tag: null },
  ] as const;

  for (const row of expectedDays) {
    assert.equal(shortDateOf(row.day), row.shortDate);
    const spec = weekdayOf(row.day);
    assert.equal(spec.key, row.key);
    assert.equal(spec.sinCount, row.sins);
    assert.equal(spec.editionTag, row.tag);
  }
});

test('T13 mulberry32 and seed helpers are strictly deterministic', () => {
  const rngA = mulberry32(123456);
  const rngB = mulberry32(123456);
  const rngOther = mulberry32(654321);

  const seqA = Array.from({ length: 24 }, () => rngA());
  const seqB = Array.from({ length: 24 }, () => rngB());
  const seqOther = Array.from({ length: 24 }, () => rngOther());

  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqOther);
  for (const val of seqA) {
    assert.ok(val >= 0 && val < 1, `Expected float in [0, 1), got ${val}`);
  }

  assert.equal(hashSeed('sinspot', 5, 'checkout'), hashSeed('sinspot', 5, 'checkout'));
  assert.notEqual(hashSeed('12', '3'), hashSeed('1', '23'));

  const input = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
  const shuf1 = seededShuffle(input, mulberry32(hashSeed('shuffle', 9)));
  const shuf2 = seededShuffle(input, mulberry32(hashSeed('shuffle', 9)));
  assert.deepEqual(shuf1, shuf2);
  assert.deepEqual(input, ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual([...shuf1].sort(), [...input].sort());

  const numRng = mulberry32(99);
  for (let i = 0; i < 30; i += 1) {
    const n = nextInt(numRng, 2, 7);
    assert.ok(Number.isInteger(n) && n >= 2 && n < 7);
  }

  assert.equal(pickOne(['only'], mulberry32(1)), 'only');
  assert.throws(() => pickOne([], mulberry32(1)), RangeError);
  assert.throws(() => nextInt(mulberry32(1), 5, 5), RangeError);
  assert.equal(sampleDistinct(input, 3, mulberry32(7)).length, 3);
  assert.deepEqual(sampleDistinct(input, 0, mulberry32(7)), []);
});

test('T13 shared API types compose cleanly without runtime imports', () => {
  const req: TapRequest = { day: 5, targetId: 'cta-primary', elapsedMs: 1200 };
  const err: ApiErrorResponse = {
    type: 'error',
    code: 'NOT_IMPLEMENTED',
    message: 'stub',
  };
  assert.equal(req.day, 5);
  assert.equal(err.code, 'NOT_IMPLEMENTED');

  // Type-only sanity assignment checks ensure InitResponse & TapResponse shapes remain well-formed.
  const checkTypeRefs = (init: InitResponse | null, tap: TapResponse | null): string =>
    `${init?.type ?? 'none'}:${tap?.type ?? 'none'}`;
  assert.equal(checkTypeRefs(null, null), 'none:none');
});
