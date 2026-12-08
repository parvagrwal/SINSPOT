import { useEffect, useState } from 'react';
import { formatCountdownUtc, msUntilNextReset } from '../../shared/day';

const SOUND_PREF_KEY = 'sinspot:sound:v1';
const GUEST_TOKEN_KEY = 'sinspot:guest-token:v1';
export const LAUNCH_TARGET_KEY = 'sinspot:launch-target:v1';
export const LAUNCH_TARGET_TTL_MS = 60_000;

export interface PendingLaunchTarget {
  readonly postId: string | null;
  readonly day: number;
  readonly isPractice: boolean;
  readonly isBlitz?: boolean | undefined;
  readonly ts: number;
}

export function readStorage(storage: 'local' | 'session', key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const store = storage === 'local' ? window.localStorage : window.sessionStorage;
    return store.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(storage: 'local' | 'session', key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    const store = storage === 'local' ? window.localStorage : window.sessionStorage;
    store.setItem(key, value);
  } catch {
    // Restricted webviews can throw SecurityError; gracefully ignore.
  }
}

export function removeStorage(storage: 'local' | 'session', key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const store = storage === 'local' ? window.localStorage : window.sessionStorage;
    store.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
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
    ...(target.isBlitz ? { isBlitz: true } : {}),
    ts: Date.now(),
  };
  writeStorage('local', LAUNCH_TARGET_KEY, JSON.stringify(payload));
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
