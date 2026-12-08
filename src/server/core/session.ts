import type { RoundSnapshot, RoundStatus, TapOutcomeKind } from '../../shared/api';
import { MAX_SESSION_ELAPSED_MS, MAX_STRIKES } from '../../shared/config';
import type { GeneratedPuzzle, GeneratedSin } from './generator';
import type { StoredSession } from './store';

/**
 * Return whether a round status is terminal (no more taps, hints, or state mutation allowed).
 */
export function isTerminalStatus(status: RoundStatus): boolean {
  return status === 'clean-sweep' || status === 'struck-out' || status === 'gave-up';
}

/**
 * Clamp elapsed round duration into `[previousElapsed, MAX_SESSION_ELAPSED_MS]`,
 * guarding against negative, NaN, infinite, or backwards client timestamps.
 */
export function clampElapsedMs(rawMs: number, previousElapsedMs = 0): number {
  const prev =
    Number.isFinite(previousElapsedMs) && previousElapsedMs > 0
      ? Math.min(MAX_SESSION_ELAPSED_MS, Math.floor(previousElapsedMs))
      : 0;
  if (!Number.isFinite(rawMs) || rawMs <= 0) {
    return prev;
  }
  const normalized = Math.min(MAX_SESSION_ELAPSED_MS, Math.floor(rawMs));
  return Math.max(prev, normalized);
}

/**
 * Bound client-reported elapsedMs against monotonic server wall-clock activity so rounds
 * neither jump backwards nor vastly under-report active inter-tap time or exceed wall span.
 */
export function advanceRoundTiming(
  session: StoredSession,
  clientElapsedMs: number,
  nowMs: number,
): {
  readonly elapsedMs: number;
  readonly startedAtMs: number;
  readonly lastActionAtMs: number;
  readonly serverActiveMs: number;
} {
  const clampedClient = clampElapsedMs(clientElapsedMs, session.elapsedMs);
  const startedAtMs = session.startedAtMs ?? nowMs;
  const prevActionAtMs = session.lastActionAtMs ?? session.startedAtMs ?? nowMs;
  const stepWallMs = nowMs > prevActionAtMs ? nowMs - prevActionAtMs : 0;
  const totalWallMs = nowMs > startedAtMs ? nowMs - startedAtMs : 0;
  const nextServerActiveMs =
    (session.serverActiveMs ?? 0) + (stepWallMs > 0 ? Math.min(stepWallMs, 120_000) : 0);

  let effectiveElapsedMs = clampedClient;
  if (session.startedAtMs !== null && totalWallMs > 0) {
    // Active play duration cannot exceed elapsed wall time plus reasonable start/jitter buffer.
    const wallCeiling = Math.max(session.elapsedMs, totalWallMs + 30_000);
    effectiveElapsedMs = Math.min(effectiveElapsedMs, wallCeiling);
  }
  if (session.startedAtMs !== null && stepWallMs > 0 && stepWallMs <= 60_000) {
    // Prevent drastic downward spoofing during continuous active play (0.85 tolerates minor timer drift).
    const activeFloor = Math.max(session.elapsedMs, Math.floor(nextServerActiveMs * 0.85));
    effectiveElapsedMs = Math.max(effectiveElapsedMs, activeFloor);
  }

  return {
    elapsedMs: clampElapsedMs(effectiveElapsedMs, session.elapsedMs),
    startedAtMs,
    lastActionAtMs: nowMs,
    serverActiveMs: nextServerActiveMs,
  };
}

/**
 * Verify a completed clean sweep satisfies minimum physical human timing and server span
 * requirements before admitting it to the daily Fastest Clean Sweeps leaderboard.
 */
export function isLeaderboardTimingEligible(
  session: StoredSession,
  sinCount: number,
  nowMs: number,
): boolean {
  const minTotalMs = Math.max(1200, sinCount * 400);
  if (session.elapsedMs < minTotalMs) {
    return false;
  }
  const startedAt = session.startedAtMs;
  const finishedAt = session.finishedAtMs ?? nowMs;
  if (startedAt === null) {
    return false;
  }
  const minServerSpanMs = Math.max(0, (sinCount - 1) * 250);
  return finishedAt - startedAt >= minServerSpanMs;
}

/**
 * Create a clean initial `'ready'` round snapshot for `day`.
 */
export function createInitialSession(day: number, maxStrikes = MAX_STRIKES): StoredSession {
  return {
    day,
    status: 'ready',
    foundSinIds: [],
    foundTargetIds: [],
    strikes: 0,
    maxStrikes,
    elapsedMs: 0,
    hintUsed: false,
    hintedTargetId: null,
    startedAtMs: null,
    lastActionAtMs: null,
    serverActiveMs: 0,
    finishedAtMs: null,
    tapHistory: [],
  };
}

/**
 * Convert an internal stored session to the public client-safe `RoundSnapshot`.
 */
export function toRoundSnapshot(session: StoredSession): RoundSnapshot {
  return {
    status: session.status,
    foundSinIds: session.foundSinIds.slice(),
    foundTargetIds: session.foundTargetIds.slice(),
    strikes: session.strikes,
    maxStrikes: session.maxStrikes,
    elapsedMs: session.elapsedMs,
    hintUsed: session.hintUsed,
    hintedTargetId: session.hintedTargetId,
    startedAtMs: session.startedAtMs,
    finishedAtMs: session.finishedAtMs,
    tapHistory: session.tapHistory.slice(),
    ...(session.peerPassUsed ? { peerPassUsed: true } : {}),
    ...(session.peerPassDonor ? { peerPassDonor: session.peerPassDonor } : {}),
  };
}

/**
 * Walk the target's ancestor chain (`[targetId, parent, ..., root]`) and return
 * the owning `GeneratedSin`, or `null` if the tapped node does not belong to any sin.
 */
export function resolveAncestorSinHit(
  targetId: string,
  puzzle: GeneratedPuzzle,
): GeneratedSin | null {
  if (!targetId) return null;
  const chain = puzzle.ancestorMap[targetId];
  const chainIds = chain ? new Set(chain) : new Set([targetId]);
  for (const sin of puzzle.sins) {
    if (chainIds.has(sin.targetId)) {
      return sin;
    }
  }
  return null;
}

export interface TapTransitionResult {
  readonly session: StoredSession;
  readonly outcome: 'hit' | 'duplicate' | 'miss';
  readonly sin: GeneratedSin | null;
  readonly completedNow: boolean;
  readonly lockRejected: boolean;
}

/**
 * Pure state-machine transition for a player tap on `input.targetId`.
 * Handles hit, ancestor-chain hit, duplicate hit, miss, 3-strike loss, clean sweep,
 * and terminal lock idempotency without mutating `session`.
 */
export function applyTap(
  session: StoredSession,
  puzzle: GeneratedPuzzle,
  input: {
    readonly targetId: string;
    readonly elapsedMs: number;
    readonly nowMs: number;
  },
): TapTransitionResult {
  if (isTerminalStatus(session.status)) {
    return {
      session,
      outcome: 'duplicate',
      sin: null,
      completedNow: false,
      lockRejected: true,
    };
  }

  const timing = advanceRoundTiming(session, input.elapsedMs, input.nowMs);
  const nextElapsedMs = timing.elapsedMs;
  const startedAtMs = timing.startedAtMs;
  const matchedSin = resolveAncestorSinHit(input.targetId, puzzle);

  if (matchedSin) {
    if (session.foundSinIds.includes(matchedSin.id)) {
      const duplicateSession: StoredSession = {
        ...session,
        status: session.status === 'ready' ? 'in-progress' : session.status,
        elapsedMs: nextElapsedMs,
        startedAtMs,
        lastActionAtMs: timing.lastActionAtMs,
        serverActiveMs: timing.serverActiveMs,
      };
      return {
        session: duplicateSession,
        outcome: 'duplicate',
        sin: matchedSin,
        completedNow: false,
        lockRejected: false,
      };
    }

    const nextFoundSinIds = [...session.foundSinIds, matchedSin.id];
    const nextFoundTargetIds = [...session.foundTargetIds, matchedSin.targetId];
    const nextTapHistory: TapOutcomeKind[] = [...session.tapHistory, 'found'];
    const isSweep = nextFoundSinIds.length >= puzzle.sinCount;

    const nextSession: StoredSession = {
      ...session,
      status: isSweep ? 'clean-sweep' : 'in-progress',
      foundSinIds: nextFoundSinIds,
      foundTargetIds: nextFoundTargetIds,
      elapsedMs: nextElapsedMs,
      startedAtMs,
      lastActionAtMs: timing.lastActionAtMs,
      serverActiveMs: timing.serverActiveMs,
      finishedAtMs: isSweep ? input.nowMs : null,
      tapHistory: nextTapHistory,
    };

    return {
      session: nextSession,
      outcome: 'hit',
      sin: matchedSin,
      completedNow: isSweep,
      lockRejected: false,
    };
  }

  // Miss: increment strikes up to maxStrikes; reaching maxStrikes ends round as struck-out.
  const nextStrikes = Math.min(session.maxStrikes, session.strikes + 1);
  const nextTapHistory: TapOutcomeKind[] = [...session.tapHistory, 'strike'];
  const isStruckOut = nextStrikes >= session.maxStrikes;

  const nextSession: StoredSession = {
    ...session,
    status: isStruckOut ? 'struck-out' : 'in-progress',
    strikes: nextStrikes,
    elapsedMs: nextElapsedMs,
    startedAtMs,
    lastActionAtMs: timing.lastActionAtMs,
    serverActiveMs: timing.serverActiveMs,
    finishedAtMs: isStruckOut ? input.nowMs : null,
    tapHistory: nextTapHistory,
  };

  return {
    session: nextSession,
    outcome: 'miss',
    sin: null,
    completedNow: isStruckOut,
    lockRejected: false,
  };
}

export interface FinishTransitionResult {
  readonly session: StoredSession;
  readonly completedNow: boolean;
}

/**
 * Pure state-machine transition for giving up.
 * Strictly idempotent: once finished (`clean-sweep`, `struck-out`, `gave-up`),
 * repeated calls return the existing terminal session untouched.
 */
export function applyGiveUp(
  session: StoredSession,
  input: { readonly elapsedMs: number; nowMs: number },
): FinishTransitionResult {
  if (isTerminalStatus(session.status)) {
    return { session, completedNow: false };
  }
  const timing = advanceRoundTiming(session, input.elapsedMs, input.nowMs);
  const nextSession: StoredSession = {
    ...session,
    status: 'gave-up',
    elapsedMs: timing.elapsedMs,
    startedAtMs: timing.startedAtMs,
    lastActionAtMs: timing.lastActionAtMs,
    serverActiveMs: timing.serverActiveMs,
    finishedAtMs: input.nowMs,
  };
  return { session: nextSession, completedNow: true };
}

/**
 * Pure state-machine finish transition supporting `'give-up'` and `'complete'`.
 * Server-authoritative: `'complete'` only resolves to `'clean-sweep'` if all sins were found;
 * otherwise resolves safely to `'gave-up'`. Idempotent once terminal.
 */
export function applyFinish(
  session: StoredSession,
  puzzle: GeneratedPuzzle,
  input: {
    readonly reason: 'give-up' | 'complete';
    readonly elapsedMs: number;
    readonly nowMs: number;
  },
): FinishTransitionResult {
  if (isTerminalStatus(session.status)) {
    return { session, completedNow: false };
  }
  if (input.reason === 'give-up') {
    return applyGiveUp(session, { elapsedMs: input.elapsedMs, nowMs: input.nowMs });
  }

  const allFound = session.foundSinIds.length >= puzzle.sinCount;
  const nextStatus: RoundStatus = allFound ? 'clean-sweep' : 'gave-up';
  const timing = advanceRoundTiming(session, input.elapsedMs, input.nowMs);
  const nextSession: StoredSession = {
    ...session,
    status: nextStatus,
    elapsedMs: timing.elapsedMs,
    startedAtMs: timing.startedAtMs,
    lastActionAtMs: timing.lastActionAtMs,
    serverActiveMs: timing.serverActiveMs,
    finishedAtMs: input.nowMs,
  };
  return { session: nextSession, completedNow: true };
}

export interface HintTransitionResult {
  readonly session: StoredSession;
  readonly targetSin: GeneratedSin | null;
}

/**
 * Reveal a deterministic idle hint for the first unfound sin (or repeat the existing hint).
 * Returns `null` if the round is already terminal or all sins are found.
 */
export function applyHint(
  session: StoredSession,
  puzzle: GeneratedPuzzle,
): HintTransitionResult {
  if (isTerminalStatus(session.status)) {
    return { session, targetSin: null };
  }

  if (session.hintUsed && session.hintedTargetId) {
    const existing =
      puzzle.sins.find(
        (s) =>
          s.targetId === session.hintedTargetId &&
          !session.foundSinIds.includes(s.id),
      ) ?? null;
    if (existing) {
      return { session, targetSin: existing };
    }
  }

  const nextTarget =
    puzzle.sins.find((s) => !session.foundSinIds.includes(s.id)) ?? null;
  if (!nextTarget) {
    return { session, targetSin: null };
  }

  return {
    session: {
      ...session,
      hintUsed: true,
      hintedTargetId: nextTarget.targetId,
    },
    targetSin: nextTarget,
  };
}

/**
 * Apply a community Peer Pass rescue hint when the player is on final strike
 * (or already spent their idle hint), revealing an unfound target without adding a strike.
 */
export function applyPeerPassHint(
  session: StoredSession,
  puzzle: GeneratedPuzzle,
  donorUsername: string | null,
): HintTransitionResult {
  if (isTerminalStatus(session.status) || session.peerPassUsed) {
    return { session, targetSin: null };
  }
  const nextTarget =
    puzzle.sins.find(
      (s) => !session.foundSinIds.includes(s.id) && s.targetId !== session.hintedTargetId,
    ) ??
    puzzle.sins.find((s) => !session.foundSinIds.includes(s.id)) ??
    null;
  if (!nextTarget) {
    return { session, targetSin: null };
  }

  return {
    session: {
      ...session,
      status: session.status === 'ready' ? 'in-progress' : session.status,
      hintedTargetId: nextTarget.targetId,
      peerPassUsed: true,
      peerPassDonor: donorUsername,
    },
    targetSin: nextTarget,
  };
}
