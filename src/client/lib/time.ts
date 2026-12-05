import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoundStatus } from '../../shared/api';
import { HINT_IDLE_MS, MAX_SESSION_ELAPSED_MS } from '../../shared/config';
import { formatCountdownUtc, msUntilNextReset } from '../../shared/day';

const COACH_SEEN_KEY = 'sinspot:coach-seen:v1';
const SOUND_PREF_KEY = 'sinspot:sound:v1';
const GUEST_TOKEN_KEY = 'sinspot:guest-token:v1';
const LAUNCH_TARGET_KEY = 'sinspot:launch-target:v1';
const LAUNCH_TARGET_TTL_MS = 60_000;

export interface PendingLaunchTarget {
  readonly postId: string | null;
  readonly day: number;
  readonly isPractice: boolean;
  readonly ts: number;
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

function readStorage(storage: 'local' | 'session', key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const store = storage === 'local' ? window.localStorage : window.sessionStorage;
    return store.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage: 'local' | 'session', key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    const store = storage === 'local' ? window.localStorage : window.sessionStorage;
    store.setItem(key, value);
  } catch {
    // Restricted webviews can throw SecurityError; gracefully ignore.
  }
}

function removeStorage(storage: 'local' | 'session', key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const store = storage === 'local' ? window.localStorage : window.sessionStorage;
    store.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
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
 * Read persisted sound-effects preference (defaults to sound enabled).
 */
export function getSoundPreference(): boolean {
  return readStorage('local', SOUND_PREF_KEY) !== '0';
}

/**
 * Save sound-effects preference across visits.
 */
export function setSoundPreference(enabled: boolean): void {
  writeStorage('local', SOUND_PREF_KEY, enabled ? '1' : '0');
}

function generateGuestToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `g_${hex}`;
}

/**
 * Return a stable per-browser-session guest token matching `[A-Za-z0-9_-]{8,48}`.
 */
export function getOrCreateGuestToken(): string {
  const existingSession = readStorage('session', GUEST_TOKEN_KEY);
  if (existingSession && /^[A-Za-z0-9_-]{8,48}$/.test(existingSession)) {
    return existingSession;
  }
  const existingLocal = readStorage('local', GUEST_TOKEN_KEY);
  if (existingLocal && /^[A-Za-z0-9_-]{8,48}$/.test(existingLocal)) {
    writeStorage('session', GUEST_TOKEN_KEY, existingLocal);
    return existingLocal;
  }
  const created = generateGuestToken();
  writeStorage('session', GUEST_TOKEN_KEY, created);
  writeStorage('local', GUEST_TOKEN_KEY, created);
  return created;
}

/**
 * Parse `?day=<n>&practice=<true|false>` query parameters for direct/expanded entry URLs.
 */
export function parseLaunchQuery(search: string): { day?: number; practice?: boolean } {
  const params = new URLSearchParams(search);
  const rawDay = params.get('day');
  const rawPractice = params.get('practice');
  const out: { day?: number; practice?: boolean } = {};
  if (rawDay !== null && /^\d+$/.test(rawDay.trim())) {
    out.day = Number.parseInt(rawDay.trim(), 10);
  }
  if (rawPractice === '1' || rawPractice === 'true') {
    out.practice = true;
  } else if (rawPractice === '0' || rawPractice === 'false') {
    out.practice = false;
  }
  return out;
}

/**
 * Stash the chosen issue from the inline Start Card so the expanded entrypoint can open it directly.
 */
export function setPendingLaunchTarget(target: Omit<PendingLaunchTarget, 'ts'>): void {
  const payload: PendingLaunchTarget = {
    postId: target.postId,
    day: target.day,
    isPractice: target.isPractice,
    ts: Date.now(),
  };
  writeStorage('local', LAUNCH_TARGET_KEY, JSON.stringify(payload));
}

/**
 * Consume a fresh splash-to-expanded issue selection if it belongs to this post and has not expired.
 */
export function consumePendingLaunchTarget(
  currentPostId: string | null,
  nowMs: number = Date.now(),
): { day: number; isPractice: boolean } | null {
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
    return { day: parsed.day, isPractice: parsed.isPractice };
  } catch {
    return null;
  }
}

/**
 * Live ticking countdown to next 00:00 UTC daily reset (`HH:MM:SS`).
 */
export function useUtcCountdown(fallback?: string): string {
  const [label, setLabel] = useState<string>(() => {
    if (typeof window === 'undefined' && fallback) return fallback;
    return formatCountdownUtc(msUntilNextReset());
  });

  useEffect(() => {
    const update = () => {
      setLabel(formatCountdownUtc(msUntilNextReset()));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return label;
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
