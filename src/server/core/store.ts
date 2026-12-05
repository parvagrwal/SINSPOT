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
  session: (userId: string, day: number): string => `np:s:${userId}:${day}`,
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
  userId: string,
  day: number,
): Promise<StoredSession | null> {
  const raw = await kv.get(REDIS_KEYS.session(userId, day));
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
  userId: string,
  session: StoredSession,
): Promise<void> {
  await kv.set(REDIS_KEYS.session(userId, session.day), JSON.stringify(session), {
    ttlSeconds: SESSION_TTL_SECONDS,
  });
}
