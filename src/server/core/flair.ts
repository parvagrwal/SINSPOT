import type { RedditApi } from './reddit';

export interface StreakFlairTier {
  readonly minStreak: number;
  readonly text: string;
}

/**
 * Locked streak flair ladder (checked highest threshold first).
 */
export const STREAK_FLAIR_TIERS: readonly StreakFlairTier[] = [
  { minStreak: 30, text: '🔍 Month' },
  { minStreak: 14, text: '🔍 Fortnight' },
  { minStreak: 7, text: '🔍 Week streak' },
  { minStreak: 3, text: '🔍 Sharp eye' },
  { minStreak: 1, text: '🔍 Sinspoter' },
] as const;

const MANAGED_FLAIR_TEXTS = new Set<string>(STREAK_FLAIR_TIERS.map((t) => t.text));

/**
 * Resolve the SINSPOT streak flair label for a given active streak, or `null` below 1.
 */
export function flairForStreak(streak: number): string | null {
  if (!Number.isFinite(streak) || streak < 1) return null;
  for (const tier of STREAK_FLAIR_TIERS) {
    if (streak >= tier.minStreak) {
      return tier.text;
    }
  }
  return null;
}

/**
 * Determine whether an existing subreddit user flair can safely be updated by SINSPOT.
 * Empty flair or one of SINSPOT's own streak tiers may update; custom user flairs are preserved.
 */
export function isSinspotManagedFlair(text: string | null | undefined): boolean {
  if (!text) return true;
  const trimmed = text.trim();
  if (trimmed.length === 0) return true;
  return MANAGED_FLAIR_TEXTS.has(trimmed);
}

export type FlairSyncOutcome =
  | { readonly applied: true; readonly reason: 'updated'; readonly flairText: string }
  | {
      readonly applied: false;
      readonly reason:
        | 'not-eligible'
        | 'preserved-custom'
        | 'already-up-to-date'
        | 'rejected'
        | 'error';
      readonly flairText: string | null;
    };

/**
 * Silently update a player's subreddit flair when their streak crosses or sits on a tier,
 * preserving any non-SINSPOT custom flair via `getUserFlair` and catching permission errors.
 */
export async function syncStreakFlairSilent(params: {
  readonly redditApi: RedditApi;
  readonly subredditName: string;
  readonly username: string;
  readonly streak: number;
}): Promise<FlairSyncOutcome> {
  const targetFlair = flairForStreak(params.streak);
  if (!targetFlair || !params.username || !params.subredditName) {
    return { applied: false, reason: 'not-eligible', flairText: null };
  }

  try {
    const existing = await params.redditApi.getUserFlair(
      params.subredditName,
      params.username,
    );
    const currentText = existing?.text?.trim() ?? '';

    if (currentText && !isSinspotManagedFlair(currentText)) {
      return {
        applied: false,
        reason: 'preserved-custom',
        flairText: existing?.text ?? currentText,
      };
    }

    if (currentText === targetFlair) {
      return {
        applied: false,
        reason: 'already-up-to-date',
        flairText: targetFlair,
      };
    }

    const ok = await params.redditApi.setUserFlair({
      subredditName: params.subredditName,
      username: params.username,
      text: targetFlair,
    });
    return ok
      ? { applied: true, reason: 'updated', flairText: targetFlair }
      : { applied: false, reason: 'rejected', flairText: targetFlair };
  } catch {
    return { applied: false, reason: 'error', flairText: targetFlair };
  }
}
