import { isTerminalStatus } from './session';
import {
  loadUserRecord,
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

export interface PersistRoundCompletionOptions {
  readonly persistActorId: string | null;
  readonly userId: string | null;
  readonly day: number;
  readonly session: StoredSession;
  readonly isPractice: boolean;
}

export interface PersistRoundCompletionResult {
  readonly saved: boolean;
  readonly userRecord: StoredUserRecord | null;
}

/**
 * Persist completed session and (when authenticated) update the user's 180-day streak record.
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
