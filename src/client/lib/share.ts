import type { PublicPuzzlePayload, RevealSin, RoundSnapshot } from '../../shared/api';
import {
  buildLiveShareText,
  formatSinspotShareCard,
  type ShareCardInput,
} from './api';
import { copyTextWithFallback } from './clipboard';

export { formatSinspotShareCard, type ShareCardInput };

export function formatShareCardFromPuzzle(
  puzzle: PublicPuzzlePayload,
  round: RoundSnapshot,
  revealedSins: readonly RevealSin[],
  isPractice: boolean,
  elapsedMsOverride?: number,
): string {
  return buildLiveShareText(puzzle, round, revealedSins, isPractice, elapsedMsOverride);
}

export type ShareDispatchOutcome =
  | { readonly method: 'share-sheet'; readonly text: string }
  | { readonly method: 'clipboard'; readonly text: string }
  | { readonly method: 'failed'; readonly text: string };

/**
 * Open Reddit's native Share Sheet cleanly, falling back to clipboard copy if unavailable.
 */
export async function shareScoreResult(opts: {
  readonly title: string;
  readonly text: string;
  readonly permalink?: string | null | undefined;
}): Promise<ShareDispatchOutcome> {
  if (typeof window !== 'undefined') {
    try {
      const { openShareSheet } = await import('./host');
      const usedSheet = await openShareSheet({
        title: opts.title,
        text: opts.text,
        ...(opts.permalink ? { data: opts.permalink } : {}),
      });
      if (usedSheet) {
        return { method: 'share-sheet', text: opts.text };
      }
    } catch {
      // Host share sheet unavailable; fall back to clipboard below
    }
  }

  const copied = await copyTextWithFallback(opts.text);
  return {
    method: copied ? 'clipboard' : 'failed',
    text: opts.text,
  };
}
