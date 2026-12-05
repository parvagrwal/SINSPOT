import type { RoundSnapshot, RoundStatus, TapOutcomeKind } from '../../shared/api';

/**
 * Pure Redis/KV abstraction consumed by `src/server/core/*`.
 * Zero Devvit imports belong in `core/`.
 */
export interface KvSetOptions {
  readonly ttlSeconds?: number | undefined;
  readonly nx?: boolean | undefined;
}

export interface KvZRangeOptions {
  readonly reverse?: boolean | undefined;
  readonly by?: 'rank' | 'score' | undefined;
}

export interface KvZMember {
  readonly member: string;
  readonly score: number;
}

export interface Kv {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options?: KvSetOptions): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  expire(key: string, ttlSeconds: number): Promise<void>;
  incrBy(key: string, delta: number): Promise<number>;
  hGet(key: string, field: string): Promise<string | null>;
  hSet(key: string, fieldValues: Readonly<Record<string, string>>): Promise<number>;
  hSetNX(key: string, field: string, value: string): Promise<boolean>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, delta: number): Promise<number>;
  zAdd(key: string, member: string, score: number): Promise<number>;
  zRange(
    key: string,
    start: number,
    stop: number,
    options?: KvZRangeOptions,
  ): Promise<readonly KvZMember[]>;
}

export const SESSION_TTL_SECONDS = 90 * 86_400;
export const USER_TTL_SECONDS = 180 * 86_400;
export const DAY_STATS_TTL_SECONDS = 60 * 86_400;
export const POST_LOCK_TTL_SECONDS = 300;

export const REDIS_KEYS = {
  ping: 'sinspot:ping',
  postMap: 'np:post',
  postMeta: (postId: string): string => `np:postmeta:${postId}`,
  user: (userId: string): string => `np:u:${userId}`,
  session: (userId: string, day: number, practice = false): string =>
    practice ? `np:s:${userId}:p:${day}` : `np:s:${userId}:${day}`,
  dayStats: (day: number): string => `np:d:${day}`,
  dayMiss: (day: number): string => `np:d:${day}:miss`,
  dayVote: (day: number): string => `np:d:${day}:vote`,
  dayUserVote: (day: number): string => `np:d:${day}:uvote`,
  dayLeaders: (day: string | number): string => `np:d:${day}:lb`,
} as const;

export interface StoredSession extends RoundSnapshot {
  readonly day: number;
  readonly status: RoundStatus;
  readonly foundSinIds: readonly string[];
  readonly foundTargetIds: readonly string[];
  readonly strikes: number;
  readonly maxStrikes: number;
  readonly elapsedMs: number;
  readonly hintUsed: boolean;
  readonly hintedTargetId: string | null;
  readonly startedAtMs: number | null;
  readonly finishedAtMs: number | null;
  readonly tapHistory: readonly TapOutcomeKind[];
}

export interface StoredUserRecord {
  readonly streak: number;
  readonly bestStreak: number;
  readonly lastDay: number | null;
  readonly plays: number;
  readonly sweeps: number;
  readonly subscribed: boolean;
}

export interface StoredDayStats {
  readonly plays: number;
  readonly sumFound: number;
  readonly sumElapsedMs: number;
  readonly sweeps: number;
  readonly missBySin: Readonly<Record<string, number>>;
  readonly votesBySin: Readonly<Record<string, number>>;
}

export interface StoredPostMeta {
  readonly day: number;
  readonly postId: string;
  readonly permalink: string;
  readonly createdAtMs: number;
}

function parseIntSafe(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

export function isValidStoredSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.day === 'number' &&
    typeof v.status === 'string' &&
    Array.isArray(v.foundSinIds) &&
    Array.isArray(v.foundTargetIds) &&
    typeof v.strikes === 'number' &&
    typeof v.maxStrikes === 'number' &&
    typeof v.elapsedMs === 'number' &&
    typeof v.hintUsed === 'boolean' &&
    Array.isArray(v.tapHistory)
  );
}

export async function loadSession(
  kv: Kv,
  actorId: string,
  day: number,
  practice = false,
): Promise<StoredSession | null> {
  const raw = await kv.get(REDIS_KEYS.session(actorId, day, practice));
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isValidStoredSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveSession(
  kv: Kv,
  actorId: string,
  session: StoredSession,
  practice = false,
): Promise<void> {
  await kv.set(REDIS_KEYS.session(actorId, session.day, practice), JSON.stringify(session), {
    ttlSeconds: SESSION_TTL_SECONDS,
  });
}

export async function loadUserRecord(kv: Kv, userId: string): Promise<StoredUserRecord> {
  const fields = await kv.hGetAll(REDIS_KEYS.user(userId));
  const lastRaw = fields.lastDay;
  const lastNum = lastRaw !== undefined ? Number.parseInt(lastRaw, 10) : Number.NaN;
  return {
    streak: Math.max(0, parseIntSafe(fields.streak, 0)),
    bestStreak: Math.max(0, parseIntSafe(fields.bestStreak, 0)),
    lastDay: Number.isFinite(lastNum) ? lastNum : null,
    plays: Math.max(0, parseIntSafe(fields.plays, 0)),
    sweeps: Math.max(0, parseIntSafe(fields.sweeps, 0)),
    subscribed: fields.subscribed === '1' || fields.subscribed === 'true',
  };
}

export async function loadDayStats(kv: Kv, day: number): Promise<StoredDayStats> {
  const [main, missHash, voteHash] = await Promise.all([
    kv.hGetAll(REDIS_KEYS.dayStats(day)),
    kv.hGetAll(REDIS_KEYS.dayMiss(day)),
    kv.hGetAll(REDIS_KEYS.dayVote(day)),
  ]);

  const missBySin: Record<string, number> = {};
  for (const [k, v] of Object.entries(missHash)) {
    const num = parseIntSafe(v, 0);
    if (num > 0) missBySin[k] = num;
  }

  const votesBySin: Record<string, number> = {};
  for (const [k, v] of Object.entries(voteHash)) {
    const num = parseIntSafe(v, 0);
    if (num > 0) votesBySin[k] = num;
  }

  return {
    plays: Math.max(0, parseIntSafe(main.plays, 0)),
    sumFound: Math.max(0, parseIntSafe(main.sumFound, 0)),
    sumElapsedMs: Math.max(0, parseIntSafe(main.sumElapsedMs, 0)),
    sweeps: Math.max(0, parseIntSafe(main.sweeps, 0)),
    missBySin,
    votesBySin,
  };
}

/**
 * Record day -> postId mapping and canonical post metadata (`permalink`, `day`) in Redis.
 */
export async function savePostMeta(kv: Kv, meta: StoredPostMeta): Promise<void> {
  await Promise.all([
    kv.hSet(REDIS_KEYS.postMap, { [String(meta.day)]: meta.postId }),
    kv.hSet(REDIS_KEYS.postMeta(meta.postId), {
      day: String(meta.day),
      postId: meta.postId,
      permalink: meta.permalink,
      createdAtMs: String(meta.createdAtMs),
    }),
  ]);
}

/**
 * Look up cached post metadata (`day`, `permalink`) by Reddit post ID.
 */
export async function loadPostMetaById(
  kv: Kv,
  postId: string,
): Promise<StoredPostMeta | null> {
  const fields = await kv.hGetAll(REDIS_KEYS.postMeta(postId));
  if (!fields.day || !fields.postId) return null;
  const parsedDay = Number.parseInt(fields.day, 10);
  if (!Number.isInteger(parsedDay) || parsedDay < 0) return null;
  return {
    day: parsedDay,
    postId: fields.postId,
    permalink: fields.permalink ?? '',
    createdAtMs: Math.max(0, parseIntSafe(fields.createdAtMs, 0)),
  };
}

/**
 * Look up the published Reddit post ID mapped to a daily issue index.
 */
export async function loadPostIdForDay(kv: Kv, day: number): Promise<string | null> {
  const id = await kv.hGet(REDIS_KEYS.postMap, String(day));
  return id && id.trim().length > 0 ? id.trim() : null;
}
