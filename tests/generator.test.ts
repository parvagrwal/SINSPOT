import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCHETYPES } from '../src/server/content/archetypes/index';
import {
  archetypeForDay,
  puzzleForDay,
  validateGeneratedPuzzle,
} from '../src/server/core/generator';
import { ARCHETYPE_ROTATION_DAYS } from '../src/shared/config';

test('T14 generator: puzzleForDay is strictly deterministic and never mutates templates', () => {
  const baselineSnapshots = ARCHETYPES.map((a) => JSON.stringify(a));

  const a1 = puzzleForDay(5);
  const a2 = puzzleForDay(5);
  assert.deepEqual(a1, a2);
  assert.equal(a1.dateLabel, 'NO. 006 · TUE 8 DEC');
  assert.deepEqual(puzzleForDay(-10), puzzleForDay(0));

  for (let i = 0; i < ARCHETYPES.length; i += 1) {
    assert.equal(
      JSON.stringify(ARCHETYPES[i]),
      baselineSnapshots[i],
      `Archetype ${ARCHETYPES[i]!.archetypeId} was mutated by puzzleForDay`,
    );
  }
});

test('T14 generator: enumerates 365 days with 0 validation errors and 0 repeats in any 14-day block', () => {
  const byId = new Map(ARCHETYPES.map((a) => [a.archetypeId, a]));

  // Verify 365 days pass validation cleanly
  let prevArchetypeId: string | null = null;
  const SundayAuditDays: number[] = [];

  for (let day = 0; day < 365; day += 1) {
    const puzzle = puzzleForDay(day);
    const source = byId.get(puzzle.archetypeId);
    assert.ok(source, `Missing source archetype for ${puzzle.archetypeId}`);

    const errors = validateGeneratedPuzzle(puzzle, source);
    assert.deepEqual(
      errors,
      [],
      `Validation errors on day ${day} (${puzzle.archetypeId}): ${errors.join('; ')}`,
    );

    assert.notEqual(
      puzzle.archetypeId,
      prevArchetypeId,
      `Consecutive day repeat on day ${day}: ${puzzle.archetypeId}`,
    );
    prevArchetypeId = puzzle.archetypeId;

    if (puzzle.weekday === 'sun') {
      assert.equal(puzzle.editionTag, 'Sunday Audit');
      SundayAuditDays.push(day);
    } else {
      assert.equal(puzzle.editionTag, null);
    }
  }

  assert.ok(SundayAuditDays.length >= 52);

  // Verify 0 repeats inside every 14-day block across the full year
  const fullBlocks = Math.floor(365 / ARCHETYPE_ROTATION_DAYS);
  for (let block = 0; block < fullBlocks; block += 1) {
    const blockIds = new Set<string>();
    const startDay = block * ARCHETYPE_ROTATION_DAYS;
    for (let offset = 0; offset < ARCHETYPE_ROTATION_DAYS; offset += 1) {
      const arch = archetypeForDay(startDay + offset);
      assert.ok(
        !blockIds.has(arch.archetypeId),
        `Repeat of ${arch.archetypeId} inside 14-day block ${block} (day ${startDay + offset})`,
      );
      blockIds.add(arch.archetypeId);
    }
    assert.equal(blockIds.size, ARCHETYPES.length);
  }
});

test('T14 generator: all 14 archetypes succeed across all 7 weekdays and both palettes', () => {
  // Day 0..6 spans Thu, Fri, Sat, Sun, Mon, Tue, Wed
  for (const archetype of ARCHETYPES) {
    for (let weekdayDay = 0; weekdayDay < 7; weekdayDay += 1) {
      for (const paletteSlot of [0, 1] as const) {
        const puzzle = puzzleForDay(weekdayDay, {
          archetypeOverride: archetype,
          paletteSlot,
        });
        const errors = validateGeneratedPuzzle(puzzle, archetype);
        assert.deepEqual(
          errors,
          [],
          `Matrix failure on ${archetype.archetypeId} day=${weekdayDay} palette=${paletteSlot}: ${errors.join('; ')}`,
        );
      }
    }
  }
});
