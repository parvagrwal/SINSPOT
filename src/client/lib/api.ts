import type {
  ArchiveIssueSummary,
  BlitzRoundDeal,
  BlitzTapRequest,
  BlitzTapResponse,
  FinishRequest,
  FinishResponse,
  FocusVoteRequest,
  FocusVoteResponse,
  HintRequest,
  HintResponse,
  InitResponse,
  PeerPassDonateRequest,
  PeerPassDonateResponse,
  PeerPassUseRequest,
  PeerPassUseResponse,
  PublicPuzzlePayload,
  RevealSin,
  RoundSnapshot,
  SubscribeResponse,
  TapRequest,
  TapResponse,
  VoteRequest,
  VoteResponse,
} from '../../shared/api';
import type { ProductScene, SceneNode } from '../../shared/scene';
import type { MockTapFeedback } from '../fixtures/mockStates';
import { ApiClientError, isRoundCompletedStatus, requestJson } from './api-core';
import type { HostContextSnapshot } from './host';

export {
  ApiClientError,
  archiveSummaryToItems,
  fetchArchive,
  fetchInit,
  initResponseToScreenState,
  isRoundActiveStatus,
  isRoundCompletedStatus,
  mapRoundStatus,
  resolveTodayNavigationTarget,
  toMockErrorNotice,
  type ClientErrorCode,
  type ScreenStateMappingOptions,
  type TodayNavigationAction,
} from './api-core';

/**
 * Recursively find a scene node by ID.
 */
export function findSceneNodeById(node: SceneNode, nid: string): SceneNode | null {
  if (node.id === nid) return node;
  if ('children' in node && Array.isArray(node.children)) {
    for (const child of node.children) {
      const found = findSceneNodeById(child, nid);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Extract a concise human-readable label for a tapped scene node (used for decoy feedback).
 */
export function readNodeLabelFromScene(scene: ProductScene, nid: string): string | undefined {
  const node = findSceneNodeById(scene.root, nid);
  if (!node) return undefined;
  switch (node.type) {
    case 'text':
      return node.text;
    case 'button':
    case 'chip':
    case 'toggle':
      return node.label;
    case 'divider':
      return node.label;
    case 'input':
      return node.label ?? (node.value || node.placeholder);
    case 'icon':
      return node.label ?? node.name;
    case 'avatar':
      return node.name ?? node.initials;
    case 'progress':
      return node.label ?? node.valueLabel;
    case 'image':
      return node.caption ?? node.art;
    case 'tabs': {
      const active = node.items.find((item) => item.id === node.activeId);
      return active?.label;
    }
    case 'screen':
      return node.title;
    default:
      return undefined;
  }
}

function updateArchiveProgress(
  archive: readonly ArchiveIssueSummary[],
  day: number,
  round: RoundSnapshot,
): readonly ArchiveIssueSummary[] {
  const completed = isRoundCompletedStatus(round.status);
  const foundCount = round.foundTargetIds.length;
  return archive.map((item) =>
    item.day === day
      ? {
          ...item,
          completed: item.completed || completed,
          foundCount:
            item.foundCount !== undefined ? Math.max(item.foundCount, foundCount) : foundCount,
        }
      : item,
  );
}

/**
 * Merge a `TapResponse` payload into the current client `InitResponse` snapshot.
 */
export function mergeTapResponse(prev: InitResponse, tap: TapResponse): InitResponse {
  return {
    ...prev,
    round: tap.round,
    revealedSins: tap.revealedSins,
    user: tap.user,
    community: tap.community,
    archive: updateArchiveProgress(prev.archive, prev.day, tap.round),
  };
}

/**
 * Merge a `FinishResponse` payload into the current client `InitResponse` snapshot.
 */
export function mergeFinishResponse(prev: InitResponse, finish: FinishResponse): InitResponse {
  return {
    ...prev,
    round: finish.round,
    revealedSins: finish.revealedSins,
    user: finish.user,
    community: finish.community,
    archive: updateArchiveProgress(prev.archive, prev.day, finish.round),
  };
}

/**
 * Merge a `HintResponse` payload into the current client `InitResponse` snapshot.
 */
export function mergeHintResponse(prev: InitResponse, hint: HintResponse): InitResponse {
  return {
    ...prev,
    round: hint.round,
  };
}

/**
 * Merge a `VoteResponse` payload into the current client `InitResponse` snapshot.
 */
export function mergeVoteResponse(prev: InitResponse, vote: VoteResponse): InitResponse {
  if (prev.puzzle.day !== vote.day) return prev;
  return {
    ...prev,
    community: {
      ...prev.community,
      userVoteId: vote.userVoteId,
      votesBySin: vote.votesBySin,
      totalVotes: vote.totalVotes,
    },
  };
}

/**
 * Merge a Crowd Focus vote into `init.community.tomorrowFocus`.
 */
export function mergeFocusVoteResponse(prev: InitResponse, res: FocusVoteResponse): InitResponse {
  if (prev.puzzle.day !== res.day) return prev;
  return {
    ...prev,
    community: {
      ...prev.community,
      tomorrowFocus: res.tomorrowFocus,
    },
  };
}

/**
 * Merge a Peer Pass donation into `init.community`.
 */
export function mergePeerPassDonateResponse(
  prev: InitResponse,
  res: PeerPassDonateResponse,
): InitResponse {
  if (prev.puzzle.day !== res.day) return prev;
  return {
    ...prev,
    community: {
      ...prev.community,
      peerPassPool: res.peerPassPool,
      peerPassDonors: res.peerPassDonors,
      userDonatedPeerPass: res.userDonatedPeerPass,
    },
  };
}

/**
 * Merge a Peer Pass rescue usage into `init.round` & `init.community`.
 */
export function mergePeerPassUseResponse(
  prev: InitResponse,
  res: PeerPassUseResponse,
): InitResponse {
  return {
    ...prev,
    round: res.round,
    community: {
      ...prev.community,
      peerPassPool: res.peerPassPool,
    },
  };
}

/**
 * Map a failed `TapResponse` (or miss) into Phase B `MockTapFeedback`.
 */
export function buildTapFeedback(tap: TapResponse): MockTapFeedback | undefined {
  if (tap.outcome === 'hit' && tap.sin) {
    return {
      kind: 'hit',
      headline: tap.sin.title,
      spec: tap.sin.spec,
      detail: tap.sin.reason,
      targetElementId: tap.sin.targetId,
    };
  }
  if (tap.outcome === 'miss') {
    return {
      kind: 'miss',
      headline: 'Not a sin',
      spec: `STRIKE ${tap.round.strikes} OF ${tap.round.maxStrikes}`,
      detail: tap.decoyHint ?? 'That element satisfies spacing, contrast, and target-size checks.',
      targetElementId: tap.targetId,
    };
  }
  return undefined;
}

/**
 * Determine whether a failed tap request represents a transient network or 5xx error worth retrying.
 */
export function shouldRetryTapError(err: unknown): boolean {
  if (err instanceof ApiClientError) {
    return err.code === 'NETWORK_ERROR' || err.status >= 500;
  }
  return true;
}

/**
 * Build a non-penalizing retry prompt when a tap request could not reach the server.
 */
export function buildRetryTapFeedback(nid: string, err: unknown): MockTapFeedback {
  const detail =
    err instanceof Error && err.message && !shouldRetryTapError(err)
      ? err.message
      : 'Connection hiccup — retry that tap with no strike penalty.';
  return {
    kind: 'retry',
    headline: 'Tap didn’t reach the desk',
    spec: 'RETRY TAP',
    detail,
    targetElementId: nid,
  };
}

function formatElapsedMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface ShareCardInput {
  readonly issueNumber: number;
  readonly productName: string;
  readonly sinCount: number;
  readonly revealedSins: readonly RevealSin[];
  readonly round: Pick<RoundSnapshot, 'elapsedMs' | 'strikes' | 'tapHistory'>;
  readonly isPractice: boolean;
  readonly elapsedMsOverride?: number | undefined;
}

/**
 * Format a spoiler-free shareable result card matching the plan specification:
 * `Sinspot #6 · Food-delivery checkout\n🟩🟩🟥 2/3 · 00:41 · 1 strike`
 */
export function formatSinspotShareCard(input: ShareCardInput): string {
  const foundCount = input.revealedSins.filter((s) => s.found).length;
  const elapsedMs = input.elapsedMsOverride ?? input.round.elapsedMs;
  const grid =
    input.revealedSins.length > 0
      ? input.revealedSins.map((sin) => (sin.found ? '🟩' : '🟥')).join('')
      : Array.from({ length: input.sinCount }, (_, idx) =>
          idx < foundCount ? '🟩' : '🟥',
        ).join('');

  const strikeWord = input.round.strikes === 1 ? '1 strike' : `${input.round.strikes} strikes`;
  const practiceSuffix = input.isPractice ? ' (Practice)' : '';

  return [
    `Sinspot #${input.issueNumber} · ${input.productName}${practiceSuffix}`,
    `${grid} ${foundCount}/${input.sinCount} · ${formatElapsedMmSs(elapsedMs)} · ${strikeWord}`,
  ].join('\n');
}

/**
 * Build a spoiler-free shareable text summary matching the proof tiles and round outcome.
 */
export function buildLiveShareText(
  puzzle: PublicPuzzlePayload,
  round: RoundSnapshot,
  revealedSins: readonly RevealSin[],
  isPractice: boolean,
  elapsedMsOverride?: number,
): string {
  return formatSinspotShareCard({
    issueNumber: puzzle.issueNumber,
    productName: puzzle.productName,
    sinCount: puzzle.sinCount,
    revealedSins,
    round,
    isPractice,
    elapsedMsOverride,
  });
}

/**
 * Resolve the canonical Reddit thread permalink for the currently loaded post.
 */
export function resolveCommentsPermalink(
  init: InitResponse,
  host: Pick<HostContextSnapshot, 'postId' | 'subredditName'>,
): string {
  if (init.postPermalink) {
    return init.postPermalink;
  }
  if (!init.isPractice && init.todayPost?.permalink) {
    return init.todayPost.permalink;
  }
  const sub = host.subredditName ?? 'sinspot_daily';
  const rawId = host.postId ?? (init.postId.startsWith('t3_') ? init.postId : '');
  if (rawId) {
    const id36 = rawId.replace(/^t3_/, '');
    return `https://www.reddit.com/r/${encodeURIComponent(sub)}/comments/${encodeURIComponent(id36)}/`;
  }
  return `https://www.reddit.com/r/${encodeURIComponent(sub)}/`;
}

/**
 * Submit a tapped scene element ID to `POST /api/tap` for server validation.
 */
export async function postTap(body: TapRequest): Promise<TapResponse> {
  return requestJson<TapResponse>('/api/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * End the active round (`give-up` or `complete`) on `POST /api/finish`.
 */
export async function postFinish(body: FinishRequest): Promise<FinishResponse> {
  return requestJson<FinishResponse>('/api/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * Request an unfound target hint from `POST /api/hint`.
 */
export async function postHint(body: HintRequest): Promise<HintResponse> {
  return requestJson<HintResponse>('/api/hint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * Subscribe the current Reddit player to the subreddit via `POST /api/subscribe`.
 */
export async function postSubscribe(): Promise<SubscribeResponse> {
  return requestJson<SubscribeResponse>('/api/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
}

/**
 * Cast the player's once-per-day worst-sin vote via `POST /api/vote`.
 */
export async function postVote(body: VoteRequest): Promise<VoteResponse> {
  return requestJson<VoteResponse>('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function postFocusVote(body: FocusVoteRequest): Promise<FocusVoteResponse> {
  return requestJson<FocusVoteResponse>('/api/focus-vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function postPeerPassDonate(
  body: PeerPassDonateRequest,
): Promise<PeerPassDonateResponse> {
  return requestJson<PeerPassDonateResponse>('/api/peer-pass/donate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function postPeerPassUse(body: PeerPassUseRequest): Promise<PeerPassUseResponse> {
  return requestJson<PeerPassUseResponse>('/api/peer-pass/use', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function fetchBlitzNext(excludeArchetype?: string): Promise<BlitzRoundDeal> {
  const qs = excludeArchetype ? `?exclude=${encodeURIComponent(excludeArchetype)}` : '';
  return requestJson<BlitzRoundDeal>(`/api/blitz/next${qs}`);
}

export async function postBlitzTap(body: BlitzTapRequest): Promise<BlitzTapResponse> {
  return requestJson<BlitzTapResponse>('/api/blitz/tap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
