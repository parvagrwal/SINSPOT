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
  hDel(key: string, ...fields: string[]): Promise<number>;
  watchClaimHashField?(key: string, field: string, value: string): Promise<boolean>;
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
  installSalt: 'np:cfg:salt',
  postMap: 'np:post',
  postMeta: (postId: string): string => `np:postmeta:${postId}`,
  user: (userId: string): string => `np:u:${userId}`,
  session: (userId: string, day: number, practice = false): string =>
    practice ? `np:s:${userId}:p:${day}` : `np:s:${userId}:${day}`,
  dayStats: (day: number): string => `np:d:${day}`,
  dayMiss: (day: number): string => `np:d:${day}:miss`,
  dayCounted: (day: number): string => `np:d:${day}:counted`,
  dayVote: (day: number): string => `np:d:${day}:vote`,
  dayUserVote: (day: number): string => `np:d:${day}:uvote`,
  dayFocusVote: (day: number): string => `np:d:${day}:fvote`,
  dayUserFocusVote: (day: number): string => `np:d:${day}:ufvote`,
  dayPeerPool: (day: number): string => `np:d:${day}:peerpool`,
  dayPeerDonors: (day: number): string => `np:d:${day}:peerdonors`,
  dayPeerUsed: (day: number): string => `np:d:${day}:peerused`,
  dayLeaders: (day: string | number): string => `np:d:${day}:lb`,
  blitzRound: (token: string): string => `np:bz:${token}`,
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
  readonly lastActionAtMs?: number | null | undefined;
  readonly serverActiveMs?: number | undefined;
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
  readonly followOpened?: boolean | undefined;
  readonly streakShields?: number | undefined;
  readonly shieldSavedDay?: number | null | undefined;
  readonly unlockedArchetypes?: readonly string[] | undefined;
  readonly blitzBest?: number | undefined;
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
  readonly commentId?: string | undefined;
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
  const shieldDayRaw = fields.shieldSavedDay;
  const shieldDayNum =
    shieldDayRaw !== undefined ? Number.parseInt(shieldDayRaw, 10) : Number.NaN;
  const stampsRaw = fields.stamps ? fields.stamps.split(',').filter(Boolean) : [];
  const unlockedArchetypes = Array.from(new Set(stampsRaw));

  return {
    streak: Math.max(0, parseIntSafe(fields.streak, 0)),
    bestStreak: Math.max(0, parseIntSafe(fields.bestStreak, 0)),
    lastDay: Number.isFinite(lastNum) ? lastNum : null,
    plays: Math.max(0, parseIntSafe(fields.plays, 0)),
    sweeps: Math.max(0, parseIntSafe(fields.sweeps, 0)),
    subscribed: fields.subscribed === '1' || fields.subscribed === 'true',
    ...(fields.followOpened === '1' ? { followOpened: true } : {}),
    streakShields: Math.max(0, parseIntSafe(fields.streakShields, 0)),
    shieldSavedDay: Number.isFinite(shieldDayNum) ? shieldDayNum : null,
    unlockedArchetypes,
    blitzBest: Math.max(0, parseIntSafe(fields.blitzBest, 0)),
  };
}

export async function saveUserRecord(
  kv: Kv,
  userId: string,
  record: StoredUserRecord,
): Promise<void> {
  const key = REDIS_KEYS.user(userId);
  const stamps = Array.from(new Set(record.unlockedArchetypes ?? []));
  await kv.hSet(key, {
    streak: String(Math.max(0, record.streak)),
    bestStreak: String(Math.max(0, record.bestStreak)),
    plays: String(Math.max(0, record.plays)),
    sweeps: String(Math.max(0, record.sweeps)),
    subscribed: record.subscribed ? '1' : '0',
    followOpened: record.followOpened ? '1' : '0',
    streakShields: String(Math.max(0, record.streakShields ?? 0)),
    blitzBest: String(Math.max(0, record.blitzBest ?? 0)),
    ...(stamps.length > 0 ? { stamps: stamps.join(',') } : {}),
    ...(record.lastDay !== null ? { lastDay: String(record.lastDay) } : {}),
    ...(record.shieldSavedDay !== undefined && record.shieldSavedDay !== null
      ? { shieldSavedDay: String(record.shieldSavedDay) }
      : {}),
  });
  if (record.lastDay === null) {
    await kv.hDel(key, 'lastDay');
  }
  if (record.shieldSavedDay === undefined || record.shieldSavedDay === null) {
    await kv.hDel(key, 'shieldSavedDay');
  }
  await kv.expire(key, USER_TTL_SECONDS);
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

export async function loadInstallSalt(kv: Kv): Promise<string> {
  try {
    const raw = await kv.get(REDIS_KEYS.installSalt);
    return raw ? raw.trim() : '';
  } catch {
    return '';
  }
}

export async function ensureInstallSalt(kv: Kv): Promise<string> {
  const existing = await loadInstallSalt(kv);
  if (existing) return existing;
  const generated =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `sinspot-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  await kv.set(REDIS_KEYS.installSalt, generated, { nx: true });
  return (await loadInstallSalt(kv)) || generated;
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
      ...(meta.commentId ? { commentId: meta.commentId } : {}),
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
    ...(fields.commentId ? { commentId: fields.commentId } : {}),
  };
}

/**
 * Look up the published Reddit post ID mapped to a daily issue index.
 */
export async function loadPostIdForDay(kv: Kv, day: number): Promise<string | null> {
  const id = await kv.hGet(REDIS_KEYS.postMap, String(day));
  if (!id) return null;
  const trimmed = id.trim();
  if (!trimmed || trimmed.startsWith('pending:')) return null;
  return trimmed;
}

const PENDING_LOCK_PREFIX = 'pending:';

function parsePendingTimestamp(value: string): number | null {
  if (!value.startsWith(PENDING_LOCK_PREFIX)) return null;
  const rest = value.slice(PENDING_LOCK_PREFIX.length);
  const colon = rest.indexOf(':');
  const rawTs = colon >= 0 ? rest.slice(0, colon) : rest;
  const parsed = Number.parseInt(rawTs, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export type DailyPostLockResult =
  | { readonly status: 'acquired'; readonly lockValue: string }
  | { readonly status: 'existing'; readonly postId: string }
  | { readonly status: 'busy'; readonly postId: null };

/**
 * Atomically claim the daily-post slot for `day` via `HSETNX`, falling back to
 * transactional `WATCH / MULTI / EXEC` when `hSetNX` is unavailable.
 */
export async function acquireDailyPostLock(
  kv: Kv,
  day: number,
  nowMs: number,
  token: string,
): Promise<DailyPostLockResult> {
  const field = String(day);
  const existing = await kv.hGet(REDIS_KEYS.postMap, field);
  if (existing && !existing.startsWith(PENDING_LOCK_PREFIX)) {
    return { status: 'existing', postId: existing.trim() };
  }
  if (existing && existing.startsWith(PENDING_LOCK_PREFIX)) {
    const lockedAt = parsePendingTimestamp(existing);
    if (lockedAt !== null && nowMs - lockedAt >= POST_LOCK_TTL_SECONDS * 1000) {
      await kv.hDel(REDIS_KEYS.postMap, field);
    } else {
      return { status: 'busy', postId: null };
    }
  }

  const lockValue = `${PENDING_LOCK_PREFIX}${nowMs}:${token}`;
  let acquired: boolean;
  try {
    acquired = await kv.hSetNX(REDIS_KEYS.postMap, field, lockValue);
  } catch {
    if (!kv.watchClaimHashField) {
      throw new Error('Daily post lock backend failed without watch fallback');
    }
    acquired = await kv.watchClaimHashField(REDIS_KEYS.postMap, field, lockValue);
  }

  if (acquired) {
    return { status: 'acquired', lockValue };
  }

  const after = await kv.hGet(REDIS_KEYS.postMap, field);
  if (after && !after.startsWith(PENDING_LOCK_PREFIX)) {
    return { status: 'existing', postId: after.trim() };
  }
  return { status: 'busy', postId: null };
}

/**
 * Release a pending daily-post lock only if this invocation still owns it.
 */
export async function releaseDailyPostLock(
  kv: Kv,
  day: number,
  lockValue: string,
): Promise<void> {
  const field = String(day);
  const current = await kv.hGet(REDIS_KEYS.postMap, field);
  if (current === lockValue) {
    await kv.hDel(REDIS_KEYS.postMap, field);
  }
}

/**
 * Remove a day's post mapping (and cached postMeta) so the next run can repost cleanly.
 */
export async function clearPostForDay(kv: Kv, day: number): Promise<string | null> {
  const field = String(day);
  const existing = await kv.hGet(REDIS_KEYS.postMap, field);
  await kv.hDel(REDIS_KEYS.postMap, field);
  if (existing && !existing.startsWith(PENDING_LOCK_PREFIX)) {
    await kv.del(REDIS_KEYS.postMeta(existing.trim()));
    return existing.trim();
  }
  return null;
}

/**
 * Remove post metadata on post deletion; also clear `postMap[day]` if it pointed to this post.
 */
export async function clearPostByPostId(kv: Kv, postId: string): Promise<number | null> {
  const meta = await loadPostMetaById(kv, postId);
  await kv.del(REDIS_KEYS.postMeta(postId));
  if (meta) {
    const currentId = await kv.hGet(REDIS_KEYS.postMap, String(meta.day));
    if (currentId === postId) {
      await kv.hDel(REDIS_KEYS.postMap, String(meta.day));
    }
    return meta.day;
  }

  // Fallback: if postMeta was missing or expired, scan postMap so deleted posts always clear.
  const mapped = await kv.hGetAll(REDIS_KEYS.postMap);
  for (const [dayField, id] of Object.entries(mapped)) {
    if (id.trim() === postId) {
      await kv.hDel(REDIS_KEYS.postMap, dayField);
      const parsedDay = Number.parseInt(dayField, 10);
      return Number.isInteger(parsedDay) ? parsedDay : null;
    }
  }
  return null;
}
