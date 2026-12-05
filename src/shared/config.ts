/**
 * Shared immutable game constants and weekday difficulty curve for SINSPOT.
 * Pure TypeScript only — zero Devvit, Node, or DOM dependencies.
 */

export const ANCHOR_UTC_ISO = '2026-12-03T00:00:00Z' as const;
export const ANCHOR_UTC = Date.parse(ANCHOR_UTC_ISO);
export const MS_PER_DAY = 86_400_000;

export const MAX_STRIKES = 3;
export const ARCHIVE_LIMIT = 14;
export const COMMUNITY_MIN_PLAYS = 3;
export const LEADERS_MIN_ENTRIES = 3;
export const ARCHETYPE_ROTATION_DAYS = 14;
export const LEADERBOARD_LIMIT = 10;

export const HINT_IDLE_MS = 45_000;
export const TAP_DEBOUNCE_MS = 250;
export const MAX_SESSION_ELAPSED_MS = 3_600_000;

export type SinLevel = 'L1' | 'L2' | 'L3';
export type UtcWeekdayNumber = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type WeekdayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';
export type WeekdayTierMix = readonly [l1: number, l2: number, l3: number];

export interface WeekdaySpec {
  readonly utcDay: UtcWeekdayNumber;
  readonly key: WeekdayKey;
  readonly shortLabel: string;
  readonly name: string;
  readonly sinCount: number;
  readonly tiers: {
    readonly L1: number;
    readonly L2: number;
    readonly L3: number;
  };
  readonly tierMix: WeekdayTierMix;
  readonly editionTag: string | null;
}

/**
 * Escalating weekday difficulty curve (indexed by UTC Date.getUTCDay()).
 * Monday (3×L1) starts accessible; Sunday (1×L1 + 2×L2 + 2×L3) is the flagship Sunday Audit.
 */
export const WEEKDAY_CURVE: Readonly<Record<UtcWeekdayNumber, WeekdaySpec>> = {
  0: {
    utcDay: 0,
    key: 'sun',
    shortLabel: 'SUN',
    name: 'Sunday',
    sinCount: 5,
    tiers: { L1: 1, L2: 2, L3: 2 },
    tierMix: [1, 2, 2],
    editionTag: 'Sunday Audit',
  },
  1: {
    utcDay: 1,
    key: 'mon',
    shortLabel: 'MON',
    name: 'Monday',
    sinCount: 3,
    tiers: { L1: 3, L2: 0, L3: 0 },
    tierMix: [3, 0, 0],
    editionTag: null,
  },
  2: {
    utcDay: 2,
    key: 'tue',
    shortLabel: 'TUE',
    name: 'Tuesday',
    sinCount: 3,
    tiers: { L1: 2, L2: 1, L3: 0 },
    tierMix: [2, 1, 0],
    editionTag: null,
  },
  3: {
    utcDay: 3,
    key: 'wed',
    shortLabel: 'WED',
    name: 'Wednesday',
    sinCount: 4,
    tiers: { L1: 2, L2: 2, L3: 0 },
    tierMix: [2, 2, 0],
    editionTag: null,
  },
  4: {
    utcDay: 4,
    key: 'thu',
    shortLabel: 'THU',
    name: 'Thursday',
    sinCount: 4,
    tiers: { L1: 1, L2: 2, L3: 1 },
    tierMix: [1, 2, 1],
    editionTag: null,
  },
  5: {
    utcDay: 5,
    key: 'fri',
    shortLabel: 'FRI',
    name: 'Friday',
    sinCount: 5,
    tiers: { L1: 2, L2: 2, L3: 1 },
    tierMix: [2, 2, 1],
    editionTag: null,
  },
  6: {
    utcDay: 6,
    key: 'sat',
    shortLabel: 'SAT',
    name: 'Saturday',
    sinCount: 5,
    tiers: { L1: 1, L2: 3, L3: 1 },
    tierMix: [1, 3, 1],
    editionTag: null,
  },
};

export const MONTH_SHORT_LABELS: readonly string[] = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];
