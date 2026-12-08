import type {
  ApiErrorCode,
  ArchiveIssueSummary,
  ArchiveResponse,
  BlitzRoundDeal,
  BlitzTapResponse,
  CommunitySummary,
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
  SubscribeResponse,
  TapRequest,
  TapResponse,
  TodayPostLink,
  UserSummary,
  VoteRequest,
  VoteResponse,
} from '../../shared/api';
import {
  ARCHIVE_LIMIT,
  BLITZ_MAX_STRIKES,
  MAX_STRIKES,
  MIN_CROWD_FOCUS_DAY,
  STRICT_AUDIT_MAX_STRIKES,
  type CrowdFocusId,
} from '../../shared/config';
import {
  clampDayIndex,
  formatCountdownUtc,
  issueCodeOf,
  msUntilNextReset,
  shortDateOf,
  weekdayOf,
} from '../../shared/day';
import {
  SIN_FLAG_TO_FX,
  type ProductScene,
  type SceneFxCode,
  type SceneNode,
  type ScreenNode,
} from '../../shared/scene';
import { ARCHETYPES } from '../content/archetypes/index';
import {
  archetypeForDay,
  generateBlitzPuzzle,
  puzzleForDay,
  type GeneratedPuzzle,
  type GeneratedSin,
} from './generator';
import { normalizeRedditPermalink, resolveEffectiveTodayDay } from './post';
import { flairForStreak, syncStreakFlairSilent } from './flair';
import type { RedditApi } from './reddit';
import {
  applyFinish,
  applyHint,
  applyPeerPassHint,
  applyTap,
  createInitialSession,
  isTerminalStatus,
  resolveAncestorSinHit,
  toRoundSnapshot,
} from './session';
import {
  castCrowdFocusVote,
  castWorstSinVote,
  computeCommunitySummary,
  consumePeerPassFromPool,
  donatePeerPassToPool,
  persistRoundCompletion,
  resolveActiveCrowdFocusForDay,
} from './stats';
import {
  loadInstallSalt,
  loadPostIdForDay,
  loadPostMetaById,
  loadSession,
  loadUserRecord,
  REDIS_KEYS,
  savePostMeta,
  saveSession,
  saveUserRecord,
  type Kv,
  type StoredSession,
  type StoredUserRecord,
} from './store';

export interface RouteErrorResult {
  readonly ok: false;
  readonly status: 400 | 401 | 409 | 503;
  readonly code: ApiErrorCode;
  readonly message: string;
}

export interface RouteSuccessResult<T> {
  readonly ok: true;
  readonly data: T;
}

export type ServiceResult<T> = RouteSuccessResult<T> | RouteErrorResult;

interface ResolvedActor {
  readonly authenticated: boolean;
  readonly persistActorId: string | null;
  readonly userId: string | null;
  readonly username: string;
  readonly displayName: string;
  readonly avatarSeed: string;
  readonly avatarUrl: string | null;
  readonly unsavedGuestNotice: boolean;
}

function stripLocationFromNode(node: SceneNode): SceneNode {
  const cloned = structuredClone(node);
  if (Array.isArray(cloned.sinFlags) && cloned.sinFlags.length > 0) {
    const fxCodes: SceneFxCode[] = [];
    for (const flag of cloned.sinFlags) {
      const code = SIN_FLAG_TO_FX[flag];
      if (code && !fxCodes.includes(code)) {
        fxCodes.push(code);
      }
    }
    if (fxCodes.length > 0) {
      cloned.fx = fxCodes;
    }
  }
  if ('sinFlags' in cloned) {
    delete cloned.sinFlags;
  }
  if ('location' in cloned) {
    delete cloned.location;
  }
  if ('children' in cloned && Array.isArray(cloned.children)) {
    cloned.children = cloned.children.map(stripLocationFromNode);
  }
  return cloned;
}

/**
 * Strip server-only hints (`location` and raw `sinFlags`) before sending scene AST to client.
 * Neutral visual tokens (`fx`, `role`, opaque `id`) remain intact for SceneView.
 */
export function toPublicScene(scene: ProductScene): ProductScene {
  return {
    archetypeId: scene.archetypeId,
    productName: scene.productName,
    category: scene.category,
    paletteId: scene.paletteId,
    root: stripLocationFromNode(scene.root) as ScreenNode,
  };
}

async function resolveDayPuzzleAndRules(
  kv: Kv,
  day: number,
  isPractice = false,
): Promise<{ readonly puzzle: GeneratedPuzzle; readonly maxStrikes: number }> {
  if (day < MIN_CROWD_FOCUS_DAY) {
    return { puzzle: puzzleForDay(day), maxStrikes: MAX_STRIKES };
  }
  const [salt, activeFocus] = await Promise.all([
    loadInstallSalt(kv),
    resolveActiveCrowdFocusForDay(kv, day),
  ]);
  const focusMode = activeFocus?.id ?? null;
  const puzzle = puzzleForDay(day, {
    ...(salt ? { salt } : {}),
    ...(focusMode ? { focusMode } : {}),
  });
  const maxStrikes =
    !isPractice && focusMode === 'strict-two-strikes'
      ? STRICT_AUDIT_MAX_STRIKES
      : MAX_STRIKES;
  return { puzzle, maxStrikes };
}

async function resolvePuzzleForDay(kv: Kv, day: number): Promise<GeneratedPuzzle> {
  const { puzzle } = await resolveDayPuzzleAndRules(kv, day, true);
  return puzzle;
}

export function toPublicPuzzlePayload(puzzle: GeneratedPuzzle): PublicPuzzlePayload {
  return {
    day: puzzle.day,
    issueNumber: puzzle.issueNumber,
    issueCode: puzzle.issueCode,
    shortDate: puzzle.shortDate,
    dateLabel: puzzle.dateLabel,
    weekday: puzzle.weekday,
    editionTag: puzzle.editionTag,
    archetypeId: puzzle.archetypeId,
    category: puzzle.category,
    productName: puzzle.productName,
    paletteId: puzzle.paletteId,
    sinCount: puzzle.sinCount,
    tierMix: puzzle.tierMix,
    scene: toPublicScene(puzzle.scene),
  };
}

export function toRevealSin(sin: GeneratedSin, found: boolean): RevealSin {
  return {
    id: sin.id,
    targetId: sin.targetId,
    level: sin.level,
    title: sin.title,
    spec: sin.spec,
    location: sin.location,
    reason: sin.reason,
    found,
  };
}

/**
 * Strict spoiler-guard: returns ONLY found sins while the round is still active;
 * returns all sins (with `found` status) only once the round reaches a terminal state.
 */
export function buildRevealedSins(
  puzzle: GeneratedPuzzle,
  session: StoredSession,
): RevealSin[] {
  const foundSet = new Set(session.foundSinIds);
  if (isTerminalStatus(session.status)) {
    return puzzle.sins.map((sin) => toRevealSin(sin, foundSet.has(sin.id)));
  }
  return puzzle.sins
    .filter((sin) => foundSet.has(sin.id))
    .map((sin) => toRevealSin(sin, true));
}

function findNodeLabelInScene(root: ScreenNode, targetId: string): string | null {
  const queue: SceneNode[] = [root];
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (node.id === targetId) {
      switch (node.type) {
        case 'text':
          return node.text;
        case 'button':
        case 'chip':
        case 'toggle':
          return node.label;
        case 'input':
          return node.label ?? node.placeholder ?? node.value;
        case 'icon':
          return node.label ?? node.name;
        case 'image':
          return node.caption ?? 'artwork';
        case 'progress':
          return node.label ?? 'progress indicator';
        default:
          return null;
      }
    }
    if ('children' in node && Array.isArray(node.children)) {
      queue.push(...node.children);
    }
  }
  return null;
}

export function buildDecoyHint(
  targetId: string,
  puzzle: GeneratedPuzzle,
  clientLabel?: string,
): string {
  const rawLabel =
    (clientLabel && clientLabel.trim().length > 0 ? clientLabel.trim() : null) ??
    findNodeLabelInScene(puzzle.scene.root, targetId);
  if (rawLabel) {
    const clipped = rawLabel.length > 32 ? `${rawLabel.slice(0, 31)}…` : rawLabel;
    return `"${clipped}" passes layout, contrast, and spacing checks cleanly.`;
  }
  return 'That element passes contrast, alignment, and target-size checks.';
}

function sanitizeGuestToken(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return /^[A-Za-z0-9_-]{8,48}$/.test(trimmed) ? trimmed : null;
}

async function resolveActor(
  redditApi: RedditApi,
  guestToken?: string,
  options?: { readonly includeAvatar?: boolean },
): Promise<ResolvedActor> {
  const ctx = redditApi.getContext();
  if (ctx.userId) {
    const resolvedUsername =
      (await redditApi.getCurrentUsername()) ?? ctx.username ?? 'auditor';
    let avatarUrl: string | null = ctx.snoovatar ?? null;
    if (!avatarUrl && options?.includeAvatar) {
      try {
        avatarUrl = await redditApi.getSnoovatarUrl(resolvedUsername);
      } catch {
        avatarUrl = null;
      }
    }
    return {
      authenticated: true,
      persistActorId: ctx.userId,
      userId: ctx.userId,
      username: resolvedUsername,
      displayName: `u/${resolvedUsername}`,
      avatarSeed: resolvedUsername,
      avatarUrl,
      unsavedGuestNotice: false,
    };
  }

  const cleanGuest = sanitizeGuestToken(guestToken);
  const anonKey = ctx.loid
    ? `loid:${ctx.loid}`
    : cleanGuest
      ? `guest:${cleanGuest}`
      : null;

  return {
    authenticated: false,
    persistActorId: anonKey,
    userId: null,
    username: 'guest',
    displayName: 'Guest Auditor',
    avatarSeed: ctx.loid ?? cleanGuest ?? 'guest',
    avatarUrl: null,
    unsavedGuestNotice: true,
  };
}

async function resolveTodayDay(redditApi: RedditApi, nowMs: number): Promise<number> {
  return resolveEffectiveTodayDay(redditApi, nowMs);
}

function userRecordToSummary(
  actor: ResolvedActor,
  rec: StoredUserRecord | null,
  todayDay?: number,
): UserSummary {
  if (!actor.authenticated || !actor.userId || !rec) {
    return {
      authenticated: false,
      username: actor.username,
      displayName: actor.displayName,
      avatarSeed: actor.avatarSeed,
      avatarUrl: null,
      flairLabel: null,
      streak: 0,
      bestStreak: 0,
      lastDay: null,
      totalPlayed: 0,
      totalSweeps: 0,
      subscribed: false,
      unsavedGuestNotice: true,
      showLoginPrompt: true,
    };
  }
  const shields = rec.streakShields ?? 0;
  const stamps = rec.unlockedArchetypes ?? [];
  const shieldSaved = Boolean(todayDay !== undefined && rec.shieldSavedDay === todayDay);
  const blitzBest = rec.blitzBest ?? 0;

  return {
    authenticated: true,
    username: actor.username,
    displayName: actor.displayName,
    avatarSeed: actor.avatarSeed,
    avatarUrl: actor.avatarUrl,
    flairLabel: flairForStreak(rec.streak),
    streak: rec.streak,
    bestStreak: rec.bestStreak,
    lastDay: rec.lastDay,
    totalPlayed: rec.plays,
    totalSweeps: rec.sweeps,
    subscribed: rec.subscribed,
    ...(rec.followOpened && !rec.subscribed ? { followOpened: true } : {}),
    unsavedGuestNotice: false,
    showLoginPrompt: false,
    ...(shields > 0 ? { streakShields: shields } : {}),
    ...(shieldSaved ? { shieldSavedNotice: true } : {}),
    ...(stamps.length > 0 ? { unlockedArchetypes: stamps } : {}),
    ...(blitzBest > 0 ? { blitzBest } : {}),
  };
}

async function buildUserSummary(
  kv: Kv,
  actor: ResolvedActor,
  overrideRecord?: StoredUserRecord | null,
  todayDay?: number,
): Promise<UserSummary> {
  if (!actor.authenticated || !actor.userId) {
    return userRecordToSummary(actor, null, todayDay);
  }
  if (overrideRecord) {
    return userRecordToSummary(actor, overrideRecord, todayDay);
  }
  try {
    const rec = await loadUserRecord(kv, actor.userId);
    return userRecordToSummary(actor, rec, todayDay);
  } catch (error) {
    console.error('[validate] Failed to load user record:', error);
    return {
      authenticated: true,
      username: actor.username,
      displayName: actor.displayName,
      avatarSeed: actor.avatarSeed,
      avatarUrl: actor.avatarUrl,
      flairLabel: null,
      streak: 0,
      bestStreak: 0,
      lastDay: null,
      totalPlayed: 0,
      totalSweeps: 0,
      subscribed: false,
      unsavedGuestNotice: false,
      showLoginPrompt: false,
    };
  }
}

async function buildCommunitySummary(
  kv: Kv,
  redditApi: RedditApi,
  puzzle: GeneratedPuzzle,
  actor: ResolvedActor,
  practiceFallbackDay?: number,
): Promise<CommunitySummary> {
  return computeCommunitySummary(kv, puzzle, actor.persistActorId, {
    redditApi,
    currentUserId: actor.userId,
    currentUsername: actor.authenticated ? actor.username : null,
    practiceFallbackDay,
  });
}

async function buildArchiveList(
  kv: Kv,
  actor: ResolvedActor,
  todayDay: number,
): Promise<ArchiveIssueSummary[]> {
  const count = Math.min(ARCHIVE_LIMIT, todayDay + 1);
  const days = Array.from({ length: count }, (_, offset) => todayDay - offset);

  return Promise.all(
    days.map(async (d): Promise<ArchiveIssueSummary> => {
      const arch = archetypeForDay(d);
      const curve = weekdayOf(d);
      let existing = actor.persistActorId
        ? await loadSession(kv, actor.persistActorId, d, d !== todayDay)
        : null;
      if (!existing && actor.persistActorId && d !== todayDay) {
        existing = await loadSession(kv, actor.persistActorId, d, false);
      }

      return {
        day: d,
        issueCode: issueCodeOf(d),
        dateLabel: shortDateOf(d),
        category: arch.category,
        productName: arch.productName,
        sinCount: curve.sinCount,
        editionTag: curve.editionTag,
        isToday: d === todayDay,
        completed: existing ? isTerminalStatus(existing.status) : false,
        foundCount: existing ? existing.foundSinIds.length : undefined,
      };
    }),
  );
}

export function validateDayNumber(
  rawDay: unknown,
  todayDay: number,
): ServiceResult<number> {
  if (
    typeof rawDay !== 'number' ||
    !Number.isInteger(rawDay) ||
    rawDay < 0 ||
    rawDay > todayDay
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DAY',
      message: `Day must be an integer between 0 and ${todayDay}.`,
    };
  }
  return { ok: true, data: rawDay };
}

export function parseTapPayload(
  body: unknown,
  todayDay: number,
): ServiceResult<TapRequest> {
  if (!body || typeof body !== 'object') {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Request body must be a JSON object.',
    };
  }
  const obj = body as Record<string, unknown>;
  const dayRes = validateDayNumber(obj.day, todayDay);
  if (!dayRes.ok) return dayRes;

  if (typeof obj.targetId !== 'string' || obj.targetId.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'targetId must be a non-empty string.',
    };
  }

  const elapsedMs =
    typeof obj.elapsedMs === 'number' && Number.isFinite(obj.elapsedMs)
      ? obj.elapsedMs
      : 0;
  const nodeLabel =
    typeof obj.nodeLabel === 'string' ? obj.nodeLabel.slice(0, 80) : undefined;
  const practice = obj.practice === true;

  return {
    ok: true,
    data: {
      day: dayRes.data,
      targetId: obj.targetId.trim(),
      nodeLabel,
      elapsedMs,
      practice,
    },
  };
}

export function parseFinishPayload(
  body: unknown,
  todayDay: number,
): ServiceResult<FinishRequest> {
  if (!body || typeof body !== 'object') {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Request body must be a JSON object.',
    };
  }
  const obj = body as Record<string, unknown>;
  const dayRes = validateDayNumber(obj.day, todayDay);
  if (!dayRes.ok) return dayRes;

  if (obj.reason !== 'give-up' && obj.reason !== 'complete') {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: "reason must be 'give-up' or 'complete'.",
    };
  }

  const elapsedMs =
    typeof obj.elapsedMs === 'number' && Number.isFinite(obj.elapsedMs)
      ? obj.elapsedMs
      : 0;

  return {
    ok: true,
    data: {
      day: dayRes.data,
      reason: obj.reason,
      elapsedMs,
      practice: obj.practice === true,
    },
  };
}

export function parseHintPayload(
  body: unknown,
  todayDay: number,
): ServiceResult<HintRequest> {
  if (!body || typeof body !== 'object') {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Request body must be a JSON object.',
    };
  }
  const obj = body as Record<string, unknown>;
  const dayRes = validateDayNumber(obj.day, todayDay);
  if (!dayRes.ok) return dayRes;

  return {
    ok: true,
    data: {
      day: dayRes.data,
      practice: obj.practice === true,
    },
  };
}

export function parseVotePayload(
  body: unknown,
  todayDay: number,
): ServiceResult<VoteRequest> {
  if (!body || typeof body !== 'object') {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Request body must be a JSON object.',
    };
  }
  const obj = body as Record<string, unknown>;
  const dayRes = validateDayNumber(obj.day, todayDay);
  if (!dayRes.ok) return dayRes;

  if (typeof obj.sinId !== 'string' || !obj.sinId.trim()) {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'sinId must be a non-empty string.',
    };
  }

  return {
    ok: true,
    data: {
      day: dayRes.data,
      sinId: obj.sinId.trim(),
    },
  };
}

async function resolveTodayPostLink(
  kv: Kv,
  redditApi: RedditApi,
  todayDay: number,
  currentPostId: string | null,
  currentPostDataDay: number | null,
  subredditName: string,
  nowMs: number,
): Promise<TodayPostLink | null> {
  const todayPostId = await loadPostIdForDay(kv, todayDay);

  if (!todayPostId && currentPostId && currentPostDataDay === todayDay) {
    const rawPermalink = await redditApi.getPostPermalink(currentPostId);
    const normalized = normalizeRedditPermalink(rawPermalink, subredditName, currentPostId);
    try {
      await savePostMeta(kv, {
        day: todayDay,
        postId: currentPostId,
        permalink: normalized,
        createdAtMs: nowMs,
      });
    } catch (error) {
      console.error('[validate] Failed to cache today post meta:', error);
    }
    return {
      day: todayDay,
      postId: currentPostId,
      permalink: normalized,
    };
  }

  if (!todayPostId) return null;

  const cached = await loadPostMetaById(kv, todayPostId);
  if (cached && cached.permalink) {
    return {
      day: todayDay,
      postId: todayPostId,
      permalink: cached.permalink,
    };
  }

  const rawPermalink = await redditApi.getPostPermalink(todayPostId);
  const normalized = normalizeRedditPermalink(rawPermalink, subredditName, todayPostId);
  try {
    await savePostMeta(kv, {
      day: todayDay,
      postId: todayPostId,
      permalink: normalized,
      createdAtMs: nowMs,
    });
  } catch (error) {
    console.error('[validate] Failed to backfill today post meta:', error);
  }

  return {
    day: todayDay,
    postId: todayPostId,
    permalink: normalized,
  };
}

export async function handleInit(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  options?: {
    readonly queryDay?: string | undefined;
    readonly queryPractice?: string | undefined;
    readonly guestToken?: string | undefined;
  },
  nowMs: number = Date.now(),
): Promise<ServiceResult<InitResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const ctx = deps.reddit.getContext();

  const postMetaForCurrentId = ctx.postId
    ? await loadPostMetaById(deps.kv, ctx.postId)
    : null;
  const storedPostMeta =
    ctx.postDataDay === null ? postMetaForCurrentId : null;

  let targetDay =
    ctx.postDataDay !== null
      ? clampDayIndex(ctx.postDataDay)
      : storedPostMeta
        ? clampDayIndex(storedPostMeta.day)
        : todayDay;

  if (targetDay > todayDay) {
    targetDay = todayDay;
  }

  if (options?.queryDay !== undefined && options.queryDay !== '') {
    const parsed = Number(options.queryDay);
    const valid = validateDayNumber(parsed, todayDay);
    if (!valid.ok) return valid;
    targetDay = valid.data;
  }

  const isPractice =
    options?.queryPractice === 'true' ||
    options?.queryPractice === '1' ||
    targetDay !== todayDay;

  const actor = await resolveActor(deps.reddit, options?.guestToken, { includeAvatar: true });
  const { puzzle, maxStrikes } = await resolveDayPuzzleAndRules(deps.kv, targetDay, isPractice);

  const loadedSession = actor.persistActorId
    ? await loadSession(deps.kv, actor.persistActorId, targetDay, isPractice)
    : null;
  const session = loadedSession ?? createInitialSession(targetDay, maxStrikes);

  const [user, community, archive, todayPost] = await Promise.all([
    buildUserSummary(deps.kv, actor, undefined, todayDay),
    buildCommunitySummary(
      deps.kv,
      deps.reddit,
      puzzle,
      actor,
      isPractice ? todayDay : undefined,
    ),
    buildArchiveList(deps.kv, actor, todayDay),
    resolveTodayPostLink(
      deps.kv,
      deps.reddit,
      todayDay,
      ctx.postId,
      ctx.postDataDay,
      ctx.subredditName,
      nowMs,
    ),
  ]);

  let postPermalink: string | null = null;
  if (postMetaForCurrentId?.permalink) {
    postPermalink = postMetaForCurrentId.permalink;
  } else if (todayPost && ctx.postId && todayPost.postId === ctx.postId) {
    postPermalink = todayPost.permalink;
  } else if (ctx.postId) {
    const raw = await deps.reddit.getPostPermalink(ctx.postId);
    postPermalink = normalizeRedditPermalink(raw, ctx.subredditName, ctx.postId);
  }

  const tomorrowCurve = weekdayOf(todayDay + 1);
  const tomorrowArch = archetypeForDay(todayDay + 1);
  const tomorrowCode = issueCodeOf(todayDay + 1);
  const tomorrowHook = tomorrowCurve.editionTag
    ? `Tomorrow · ${tomorrowCode} (${tomorrowCurve.editionTag}): ${tomorrowArch.productName}, ${tomorrowCurve.sinCount} sins · 00:00 UTC.`
    : `Tomorrow · ${tomorrowCode}: ${tomorrowArch.productName}, ${tomorrowCurve.sinCount} sins · 00:00 UTC.`;

  const msLeft = msUntilNextReset(nowMs);
  const coachTargetId =
    !isPractice && user.totalPlayed === 0 && session.status === 'ready'
      ? (puzzle.sins.find((s) => s.level === 'L1')?.targetId ?? null)
      : null;

  console.info(
    `[peer-pass] init day=${targetDay} today=${todayDay} practice=${isPractice} status=${session.status} strikes=${session.strikes}/${session.maxStrikes} pool=${community.peerPassPool ?? 0} peerUsed=${Boolean(session.peerPassUsed)}`,
  );

  return {
    ok: true,
    data: {
      type: 'init',
      postId: ctx.postId ?? `post_day_${targetDay}`,
      postPermalink,
      day: targetDay,
      todayDay,
      isPractice,
      todayPost,
      countdownUtc: formatCountdownUtc(msLeft),
      msUntilReset: msLeft,
      puzzle: toPublicPuzzlePayload(puzzle),
      round: toRoundSnapshot(session),
      revealedSins: buildRevealedSins(puzzle, session),
      user,
      community,
      archive,
      ...(coachTargetId ? { coachTargetId } : {}),
      tomorrowHook,
    },
  };
}

export async function handleTap(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  rawBody: unknown,
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<TapResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const parsed = parseTapPayload(rawBody, todayDay);
  if (!parsed.ok) return parsed;

  const req = parsed.data;
  const isPractice = Boolean(req.practice) || req.day !== todayDay;
  const actor = await resolveActor(deps.reddit, guestToken);
  const { puzzle, maxStrikes } = await resolveDayPuzzleAndRules(deps.kv, req.day, isPractice);

  const existing = actor.persistActorId
    ? await loadSession(deps.kv, actor.persistActorId, req.day, isPractice)
    : null;
  const current = existing ?? createInitialSession(req.day, maxStrikes);

  const transition = applyTap(current, puzzle, {
    targetId: req.targetId,
    elapsedMs: req.elapsedMs,
    nowMs,
  });

  if (transition.lockRejected) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'This round has already ended.',
    };
  }

  const completedNow =
    !isTerminalStatus(current.status) && isTerminalStatus(transition.session.status);

  let saved = true;
  let updatedRecord: StoredUserRecord | null = null;
  let responseActor = actor;
  if (completedNow) {
    const persistence = await persistRoundCompletion(deps.kv, {
      persistActorId: actor.persistActorId,
      userId: actor.userId,
      day: req.day,
      puzzle,
      session: transition.session,
      isPractice,
      nowMs,
    });
    saved = persistence.saved;
    updatedRecord = persistence.userRecord;
    if (!actor.avatarUrl && actor.authenticated) {
      try {
        const fetchedAvatar = await deps.reddit.getSnoovatarUrl(actor.username);
        if (fetchedAvatar) {
          responseActor = { ...actor, avatarUrl: fetchedAvatar };
        }
      } catch {
        // Safe fallback to initials avatar
      }
    }
    if (
      !isPractice &&
      actor.authenticated &&
      updatedRecord &&
      updatedRecord.lastDay === req.day &&
      updatedRecord.streak >= 1
    ) {
      await syncStreakFlairSilent({
        redditApi: deps.reddit,
        subredditName: deps.reddit.getContext().subredditName,
        username: actor.username,
        streak: updatedRecord.streak,
      });
    }
  } else if (actor.persistActorId) {
    try {
      await saveSession(deps.kv, actor.persistActorId, transition.session, isPractice);
    } catch (error) {
      console.error('[validate] Failed to save mid-round session:', error);
      saved = false;
    }
  } else {
    saved = false;
  }

  const [user, community] = await Promise.all([
    buildUserSummary(deps.kv, responseActor, updatedRecord, todayDay),
    buildCommunitySummary(
      deps.kv,
      deps.reddit,
      puzzle,
      responseActor,
      isPractice ? todayDay : undefined,
    ),
  ]);

  const completed = isTerminalStatus(transition.session.status);
  const revealHitSin = transition.sin ? toRevealSin(transition.sin, true) : null;
  const decoyHint =
    transition.outcome === 'miss'
      ? buildDecoyHint(req.targetId, puzzle, req.nodeLabel)
      : null;

  console.info(
    `[peer-pass] tap day=${req.day} today=${todayDay} practice=${isPractice} outcome=${transition.outcome} strikes=${transition.session.strikes}/${transition.session.maxStrikes} pool=${community.peerPassPool ?? 0} peerUsed=${Boolean(transition.session.peerPassUsed)}`,
  );

  return {
    ok: true,
    data: {
      type: 'tap',
      outcome: transition.outcome,
      targetId: transition.sin ? transition.sin.targetId : req.targetId,
      sin: revealHitSin,
      decoyHint,
      round: toRoundSnapshot(transition.session),
      completed,
      saved,
      revealedSins: buildRevealedSins(puzzle, transition.session),
      user,
      community,
    },
  };
}

export async function handleFinish(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  rawBody: unknown,
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<FinishResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const parsed = parseFinishPayload(rawBody, todayDay);
  if (!parsed.ok) return parsed;

  const req = parsed.data;
  const isPractice = Boolean(req.practice) || req.day !== todayDay;
  const actor = await resolveActor(deps.reddit, guestToken, { includeAvatar: true });
  const { puzzle, maxStrikes } = await resolveDayPuzzleAndRules(deps.kv, req.day, isPractice);

  const existing = actor.persistActorId
    ? await loadSession(deps.kv, actor.persistActorId, req.day, isPractice)
    : null;
  const current = existing ?? createInitialSession(req.day, maxStrikes);

  const transition = applyFinish(current, puzzle, {
    reason: req.reason,
    elapsedMs: req.elapsedMs,
    nowMs,
  });

  let saved = true;
  let updatedRecord: StoredUserRecord | null = null;
  if (transition.completedNow) {
    const persistence = await persistRoundCompletion(deps.kv, {
      persistActorId: actor.persistActorId,
      userId: actor.userId,
      day: req.day,
      puzzle,
      session: transition.session,
      isPractice,
      nowMs,
    });
    saved = persistence.saved;
    updatedRecord = persistence.userRecord;
    if (
      !isPractice &&
      actor.authenticated &&
      updatedRecord &&
      updatedRecord.lastDay === req.day &&
      updatedRecord.streak >= 1
    ) {
      await syncStreakFlairSilent({
        redditApi: deps.reddit,
        subredditName: deps.reddit.getContext().subredditName,
        username: actor.username,
        streak: updatedRecord.streak,
      });
    }
  }

  const [user, community] = await Promise.all([
    buildUserSummary(deps.kv, actor, updatedRecord, todayDay),
    buildCommunitySummary(
      deps.kv,
      deps.reddit,
      puzzle,
      actor,
      isPractice ? todayDay : undefined,
    ),
  ]);

  return {
    ok: true,
    data: {
      type: 'finish',
      round: toRoundSnapshot(transition.session),
      saved,
      revealedSins: buildRevealedSins(puzzle, transition.session),
      user,
      community,
    },
  };
}

export async function handleHint(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  rawBody: unknown,
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<HintResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const parsed = parseHintPayload(rawBody, todayDay);
  if (!parsed.ok) return parsed;

  const req = parsed.data;
  const isPractice = Boolean(req.practice) || req.day !== todayDay;
  const actor = await resolveActor(deps.reddit, guestToken);
  const { puzzle, maxStrikes } = await resolveDayPuzzleAndRules(deps.kv, req.day, isPractice);

  const existing = actor.persistActorId
    ? await loadSession(deps.kv, actor.persistActorId, req.day, isPractice)
    : null;
  const current = existing ?? createInitialSession(req.day, maxStrikes);

  if (isTerminalStatus(current.status)) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'Cannot request a hint after the round has finished.',
    };
  }

  const transition = applyHint(current, puzzle);
  if (actor.persistActorId && transition.session !== current) {
    try {
      await saveSession(deps.kv, actor.persistActorId, transition.session, isPractice);
    } catch (error) {
      console.error('[validate] Failed to save hint session state:', error);
    }
  }

  return {
    ok: true,
    data: {
      type: 'hint',
      targetId: transition.targetSin?.targetId ?? null,
      hintText: transition.targetSin?.hint ?? null,
      round: toRoundSnapshot(transition.session),
    },
  };
}

/**
 * Subscribe the current user to the subreddit, returning a safe subreddit URL fallback
 * when logged-out or when native subreddit subscription isn't permitted.
 */
export async function handleSubscribe(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  guestToken?: string,
): Promise<ServiceResult<SubscribeResponse>> {
  const actor = await resolveActor(deps.reddit, guestToken);
  const ctx = deps.reddit.getContext();
  const fallbackSubUrl = `https://www.reddit.com/r/${encodeURIComponent(ctx.subredditName)}/`;

  if (!actor.authenticated || !actor.userId) {
    return {
      ok: true,
      data: {
        type: 'subscribe',
        subscribed: false,
        fallbackUrl: fallbackSubUrl,
      },
    };
  }

  const subRes = await deps.reddit.subscribeCurrentSubreddit();
  if (subRes.subscribed) {
    try {
      const existing = await loadUserRecord(deps.kv, actor.userId);
      if (!existing.subscribed) {
        await saveUserRecord(deps.kv, actor.userId, { ...existing, subscribed: true });
      }
    } catch (error) {
      console.error('[subscribe] Failed to cache subscribed flag on user record:', error);
    }
    return {
      ok: true,
      data: {
        type: 'subscribe',
        subscribed: true,
      },
    };
  }

  try {
    const existing = await loadUserRecord(deps.kv, actor.userId);
    if (!existing.followOpened && !existing.subscribed) {
      await saveUserRecord(deps.kv, actor.userId, { ...existing, followOpened: true });
    }
  } catch (error) {
    console.error('[subscribe] Failed to cache followOpened flag on user record:', error);
  }

  return {
    ok: true,
    data: {
      type: 'subscribe',
      subscribed: false,
      fallbackUrl: subRes.fallbackUrl ?? fallbackSubUrl,
    },
  };
}

/**
 * Record the player's once-per-day worst-sin poll vote and return updated community tallies.
 */
export async function handleVote(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  rawBody: unknown,
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<VoteResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const parsed = parseVotePayload(rawBody, todayDay);
  if (!parsed.ok) return parsed;

  const req = parsed.data;
  const puzzle = await resolvePuzzleForDay(deps.kv, req.day);
  if (!puzzle.sins.some((sin) => sin.id === req.sinId)) {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Unknown sinId for the requested issue.',
    };
  }

  const actor = await resolveActor(deps.reddit, guestToken);
  if (!actor.persistActorId) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Sign in or use an active browser session to cast a vote.',
    };
  }

  try {
    const voteRes = await castWorstSinVote(deps.kv, {
      day: req.day,
      sinId: req.sinId,
      voterKey: actor.persistActorId,
    });

    return {
      ok: true,
      data: {
        type: 'vote',
        day: req.day,
        userVoteId: voteRes.userVoteId,
        votesBySin: voteRes.votesBySin,
        totalVotes: voteRes.totalVotes,
      },
    };
  } catch (error) {
    console.error('[validate] Failed to record worst-sin vote:', error);
    return {
      ok: false,
      status: 503,
      code: 'RATE_LIMITED',
      message: 'Voting storage is temporarily busy. Please try again shortly.',
    };
  }
}

/**
 * List up to `ARCHIVE_LIMIT` (14) published issues (#1..today) with player practice completion state.
 */
export async function handleArchive(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<ArchiveResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const actor = await resolveActor(deps.reddit, guestToken);
  const issues = await buildArchiveList(deps.kv, actor, todayDay);
  console.info(`[archive] list today=${todayDay} count=${issues.length}`);

  return {
    ok: true,
    data: {
      type: 'archive',
      todayDay,
      issues,
    },
  };
}

export function parseFocusVotePayload(
  body: unknown,
  todayDay: number,
): ServiceResult<FocusVoteRequest> {
  if (!body || typeof body !== 'object') {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Request body must be a JSON object.',
    };
  }
  const obj = body as Record<string, unknown>;
  const dayRes = validateDayNumber(obj.day, todayDay);
  if (!dayRes.ok) return dayRes;

  const focusId = typeof obj.focusId === 'string' ? obj.focusId.trim() : '';
  if (
    focusId !== 'typography-contrast' &&
    focusId !== 'targets-layout' &&
    focusId !== 'strict-two-strikes'
  ) {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Invalid Crowd Audit Focus modifier selection.',
    };
  }

  return {
    ok: true,
    data: {
      day: dayRes.data,
      focusId: focusId as CrowdFocusId,
    },
  };
}

/**
 * Record a 1-per-day Crowd Audit Focus vote shaping tomorrow's puzzle rules.
 */
export async function handleFocusVote(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  rawBody: unknown,
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<FocusVoteResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const parsed = parseFocusVotePayload(rawBody, todayDay);
  if (!parsed.ok) return parsed;

  const actor = await resolveActor(deps.reddit, guestToken);
  if (!actor.persistActorId) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Sign in or use an active browser session to shape tomorrow’s issue.',
    };
  }

  try {
    const tomorrowFocus = await castCrowdFocusVote(deps.kv, {
      day: parsed.data.day,
      focusId: parsed.data.focusId,
      voterKey: actor.persistActorId,
    });
    return {
      ok: true,
      data: {
        type: 'focus-vote',
        day: parsed.data.day,
        tomorrowFocus,
      },
    };
  } catch (error) {
    console.error('[validate] Failed to record focus vote:', error);
    return {
      ok: false,
      status: 503,
      code: 'RATE_LIMITED',
      message: 'Focus voting storage is temporarily busy.',
    };
  }
}

/**
 * Allow an authenticated player with a verified Clean Sweep to donate 1 Peer Pass into today's pool.
 */
export async function handlePeerPassDonate(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  rawBody: unknown,
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<PeerPassDonateResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const dayRaw =
    rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>).day : todayDay;
  const dayRes = validateDayNumber(dayRaw, todayDay);
  if (!dayRes.ok) return dayRes;

  const req: PeerPassDonateRequest = { day: dayRes.data };
  const actor = await resolveActor(deps.reddit, guestToken);
  if (!actor.authenticated || !actor.userId) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Sign in to Reddit to donate a Peer Pass.',
    };
  }

  const session = await loadSession(deps.kv, actor.userId, req.day, false);
  if (!session || session.status !== 'clean-sweep') {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'Earn a Clean Sweep on today’s daily issue first to donate a Peer Pass.',
    };
  }

  try {
    const result = await donatePeerPassToPool(deps.kv, deps.reddit, {
      day: req.day,
      userId: actor.userId,
      username: actor.username,
      nowMs,
    });
    console.info(
      `[peer-pass] donate day=${req.day} donatedNow=${result.donatedNow} pool=${result.peerPassPool}`,
    );
    return {
      ok: true,
      data: {
        type: 'peer-pass-donate',
        day: req.day,
        donatedNow: result.donatedNow,
        peerPassPool: result.peerPassPool,
        peerPassDonors: result.peerPassDonors,
        userDonatedPeerPass: true,
      },
    };
  } catch (error) {
    console.error('[validate] Failed to donate peer pass:', error);
    return {
      ok: false,
      status: 503,
      code: 'RATE_LIMITED',
      message: 'Peer Pass pool is temporarily busy.',
    };
  }
}

/**
 * Consume 1 Peer Pass from today's rescue pool for a player on final strike (or past idle hint).
 */
export async function handlePeerPassUse(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  rawBody: unknown,
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<PeerPassUseResponse>> {
  const todayDay = await resolveTodayDay(deps.reddit, nowMs);
  const parsed = parseHintPayload(rawBody, todayDay);
  if (!parsed.ok) return parsed;

  const req: PeerPassUseRequest = parsed.data;
  const isPractice = Boolean(req.practice) || req.day !== todayDay;
  const actor = await resolveActor(deps.reddit, guestToken);
  if (!actor.persistActorId) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Active player session required to use a Peer Pass.',
    };
  }

  const { puzzle, maxStrikes } = await resolveDayPuzzleAndRules(deps.kv, req.day, isPractice);
  const existing = await loadSession(deps.kv, actor.persistActorId, req.day, isPractice);
  const current = existing ?? createInitialSession(req.day, maxStrikes);

  if (isTerminalStatus(current.status)) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'Cannot use a Peer Pass after the round has ended.',
    };
  }
  if (current.peerPassUsed) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'You already used a Peer Pass rescue on this issue.',
    };
  }
  if (current.strikes < Math.max(1, current.maxStrikes - 1) && !current.hintUsed) {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Peer Pass rescue unlocks on your final strike or after using your idle hint.',
    };
  }

  const unfound =
    puzzle.sins.find(
      (s) => !current.foundSinIds.includes(s.id) && s.targetId !== current.hintedTargetId,
    ) ?? puzzle.sins.find((s) => !current.foundSinIds.includes(s.id));
  if (!unfound) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'All sins on this issue are already marked.',
    };
  }

  const rescue = await consumePeerPassFromPool(deps.kv, deps.reddit, {
    day: req.day,
    actorId: actor.persistActorId,
    currentUserId: actor.userId,
    currentUsername: actor.authenticated ? actor.username : null,
    practice: isPractice,
    fallbackDay: isPractice ? todayDay : undefined,
  });

  console.info(
    `[peer-pass] use day=${req.day} today=${todayDay} practice=${isPractice} ok=${rescue.ok} poolAfter=${rescue.peerPassPool}`,
  );

  if (!rescue.ok) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'No Peer Passes are currently waiting in today’s pool.',
    };
  }

  const transition = applyPeerPassHint(current, puzzle, rescue.donorUsername);
  if (!transition.targetSin) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'No remaining unfound sins.',
    };
  }

  try {
    await saveSession(deps.kv, actor.persistActorId, transition.session, isPractice);
  } catch (error) {
    console.error('[validate] Failed to save peer pass session:', error);
  }

  return {
    ok: true,
    data: {
      type: 'peer-pass-use',
      targetId: transition.targetSin.targetId,
      hintText: transition.targetSin.hint,
      donorUsername: rescue.donorUsername,
      round: toRoundSnapshot(transition.session),
      peerPassPool: rescue.peerPassPool,
    },
  };
}

/**
 * Deal a fresh randomized unscored Endless Audit Blitz screen (`GET /api/blitz/next`).
 */
export async function handleBlitzNext(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  options?: { readonly excludeArchetype?: string | undefined },
  nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<BlitzRoundDeal>> {
  const actor = await resolveActor(deps.reddit, guestToken);
  const candidateIndices = ARCHETYPES.map((a, idx) => ({ a, idx })).filter(
    (item) => item.a.archetypeId !== options?.excludeArchetype,
  );
  const pool = candidateIndices.length > 0 ? candidateIndices : ARCHETYPES.map((a, idx) => ({ a, idx }));
  const picked = pool[Math.floor(Math.random() * pool.length)]!;
  const paletteSlot: 0 | 1 = Math.random() < 0.5 ? 0 : 1;

  const token =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const puzzle = generateBlitzPuzzle(token, picked.idx, paletteSlot);

  try {
    await deps.kv.set(
      REDIS_KEYS.blitzRound(token),
      JSON.stringify({ archIdx: picked.idx, paletteSlot }),
      { ttlSeconds: 3600 },
    );
  } catch (error) {
    console.error('[validate] Failed to store blitz token:', error);
    return {
      ok: false,
      status: 503,
      code: 'RATE_LIMITED',
      message: 'Endless Blitz desk is temporarily busy.',
    };
  }

  let bestScore = 0;
  if (actor.authenticated && actor.userId) {
    try {
      const rec = await loadUserRecord(deps.kv, actor.userId);
      bestScore = rec.blitzBest ?? 0;
    } catch {
      bestScore = 0;
    }
  }

  return {
    ok: true,
    data: {
      type: 'blitz-next',
      token,
      puzzle: toPublicPuzzlePayload(puzzle),
      bestScore,
    },
  };
}

/**
 * Validate a tap inside an unscored Endless Audit Blitz round (`POST /api/blitz/tap`).
 */
export async function handleBlitzTap(
  deps: { readonly kv: Kv; readonly reddit: RedditApi },
  rawBody: unknown,
  _nowMs: number = Date.now(),
  guestToken?: string,
): Promise<ServiceResult<BlitzTapResponse>> {
  if (!rawBody || typeof rawBody !== 'object') {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Request body must be a JSON object.',
    };
  }
  const obj = rawBody as Record<string, unknown>;
  const token = typeof obj.token === 'string' ? obj.token.trim() : '';
  const targetId = typeof obj.targetId === 'string' ? obj.targetId.trim() : '';
  if (!token || !targetId) {
    return {
      ok: false,
      status: 400,
      code: 'BAD_REQUEST',
      message: 'token and targetId are required.',
    };
  }

  const rawSaved = await deps.kv.get(REDIS_KEYS.blitzRound(token));
  if (!rawSaved) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'Blitz screen expired. Deal a fresh screen to keep going.',
    };
  }

  let saved: { archIdx: number; paletteSlot: 0 | 1 };
  try {
    saved = JSON.parse(rawSaved) as { archIdx: number; paletteSlot: 0 | 1 };
  } catch {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'Invalid Blitz screen state.',
    };
  }

  const puzzle = generateBlitzPuzzle(token, saved.archIdx, saved.paletteSlot);
  const foundPrev = Array.isArray(obj.foundTargetIds)
    ? (obj.foundTargetIds.filter((x): x is string => typeof x === 'string'))
    : [];
  const prevStrikes =
    typeof obj.strikes === 'number' && Number.isFinite(obj.strikes) && obj.strikes >= 0
      ? Math.min(BLITZ_MAX_STRIKES, Math.floor(obj.strikes))
      : 0;
  const prevScore =
    typeof obj.score === 'number' && Number.isFinite(obj.score) && obj.score >= 0
      ? Math.floor(obj.score)
      : 0;

  if (prevStrikes >= BLITZ_MAX_STRIKES) {
    return {
      ok: false,
      status: 409,
      code: 'ROUND_LOCKED',
      message: 'This Blitz run has ended.',
    };
  }

  const matched = resolveAncestorSinHit(targetId, puzzle);
  let outcome: 'hit' | 'duplicate' | 'miss' = 'miss';
  let nextScore = prevScore;
  let nextStrikes = prevStrikes;
  let screenCompleted = false;
  let gameOver = false;
  let nextFoundTargets = foundPrev;

  if (matched) {
    if (foundPrev.includes(matched.targetId)) {
      outcome = 'duplicate';
    } else {
      outcome = 'hit';
      nextFoundTargets = [...foundPrev, matched.targetId];
      screenCompleted = nextFoundTargets.length >= puzzle.sinCount;
      nextScore = prevScore + 100 + (screenCompleted ? 50 : 0);
    }
  } else {
    nextStrikes = Math.min(BLITZ_MAX_STRIKES, prevStrikes + 1);
    gameOver = nextStrikes >= BLITZ_MAX_STRIKES;
  }

  const foundTargetSet = new Set(nextFoundTargets);
  const revealedSins: RevealSin[] =
    screenCompleted || gameOver
      ? puzzle.sins.map((s) => toRevealSin(s, foundTargetSet.has(s.targetId)))
      : puzzle.sins
          .filter((s) => foundTargetSet.has(s.targetId))
          .map((s) => toRevealSin(s, true));

  const actor = await resolveActor(deps.reddit, guestToken);
  let bestScore = nextScore;
  if (actor.authenticated && actor.userId) {
    try {
      const rec = await loadUserRecord(deps.kv, actor.userId);
      bestScore = Math.max(rec.blitzBest ?? 0, nextScore);
      if (bestScore > (rec.blitzBest ?? 0)) {
        await saveUserRecord(deps.kv, actor.userId, { ...rec, blitzBest: bestScore });
      }
    } catch {
      bestScore = nextScore;
    }
  }

  return {
    ok: true,
    data: {
      type: 'blitz-tap',
      outcome,
      targetId: matched ? matched.targetId : targetId,
      sin: matched ? toRevealSin(matched, true) : null,
      decoyHint: outcome === 'miss' ? buildDecoyHint(targetId, puzzle) : null,
      screenCompleted,
      gameOver,
      nextScore,
      nextStrikes,
      bestScore,
      revealedSins,
    },
  };
}

export { MAX_STRIKES };
