import type { CommunitySummary, LeaderEntry } from '../../shared/api';
import {
  COMMUNITY_MIN_PLAYS,
  LEADERBOARD_LIMIT,
  LEADERS_MIN_ENTRIES,
} from '../../shared/config';
import type { GeneratedPuzzle } from './generator';
import type { RedditApi } from './reddit';
import { isTerminalStatus } from './session';
import {
  DAY_STATS_TTL_SECONDS,
  loadDayStats,
  loadUserRecord,
  REDIS_KEYS,
  saveSession,
  saveUserRecord,
  type Kv,
  type StoredSession,
  type StoredUserRecord,
} from './store';

export interface StreakTransitionResult {
  readonly record: StoredUserRecord;
  readonly updated: boolean;
}

/**
 * Compute updated streak, best streak, last qualifying day, play count, and sweep count.
 * Requires a non-practice finished round with at least 1 sin found; replays on the same
 * or earlier issue day never double-count.
 */
export function applyCompletedRoundToUser(
  record: StoredUserRecord,
  params: {
    readonly day: number;
    readonly session: StoredSession;
    readonly isPractice: boolean;
  },
): StreakTransitionResult {
  if (params.isPractice) {
    return { record, updated: false };
  }
  if (!isTerminalStatus(params.session.status)) {
    return { record, updated: false };
  }
  if (params.session.foundSinIds.length < 1) {
    return { record, updated: false };
  }
  if (record.lastDay !== null && params.day <= record.lastDay) {
    return { record, updated: false };
  }

  const nextStreak = record.lastDay === params.day - 1 ? record.streak + 1 : 1;
  const nextBest = Math.max(record.bestStreak, nextStreak);
  const nextSweeps = record.sweeps + (params.session.status === 'clean-sweep' ? 1 : 0);

  return {
    updated: true,
    record: {
      streak: nextStreak,
      bestStreak: nextBest,
      lastDay: params.day,
      plays: record.plays + 1,
      sweeps: nextSweeps,
      subscribed: record.subscribed,
    },
  };
}

/**
 * Record an authenticated clean sweep in the daily fastest-sweep zset.
 * Stores strictly userId (`t2_...`) and elapsedMs — never usernames.
 */
export async function recordDaySweepLeader(
  kv: Kv,
  options: {
    readonly day: number;
    readonly userId: string | null;
    readonly session: StoredSession;
    readonly isPractice: boolean;
  },
): Promise<boolean> {
  if (
    options.isPractice ||
    !options.userId ||
    options.session.status !== 'clean-sweep'
  ) {
    return false;
  }

  try {
    const lbKey = REDIS_KEYS.dayLeaders(options.day);
    const elapsedMs = Math.max(0, Math.round(options.session.elapsedMs));
    await kv.zAdd(lbKey, options.userId, elapsedMs);
    await kv.expire(lbKey, DAY_STATS_TTL_SECONDS);
    return true;
  } catch (error) {
    console.error('[stats] Failed to record clean-sweep leaderboard entry:', error);
    return false;
  }
}

/**
 * Resolve top-3 fastest clean sweeps for `day` with usernames resolved live from Reddit.
 * Hidden (`[]`) whenever fewer than `LEADERS_MIN_ENTRIES` (3) resolved clean sweeps exist.
 */
export async function resolveTopCleanSweepLeaders(
  kv: Kv,
  puzzle: GeneratedPuzzle,
  options?: {
    readonly redditApi?: RedditApi | undefined;
    readonly currentUserId?: string | null | undefined;
    readonly currentUsername?: string | null | undefined;
  },
): Promise<LeaderEntry[]> {
  let members;
  try {
    members = await kv.zRange(
      REDIS_KEYS.dayLeaders(puzzle.day),
      0,
      LEADERBOARD_LIMIT - 1,
      { by: 'rank' },
    );
  } catch {
    return [];
  }

  if (members.length < LEADERS_MIN_ENTRIES) {
    return [];
  }

  const resolved: Array<{
    readonly memberId: string;
    readonly username: string;
    readonly elapsedMs: number;
  }> = [];

  for (const m of members) {
    let username: string | null = null;
    if (options?.currentUserId && m.member === options.currentUserId && options.currentUsername) {
      username = options.currentUsername;
    } else if (options?.redditApi) {
      try {
        const profile = await options.redditApi.getUserById(m.member);
        username = profile?.username ?? null;
      } catch {
        username = null;
      }
    }
    if (!username) continue;
    resolved.push({
      memberId: m.member,
      username,
      elapsedMs: Math.max(0, Math.round(m.score)),
    });
    if (resolved.length >= LEADERS_MIN_ENTRIES) {
      break;
    }
  }

  if (resolved.length < LEADERS_MIN_ENTRIES) {
    return [];
  }

  return resolved.slice(0, LEADERS_MIN_ENTRIES).map((entry, idx) => ({
    rank: idx + 1,
    username: entry.username,
    score: entry.elapsedMs,
    foundCount: puzzle.sinCount,
    totalSins: puzzle.sinCount,
    strikes: 0,
    elapsedMs: entry.elapsedMs,
    isCurrentUser: Boolean(options?.currentUserId && entry.memberId === options.currentUserId),
  }));
}

export interface CastVoteResult {
  readonly userVoteId: string;
  readonly recordedNewVote: boolean;
  readonly votesBySin: Readonly<Record<string, number>>;
  readonly totalVotes: number;
}

/**
 * Cast at most 1 vote per day per voter using `hSetNX`, then return updated vote tallies.
 */
export async function castWorstSinVote(
  kv: Kv,
  options: {
    readonly day: number;
    readonly sinId: string;
    readonly voterKey: string;
  },
): Promise<CastVoteResult> {
  const userVoteKey = REDIS_KEYS.dayUserVote(options.day);
  const voteKey = REDIS_KEYS.dayVote(options.day);

  const firstVote = await kv.hSetNX(userVoteKey, options.voterKey, options.sinId);
  await kv.expire(userVoteKey, DAY_STATS_TTL_SECONDS);

  let effectiveVoteId = options.sinId;
  if (firstVote) {
    await kv.hIncrBy(voteKey, options.sinId, 1);
    await kv.expire(voteKey, DAY_STATS_TTL_SECONDS);
  } else {
    effectiveVoteId = (await kv.hGet(userVoteKey, options.voterKey)) ?? options.sinId;
  }

  const rawVotes = await kv.hGetAll(voteKey);
  const votesBySin: Record<string, number> = {};
  let totalVotes = 0;
  for (const [k, v] of Object.entries(rawVotes)) {
    const parsed = Number.parseInt(v, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      votesBySin[k] = parsed;
      totalVotes += parsed;
    }
  }

  return {
    userVoteId: effectiveVoteId,
    recordedNewVote: firstVote,
    votesBySin,
    totalVotes,
  };
}

/**
 * Record anonymous per-day community counters (`plays`, `sumFound`, `sumElapsedMs`, `sweeps`,
 * and per-sin miss tallies) when a non-practice round finishes cleanly.
 */
export async function recordDayCommunityStats(
  kv: Kv,
  options: {
    readonly day: number;
    readonly puzzle: GeneratedPuzzle;
    readonly session: StoredSession;
    readonly isPractice: boolean;
    readonly persistActorId?: string | null | undefined;
  },
): Promise<boolean> {
  if (options.isPractice || !isTerminalStatus(options.session.status)) {
    return false;
  }

  try {
    if (options.persistActorId) {
      const countedKey = REDIS_KEYS.dayCounted(options.day);
      const firstCount = await kv.hSetNX(countedKey, options.persistActorId, '1');
      await kv.expire(countedKey, DAY_STATS_TTL_SECONDS);
      if (!firstCount) {
        return false;
      }
    }

    const statsKey = REDIS_KEYS.dayStats(options.day);
    const missKey = REDIS_KEYS.dayMiss(options.day);
    const foundSet = new Set(options.session.foundSinIds);
    const foundCount = options.session.foundSinIds.length;
    const elapsedMs = Math.max(0, Math.round(options.session.elapsedMs));
    const sweepDelta = options.session.status === 'clean-sweep' ? 1 : 0;

    await Promise.all([
      kv.hIncrBy(statsKey, 'plays', 1),
      kv.hIncrBy(statsKey, 'sumFound', foundCount),
      kv.hIncrBy(statsKey, 'sumElapsedMs', elapsedMs),
      ...(sweepDelta > 0 ? [kv.hIncrBy(statsKey, 'sweeps', sweepDelta)] : []),
      ...options.puzzle.sins
        .filter((sin) => !foundSet.has(sin.id))
        .map((sin) => kv.hIncrBy(missKey, sin.id, 1)),
    ]);

    await Promise.all([
      kv.expire(statsKey, DAY_STATS_TTL_SECONDS),
      kv.expire(missKey, DAY_STATS_TTL_SECONDS),
    ]);
    return true;
  } catch (error) {
    console.error('[stats] Failed to record daily community aggregates:', error);
    return false;
  }
}

/**
 * Build anonymous daily `CommunitySummary` with benchmark stats hidden below `COMMUNITY_MIN_PLAYS` (3)
 * and clean-sweep leaders hidden below `LEADERS_MIN_ENTRIES` (3).
 */
export async function computeCommunitySummary(
  kv: Kv,
  puzzle: GeneratedPuzzle,
  voterKey: string | null,
  leaderOptions?: {
    readonly redditApi?: RedditApi | undefined;
    readonly currentUserId?: string | null | undefined;
    readonly currentUsername?: string | null | undefined;
  },
): Promise<CommunitySummary> {
  let stats = {
    plays: 0,
    sumFound: 0,
    sumElapsedMs: 0,
    sweeps: 0,
    missBySin: {} as Record<string, number>,
    votesBySin: {} as Record<string, number>,
  };
  let userVoteId: string | null = null;
  let leaders: LeaderEntry[] = [];

  try {
    const [loadedStats, loadedVote, loadedLeaders] = await Promise.all([
      loadDayStats(kv, puzzle.day),
      voterKey ? kv.hGet(REDIS_KEYS.dayUserVote(puzzle.day), voterKey) : Promise.resolve(null),
      resolveTopCleanSweepLeaders(kv, puzzle, leaderOptions),
    ]);
    stats = loadedStats;
    userVoteId = loadedVote;
    leaders = loadedLeaders;
  } catch (error) {
    console.error('[stats] Failed to compute community summary:', error);
  }

  let totalVotes = 0;
  for (const v of Object.values(stats.votesBySin)) {
    totalVotes += v;
  }

  if (stats.plays < COMMUNITY_MIN_PLAYS) {
    return {
      plays: stats.plays,
      minPlaysForBenchmark: COMMUNITY_MIN_PLAYS,
      avgFound: 0,
      winRate: 0,
      avgElapsedMs: 0,
      mostMissedSinId: null,
      mostMissedTitle: null,
      mostMissedPct: null,
      votesBySin: stats.votesBySin,
      totalVotes,
      userVoteId,
      leaders,
    };
  }

  let mostMissedSinId: string | null = null;
  let mostMissedTitle: string | null = null;
  let mostMissedPct: number | null = null;
  let highestMiss = 0;

  for (const sin of puzzle.sins) {
    const misses = stats.missBySin[sin.id] ?? 0;
    if (misses > highestMiss) {
      highestMiss = misses;
      mostMissedSinId = sin.id;
      mostMissedTitle = sin.title;
    }
  }
  if (highestMiss > 0) {
    mostMissedPct = Math.round((highestMiss / stats.plays) * 100);
  }

  return {
    plays: stats.plays,
    minPlaysForBenchmark: COMMUNITY_MIN_PLAYS,
    avgFound: Number((stats.sumFound / stats.plays).toFixed(2)),
    winRate: Math.round((stats.sweeps / stats.plays) * 100),
    avgElapsedMs: Math.round(stats.sumElapsedMs / stats.plays),
    mostMissedSinId,
    mostMissedTitle,
    mostMissedPct,
    votesBySin: stats.votesBySin,
    totalVotes,
    userVoteId,
    leaders,
  };
}

export interface PersistRoundCompletionOptions {
  readonly persistActorId: string | null;
  readonly userId: string | null;
  readonly day: number;
  readonly puzzle?: GeneratedPuzzle | undefined;
  readonly session: StoredSession;
  readonly isPractice: boolean;
}

export interface PersistRoundCompletionResult {
  readonly saved: boolean;
  readonly userRecord: StoredUserRecord | null;
}

/**
 * Persist completed session, anonymous daily aggregates, clean-sweep leader zset, and
 * authenticated 180-day streak record. Degrades cleanly to `saved: false` on Redis write failure.
 */
export async function persistRoundCompletion(
  kv: Kv,
  options: PersistRoundCompletionOptions,
): Promise<PersistRoundCompletionResult> {
  let saved = true;

  if (options.persistActorId) {
    try {
      await saveSession(kv, options.persistActorId, options.session, options.isPractice);
    } catch (error) {
      console.error('[stats] Failed to save completed session:', error);
      saved = false;
    }
  } else {
    saved = false;
  }

  if (options.puzzle && !options.isPractice) {
    await Promise.all([
      recordDayCommunityStats(kv, {
        day: options.day,
        puzzle: options.puzzle,
        session: options.session,
        isPractice: options.isPractice,
        persistActorId: options.persistActorId,
      }),
      recordDaySweepLeader(kv, {
        day: options.day,
        userId: options.userId,
        session: options.session,
        isPractice: options.isPractice,
      }),
    ]);
  }

  if (!options.userId) {
    return { saved, userRecord: null };
  }

  let currentRecord: StoredUserRecord;
  try {
    currentRecord = await loadUserRecord(kv, options.userId);
  } catch (error) {
    console.error('[stats] Failed to load user record for streak update:', error);
    return { saved: false, userRecord: null };
  }

  const transition = applyCompletedRoundToUser(currentRecord, {
    day: options.day,
    session: options.session,
    isPractice: options.isPractice,
  });

  if (!transition.updated) {
    return { saved, userRecord: currentRecord };
  }

  try {
    await saveUserRecord(kv, options.userId, transition.record);
    return { saved, userRecord: transition.record };
  } catch (error) {
    console.error('[stats] Failed to save streak record:', error);
    return { saved: false, userRecord: currentRecord };
  }
}
