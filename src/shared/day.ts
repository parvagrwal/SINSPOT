import {
  ANCHOR_UTC,
  MONTH_SHORT_LABELS,
  MS_PER_DAY,
  WEEKDAY_CURVE,
  type UtcWeekdayNumber,
  type WeekdaySpec,
} from './config';

/**
 * Normalize an arbitrary numeric day index to a non-negative integer >= 0.
 */
export function clampDayIndex(day: number): number {
  if (!Number.isFinite(day)) return 0;
  return Math.max(0, Math.floor(day));
}

/**
 * Convert a UTC epoch millisecond timestamp into the 0-based daily issue index.
 * Pre-anchor timestamps clamp to day 0 (Issue #1).
 */
export function dayIndex(now: number = Date.now()): number {
  if (!Number.isFinite(now)) return 0;
  return Math.max(0, Math.floor((now - ANCHOR_UTC) / MS_PER_DAY));
}

/**
 * Return the exact 00:00:00.000Z epoch timestamp for a given non-negative day index.
 */
export function utcStartOfDay(day: number): number {
  return ANCHOR_UTC + clampDayIndex(day) * MS_PER_DAY;
}

/**
 * 1-based issue number for display and Redis post keying (day 0 -> Issue 1).
 */
export function issueNumberOf(day: number): number {
  return clampDayIndex(day) + 1;
}

/**
 * Compact issue badge text (e.g. "Issue #1", "Issue #6").
 */
export function issueOf(day: number): string {
  return `Issue #${issueNumberOf(day)}`;
}

/**
 * Padded editorial issue code (e.g. "NO. 001", "NO. 006").
 */
export function issueCodeOf(day: number): string {
  return `NO. ${String(issueNumberOf(day)).padStart(3, '0')}`;
}

/**
 * Look up the weekday difficulty curve spec for the given issue day index.
 */
export function weekdayOf(day: number): WeekdaySpec {
  const utcDay = new Date(utcStartOfDay(day)).getUTCDay() as UtcWeekdayNumber;
  return WEEKDAY_CURVE[utcDay];
}

/**
 * Short UTC calendar label matching editorial stamps (e.g. "THU 3 DEC", "TUE 8 DEC").
 */
export function shortDateOf(day: number): string {
  const date = new Date(utcStartOfDay(day));
  const spec = WEEKDAY_CURVE[date.getUTCDay() as UtcWeekdayNumber];
  const month = MONTH_SHORT_LABELS[date.getUTCMonth()] ?? 'DEC';
  return `${spec.shortLabel} ${date.getUTCDate()} ${month}`;
}

/**
 * Combined editorial date masthead label (e.g. "NO. 001 · THU 3 DEC", "NO. 006 · TUE 8 DEC").
 */
export function dateLabel(day: number): string {
  return `${issueCodeOf(day)} · ${shortDateOf(day)}`;
}

/**
 * Milliseconds remaining until the next UTC issue reset after `now`.
 */
export function msUntilNextReset(now: number = Date.now()): number {
  const currentDay = dayIndex(now);
  return Math.max(0, utcStartOfDay(currentDay + 1) - now);
}

/**
 * Format a remaining millisecond duration as zero-padded `HH:MM:SS` for countdown UI.
 */
export function formatCountdownUtc(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
