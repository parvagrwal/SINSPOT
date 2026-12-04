import {
  context,
  exitExpandedMode,
  navigateTo,
  requestExpandedMode,
  showLoginPrompt,
  showShareSheet,
  showToast,
} from '@devvit/web/client';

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
