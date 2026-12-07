import type {
  ApiErrorCode,
  ApiErrorResponse,
  ArchiveIssueSummary,
  ArchiveResponse,
  FinishRequest,
  FinishResponse,
  HintRequest,
  HintResponse,
  InitResponse,
  PublicPuzzlePayload,
  RevealSin,
  RoundSnapshot,
  RoundStatus,
  SubscribeResponse,
  TapRequest,
  TapResponse,
  VoteRequest,
  VoteResponse,
} from '../../shared/api';
import { getProductPalette, type ProductScene, type SceneNode } from '../../shared/scene';
import type { ArchiveIssueItem } from '../components/ArchiveModal';
import type {
  MockErrorNotice,
  MockScreenState,
  MockTapFeedback,
  SinAnswerItem,
} from '../fixtures/mockStates';
import type { HostContextSnapshot } from './host';
import { getOrCreateGuestToken } from './time';

export type ClientErrorCode = ApiErrorCode | 'NETWORK_ERROR';

/**
 * Structured error returned when `/api/*` fails or rejects a request.
 */
export class ApiClientError extends Error {
  readonly code: ClientErrorCode;
  readonly status: number;

  constructor(code: ClientErrorCode, status: number, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

export function isRoundCompletedStatus(status: RoundStatus): boolean {
  return status === 'clean-sweep' || status === 'struck-out' || status === 'gave-up';
}

export function isRoundActiveStatus(status: RoundStatus): boolean {
  return status === 'ready' || status === 'in-progress';
}

/**
 * Convert server `RoundStatus` to Phase B component `round.status`.
 */
export function mapRoundStatus(
  status: RoundStatus,
  treatReadyAsPlaying: boolean = false,
): MockScreenState['round']['status'] {
  switch (status) {
    case 'ready':
      return treatReadyAsPlaying ? 'playing' : 'idle';
    case 'in-progress':
      return 'playing';
    case 'clean-sweep':
      return 'clean-sweep';
    case 'struck-out':
      return 'out-of-strikes';
    case 'gave-up':
      return 'gave-up';
  }
}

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

function buildPremiseCopy(puzzle: PublicPuzzlePayload): string {
  const countWord = `${puzzle.sinCount} deliberate UX sin${puzzle.sinCount === 1 ? '' : 's'}`;
  if (puzzle.editionTag) {
    return `${puzzle.editionTag}: spot ${countWord} hiding in this ${puzzle.productName.toLowerCase()} screen.`;
  }
  return `Inspect this ${puzzle.productName.toLowerCase()} screen and tap all ${countWord}.`;
}

function formatFlairLabel(streak: number): string | null {
  if (streak >= 30) return '🔍 Month';
  if (streak >= 14) return '🔍 Fortnight';
  if (streak >= 7) return '🔍 Week streak';
  if (streak >= 3) return '🔍 Sharp eye';
  if (streak >= 1) return '🔍 Sinspoter';
  return null;
}

export interface ScreenStateMappingOptions {
  readonly surfaceMode: 'inline' | 'expanded';
  readonly treatReadyAsPlaying?: boolean | undefined;
  readonly elapsedMs?: number | undefined;
  readonly countdownUtc?: string | undefined;
  readonly hintAvailable?: boolean | undefined;
  readonly hintText?: string | undefined;
  readonly showCoachMark?: boolean | undefined;
  readonly showGiveUpConfirm?: boolean | undefined;
  readonly tapFeedback?: MockTapFeedback | undefined;
  readonly userVoteId?: string | null | undefined;
  readonly saved?: boolean | undefined;
}

/**
 * Map a server `InitResponse` snapshot into the Phase B `MockScreenState` prop shape.
 */
export function initResponseToScreenState(
  init: InitResponse,
  options: ScreenStateMappingOptions,
): MockScreenState {
  const palette = getProductPalette(init.puzzle.paletteId);
  const completed = isRoundCompletedStatus(init.round.status);

  const sins: SinAnswerItem[] = init.revealedSins.map((sin) => ({
    id: sin.id,
    level: sin.level,
    title: sin.title,
    spec: sin.spec,
    location: sin.location,
    reason: sin.reason,
    elementId: sin.targetId,
    found: sin.found,
    votes: init.community.votesBySin[sin.id] ?? 0,
  }));

  const resolvedSaved =
    options.saved ?? (init.isPractice ? true : init.user.authenticated && !init.user.unsavedGuestNotice);

  const resolvedHintText = options.hintText;

  return {
    id: options.surfaceMode === 'inline' ? 'start-fresh' : 'active-play',
    sectionRef: 'LIVE',
    label: init.puzzle.productName,
    description: buildPremiseCopy(init.puzzle),
    surfaceMode: options.surfaceMode,
    loading: false,
    isPractice: init.isPractice,
    puzzle: {
      day: init.puzzle.day,
      issueNumber: init.puzzle.issueNumber,
      issueCode: init.puzzle.issueCode,
      dateLabel: init.puzzle.shortDate,
      category: init.puzzle.category,
      archetypeId: init.puzzle.archetypeId,
      productName: init.puzzle.productName,
      premise: buildPremiseCopy(init.puzzle),
      sinCount: init.puzzle.sinCount,
      polarity: palette.polarity,
      ...(init.puzzle.editionTag ? { editionTag: init.puzzle.editionTag } : {}),
      builderName: 'sinspot',
    },
    user: {
      username: init.user.authenticated ? init.user.username : null,
      avatarUrl: init.user.authenticated ? (init.user.avatarUrl ?? null) : null,
      loggedIn: init.user.authenticated,
      streak: init.user.streak,
      bestStreak: init.user.bestStreak,
      plays: init.user.totalPlayed,
      flairLabel: init.user.authenticated
        ? (init.user.flairLabel ?? formatFlairLabel(init.user.streak))
        : null,
    },
    round: {
      status: mapRoundStatus(init.round.status, options.treatReadyAsPlaying),
      elapsedMs: options.elapsedMs ?? init.round.elapsedMs,
      strikes: init.round.strikes,
      maxStrikes: 3,
      hintAvailable: !init.round.hintUsed && Boolean(options.hintAvailable),
      ...(resolvedHintText ? { hintText: resolvedHintText } : {}),
      showCoachMark: !completed && Boolean(options.showCoachMark),
      showGiveUpConfirm: !completed && Boolean(options.showGiveUpConfirm),
      countdownUtc: options.countdownUtc ?? init.countdownUtc,
      saved: resolvedSaved,
    },
    sins,
    ...(options.tapFeedback && !completed ? { tapFeedback: options.tapFeedback } : {}),
    community: {
      plays: init.community.plays,
      avgFound: init.community.avgFound,
      ...(init.community.winRate !== undefined ? { winRate: init.community.winRate } : {}),
      totalSins: init.puzzle.sinCount,
      mostMissedTitle: init.community.mostMissedTitle,
      mostMissedPct: init.community.mostMissedPct,
      leaders: init.community.leaders.map((entry) => ({
        rank: entry.rank,
        username: entry.username,
        timeMs: entry.elapsedMs,
        ...(entry.isCurrentUser ? { isCurrentUser: true } : {}),
      })),
      userVoteId:
        options.userVoteId !== undefined ? options.userVoteId : init.community.userVoteId,
    },
    tomorrowHook: init.tomorrowHook,
  };
}

/**
 * Convert server archive summaries into `ArchiveModal` list items.
 */
export function archiveSummaryToItems(
  archive: readonly ArchiveIssueSummary[],
): ArchiveIssueItem[] {
  return archive.map((item) => ({
    day: item.day,
    issueCode: item.issueCode,
    dateLabel: item.dateLabel,
    category: item.category,
    productName: item.productName,
    sinCount: item.sinCount,
    isToday: item.isToday,
    ...(item.editionTag ? { editionTag: item.editionTag } : {}),
    completed: item.completed,
    ...(item.foundCount !== undefined ? { foundCount: item.foundCount } : {}),
  }));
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

export type TodayNavigationAction =
  | { readonly kind: 'permalink'; readonly url: string }
  | { readonly kind: 'reload'; readonly day: number };

/**
 * Decide whether `"Play today’s issue"` should navigate to today's dedicated Reddit post
 * permalink (when inside Devvit viewing an older post) or reload today's issue inline.
 */
export function resolveTodayNavigationTarget(
  init: InitResponse,
  inDevvitHost: boolean,
): TodayNavigationAction {
  if (
    inDevvitHost &&
    init.todayPost &&
    init.todayPost.permalink &&
    init.postId !== init.todayPost.postId
  ) {
    return { kind: 'permalink', url: init.todayPost.permalink };
  }
  return { kind: 'reload', day: init.todayDay };
}

/**
 * Convert a fetch/API exception into a paper-styled `MockErrorNotice`.
 */
export function toMockErrorNotice(
  err: unknown,
  options?: { hasCustomDay?: boolean; subredditName?: string | null | undefined },
): MockErrorNotice {
  const subLabel = `Open r/${options?.subredditName || 'sinspot_daily'}`;
  if (err instanceof ApiClientError) {
    if (err.code === 'INVALID_DAY') {
      return {
        code: 'missing-post',
        title: 'Issue sheet missing from archive',
        message: err.message,
        actionLabel: 'Load today’s issue',
        secondaryLabel: subLabel,
      };
    }
    return {
      code: 'network',
      title: 'Press desk unavailable',
      message: err.message,
      actionLabel: 'Retry',
      secondaryLabel: options?.hasCustomDay ? 'Load today’s issue' : subLabel,
    };
  }
  return {
    code: 'network',
    title: 'Couldn’t reach the server',
    message: 'Check your connection and retry loading today’s issue.',
    actionLabel: 'Retry',
    secondaryLabel: options?.hasCustomDay ? 'Load today’s issue' : subLabel,
  };
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!headers.has('X-Sinspot-Guest')) {
    headers.set('X-Sinspot-Guest', getOrCreateGuestToken());
  }

  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch (cause) {
    const message =
      cause instanceof Error && cause.message
        ? cause.message
        : 'Network request failed while contacting the game server.';
    throw new ApiClientError('NETWORK_ERROR', 0, message);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON upstream error response
  }

  if (!response.ok) {
    const errBody =
      payload && typeof payload === 'object' ? (payload as Partial<ApiErrorResponse>) : null;
    const code: ClientErrorCode =
      errBody && typeof errBody.code === 'string'
        ? (errBody.code as ApiErrorCode)
        : 'INTERNAL';
    const message =
      errBody && typeof errBody.message === 'string' && errBody.message
        ? errBody.message
        : `Server returned status ${response.status}.`;
    throw new ApiClientError(code, response.status, message);
  }

  if (!payload || typeof payload !== 'object') {
    throw new ApiClientError('INTERNAL', response.status, 'Malformed response from server.');
  }

  return payload as T;
}

/**
 * Load initial puzzle, round progress, player summary, and archive list from `GET /api/init`.
 */
export async function fetchInit(params?: {
  day?: number | undefined;
  practice?: boolean | undefined;
  signal?: AbortSignal | undefined;
}): Promise<InitResponse> {
  const query = new URLSearchParams();
  if (typeof params?.day === 'number' && Number.isInteger(params.day) && params.day >= 0) {
    query.set('day', String(params.day));
  }
  if (params?.practice !== undefined) {
    query.set('practice', params.practice ? 'true' : 'false');
  }
  const suffix = query.toString();
  const url = suffix ? `/api/init?${suffix}` : '/api/init';
  return requestJson<InitResponse>(url, params?.signal ? { signal: params.signal } : undefined);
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

/**
 * Load up to 14 published issues (`#1..today`) with per-issue completion state from `GET /api/archive`.
 */
export async function fetchArchive(signal?: AbortSignal): Promise<ArchiveResponse> {
  return requestJson<ArchiveResponse>('/api/archive', signal ? { signal } : undefined);
}
