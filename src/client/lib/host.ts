import {
  context,
  exitExpandedMode,
  navigateTo,
  requestExpandedMode,
  showLoginPrompt,
  showShareSheet,
  showToast,
} from '@devvit/web/client';

let telemetryPromise:
  | Promise<typeof import('@devvit/analytics/client/reddit').telemetry>
  | null = null;

function getTelemetry() {
  if (!telemetryPromise) {
    telemetryPromise = import('@devvit/analytics/client/reddit').then((m) => m.telemetry);
  }
  return telemetryPromise;
}

export interface HostContextSnapshot {
  isReddit: boolean;
  username: string | null;
  postId: string | null;
  subredditName: string | null;
}

/**
 * Returns true when running inside Reddit's Devvit WebView runtime.
 */
export function isDevvitHost(): boolean {
  return Boolean(context);
}

/**
 * Safe snapshot of Devvit client context; returns nulls outside Reddit (e.g. QA workbench).
 */
export function getHostContext(): HostContextSnapshot {
  return {
    isReddit: Boolean(context),
    username: context?.username ?? null,
    postId: context?.postId ?? null,
    subredditName: context?.subredditName ?? null,
  };
}

/**
 * Opens the expanded Devvit entry point from a trusted user click.
 * Safely no-ops outside Reddit.
 */
export function openExpandedGame(
  event: MouseEvent,
  entry: 'game' | 'default' = 'game',
  title?: string,
): void {
  if (!isDevvitHost()) return;
  try {
    requestExpandedMode(event, entry, title ? { title } : undefined);
  } catch {
    // Ignore when triggered outside a hosted inline post
  }
}

/**
 * Closes expanded mode back to the inline post card.
 */
export function closeExpandedGame(event: MouseEvent): void {
  if (!isDevvitHost()) return;
  try {
    exitExpandedMode(event);
  } catch {
    // Ignore when already inline or outside Reddit
  }
}

/**
 * Navigates inside Reddit (or opens in browser tab during local QA).
 */
export function openRedditUrl(url: string): void {
  if (isDevvitHost()) {
    try {
      navigateTo(url);
      return;
    } catch {
      // Fall through only if outside host
    }
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

/**
 * Shows a native Devvit toast; falls back cleanly to a silent no-op outside Reddit.
 */
export function notifyToast(message: string): void {
  if (!isDevvitHost()) return;
  try {
    showToast(message);
  } catch {
    // Safe no-op outside Reddit
  }
}

/**
 * Opens the native Reddit share sheet. Returns false if unavailable so caller can fall back to clipboard.
 */
export async function openShareSheet(opts: {
  title?: string;
  text?: string;
  data?: string;
}): Promise<boolean> {
  if (!isDevvitHost()) return false;
  try {
    await showShareSheet(opts);
    return true;
  } catch {
    return false;
  }
}

/**
 * Prompts logged-out visitors to sign in to Reddit.
 */
export function promptLogin(): boolean {
  if (!isDevvitHost()) return false;
  try {
    showLoginPrompt();
    return true;
  } catch {
    return false;
  }
}

/**
 * Signal Devvit Journeys app ready telemetry when running inside Reddit.
 */
export function reportTelemetryAppReady(): void {
  if (!isDevvitHost()) return;
  try {
    void getTelemetry()
      .then((t) => t.appReady())
      .catch(() => {});
  } catch {
    // Telemetry degrades silently
  }
}

/**
 * Start or resume the active Devvit Journeys session when a round begins.
 */
export async function startTelemetryJourney(): Promise<void> {
  if (!isDevvitHost()) return;
  try {
    const t = await getTelemetry();
    await t.startJourney();
  } catch {
    // Telemetry degrades silently
  }
}

/**
 * Report normalized round progression (`0..1`) to Devvit Journeys.
 */
export function reportTelemetryProgress(
  progress: number,
  action: string,
  actionDetails?: string,
): void {
  if (!isDevvitHost()) return;
  const clamped = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  try {
    void getTelemetry()
      .then((t) =>
        t.progress({
          progress: clamped,
          action,
          ...(actionDetails ? { actionDetails } : {}),
        }),
      )
      .catch(() => {});
  } catch {
    // Telemetry degrades silently
  }
}

/**
 * Report a granular community or utility interaction to Devvit Journeys (no PII).
 */
export function reportTelemetryInteraction(action: string, actionDetails?: string): void {
  if (!isDevvitHost()) return;
  try {
    void getTelemetry()
      .then((t) =>
        t.interaction({
          action,
          ...(actionDetails ? { actionDetails } : {}),
        }),
      )
      .catch(() => {});
  } catch {
    // Telemetry degrades silently
  }
}

/**
 * End the active Devvit Journeys run on round completion or give-up.
 */
export async function endTelemetryJourney(opts: {
  readonly complete: boolean;
  readonly win: boolean;
  readonly score: number;
}): Promise<void> {
  if (!isDevvitHost()) return;
  try {
    const t = await getTelemetry();
    await t.endJourney({
      complete: opts.complete,
      game: {
        win: opts.win,
        score: Math.max(0, Math.round(opts.score)),
      },
    });
  } catch {
    // Telemetry degrades silently
  }
}
