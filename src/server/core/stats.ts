import type { CommunitySummary } from '../../shared/api';
import { COMMUNITY_MIN_PLAYS } from '../../shared/config';
import type { GeneratedPuzzle } from './generator';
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
 * Build anonymous daily `CommunitySummary` with benchmark stats hidden below `COMMUNITY_MIN_PLAYS` (3).
 */
export async function computeCommunitySummary(
  kv: Kv,
  puzzle: GeneratedPuzzle,
  actorUserId: string | null,
): Promise<CommunitySummary> {
  const stats = await loadDayStats(kv, puzzle.day);
  const userVoteId = actorUserId
    ? await kv.hGet(REDIS_KEYS.dayUserVote(puzzle.day), actorUserId)
    : null;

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
      leaders: [],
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
    leaders: [],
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
 * Persist completed session, anonymous daily aggregates, and authenticated 180-day streak record.
 * Degrades cleanly to `saved: false` if Redis throws or storage quota is exceeded.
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
    await recordDayCommunityStats(kv, {
      day: options.day,
      puzzle: options.puzzle,
      session: options.session,
      isPractice: options.isPractice,
      persistActorId: options.persistActorId,
    });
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
