import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoundStatus } from '../../shared/api';
import { HINT_IDLE_MS, MAX_SESSION_ELAPSED_MS } from '../../shared/config';
import {
  LAUNCH_TARGET_KEY,
  LAUNCH_TARGET_TTL_MS,
  readStorage,
  removeStorage,
  writeStorage,
  type PendingLaunchTarget,
} from './time-core';

export {
  getOrCreateGuestToken,
  getSoundPreference,
  parseLaunchQuery,
  setPendingLaunchTarget,
  setSoundPreference,
  useUtcCountdown,
  type PendingLaunchTarget,
} from './time-core';

const COACH_SEEN_KEY = 'sinspot:coach-seen:v1';
const FOLLOW_OPENED_PREFIX = 'sinspot:follow-opened:';

export function hasFollowOpened(subredditName?: string | null): boolean {
  const slug = (subredditName || 'sinspot_daily').trim().toLowerCase() || 'sinspot_daily';
  return readStorage('local', `${FOLLOW_OPENED_PREFIX}${slug}`) === '1';
}

export function markFollowOpened(subredditName?: string | null): void {
  const slug = (subredditName || 'sinspot_daily').trim().toLowerCase() || 'sinspot_daily';
  writeStorage('local', `${FOLLOW_OPENED_PREFIX}${slug}`, '1');
}

/**
 * Clamp a round duration to `[0, MAX_SESSION_ELAPSED_MS]`.
 */
export function clampElapsedMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.min(MAX_SESSION_ELAPSED_MS, Math.round(ms)));
}

/**
 * Compute active elapsed milliseconds from a base accumulator and resume timestamp.
 */
export function advanceActiveElapsedMs(
  accumulatedMs: number,
  resumedAtMs: number | null,
  nowMs: number,
  running: boolean,
): number {
  const base = clampElapsedMs(accumulatedMs);
  if (!running || resumedAtMs === null) return base;
  const delta = Math.max(0, nowMs - resumedAtMs);
  return clampElapsedMs(base + delta);
}

/**
 * Compute continuous idle duration since last player interaction while the timer is running.
 */
export function computeIdleMs(lastInteractionAtMs: number, nowMs: number, active: boolean): number {
  if (!active) return 0;
  return Math.max(0, nowMs - lastInteractionAtMs);
}

/**
 * Determine whether the hint button should unlock from idle time alone.
 */
export function isIdleHintUnlocked(
  idleMs: number,
  hintUsed: boolean,
  isRoundActive: boolean,
): boolean {
  return isRoundActive && !hintUsed && idleMs >= HINT_IDLE_MS;
}

/**
 * Read whether this browser has already dismissed the first-run editorial coach mark.
 */
export function hasSeenCoachMark(): boolean {
  return readStorage('local', COACH_SEEN_KEY) === '1';
}

/**
 * Persist that the first-run editorial coach mark has been seen.
 */
export function markCoachMarkSeen(): void {
  writeStorage('local', COACH_SEEN_KEY, '1');
}

/**
 * Show the first-run coach mark only on a fresh, non-practice round for first-time players.
 */
export function shouldShowFirstRunCoachMark(
  totalPlayed: number,
  roundStatus: RoundStatus,
  isPractice: boolean,
): boolean {
  return !isPractice && totalPlayed === 0 && roundStatus === 'ready' && !hasSeenCoachMark();
}

/**
 * Consume a fresh splash-to-expanded issue selection if it belongs to this post and has not expired.
 */
export function consumePendingLaunchTarget(
  currentPostId: string | null,
  nowMs: number = Date.now(),
): { day: number; isPractice: boolean; isBlitz?: boolean } | null {
  const raw = readStorage('local', LAUNCH_TARGET_KEY);
  removeStorage('local', LAUNCH_TARGET_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingLaunchTarget>;
    if (
      typeof parsed.day !== 'number' ||
      !Number.isInteger(parsed.day) ||
      parsed.day < 0 ||
      typeof parsed.isPractice !== 'boolean' ||
      typeof parsed.ts !== 'number'
    ) {
      return null;
    }
    if (nowMs - parsed.ts > LAUNCH_TARGET_TTL_MS || nowMs - parsed.ts < -5_000) {
      return null;
    }
    if (parsed.postId && currentPostId && parsed.postId !== currentPostId) {
      return null;
    }
    return {
      day: parsed.day,
      isPractice: parsed.isPractice,
      ...(parsed.isBlitz ? { isBlitz: true } : {}),
    };
  } catch {
    return null;
  }
}

export interface VisibilityElapsedTimerResult {
  readonly elapsedMs: number;
  readonly isVisible: boolean;
  readonly getCurrentElapsedMs: () => number;
}

/**
 * Visibility-aware elapsed round clock.
 * Automatically pauses when the browser tab becomes hidden or `running` flips false.
 */
export function useVisibilityElapsedTimer({
  initialElapsedMs,
  running,
  resetKey,
}: {
  initialElapsedMs: number;
  running: boolean;
  resetKey: string;
}): VisibilityElapsedTimerResult {
  const readVisible = () =>
    typeof document === 'undefined' || document.visibilityState === 'visible';

  const [isVisible, setIsVisible] = useState<boolean>(readVisible);
  const [tickState, setTickState] = useState<{ resetKey: string; elapsedMs: number }>(() => ({
    resetKey,
    elapsedMs: clampElapsedMs(initialElapsedMs),
  }));

  const resetKeyRef = useRef<string>(resetKey);
  const accumulatedRef = useRef<number>(clampElapsedMs(initialElapsedMs));
  const resumedAtRef = useRef<number | null>(null);
  const runningRef = useRef<boolean>(running);
  const visibleRef = useRef<boolean>(isVisible);

  const getCurrentElapsedMs = useCallback((): number => {
    const base =
      resetKeyRef.current === resetKey
        ? accumulatedRef.current
        : clampElapsedMs(initialElapsedMs);
    const resumedAt = resetKeyRef.current === resetKey ? resumedAtRef.current : null;
    return advanceActiveElapsedMs(base, resumedAt, Date.now(), runningRef.current && visibleRef.current);
  }, [resetKey, initialElapsedMs]);

  useEffect(() => {
    runningRef.current = running;
    visibleRef.current = isVisible;

    if (resetKeyRef.current !== resetKey) {
      resetKeyRef.current = resetKey;
      accumulatedRef.current = clampElapsedMs(initialElapsedMs);
      resumedAtRef.current = null;
    }

    const now = Date.now();
    const shouldTick = running && isVisible;
    if (shouldTick) {
      if (resumedAtRef.current === null) {
        resumedAtRef.current = now;
      }
      const syncTimer = window.setTimeout(() => {
        setTickState({
          resetKey,
          elapsedMs: advanceActiveElapsedMs(accumulatedRef.current, resumedAtRef.current, Date.now(), true),
        });
      }, 0);
      const interval = window.setInterval(() => {
        setTickState({
          resetKey,
          elapsedMs: advanceActiveElapsedMs(accumulatedRef.current, resumedAtRef.current, Date.now(), true),
        });
      }, 1000);
      return () => {
        window.clearTimeout(syncTimer);
        window.clearInterval(interval);
        if (resumedAtRef.current !== null) {
          accumulatedRef.current = advanceActiveElapsedMs(
            accumulatedRef.current,
            resumedAtRef.current,
            Date.now(),
            true,
          );
          resumedAtRef.current = null;
        }
      };
    }

    if (resumedAtRef.current !== null) {
      accumulatedRef.current = advanceActiveElapsedMs(
        accumulatedRef.current,
        resumedAtRef.current,
        now,
        true,
      );
      resumedAtRef.current = null;
    }
    const pauseTimer = window.setTimeout(() => {
      setTickState({ resetKey, elapsedMs: clampElapsedMs(accumulatedRef.current) });
    }, 0);
    return () => window.clearTimeout(pauseTimer);
  }, [running, isVisible, resetKey, initialElapsedMs]);

  // Track `document.visibilityState` updates cleanly.
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibilityChange = () => {
      const visible = document.visibilityState === 'visible';
      visibleRef.current = visible;
      setIsVisible(visible);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const elapsedMs =
    tickState.resetKey === resetKey ? tickState.elapsedMs : clampElapsedMs(initialElapsedMs);

  return { elapsedMs, isVisible, getCurrentElapsedMs };
}
