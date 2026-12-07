import type {
  ApiErrorCode,
  ArchiveIssueSummary,
  ArchiveResponse,
  CommunitySummary,
  FinishRequest,
  FinishResponse,
  HintRequest,
  HintResponse,
  InitResponse,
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
  MAX_STRIKES,
} from '../../shared/config';
import {
  clampDayIndex,
  formatCountdownUtc,
  issueCodeOf,
  msUntilNextReset,
  shortDateOf,
  weekdayOf,
} from '../../shared/day';
import type { ProductScene, SceneNode, ScreenNode } from '../../shared/scene';
import {
  archetypeForDay,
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
  applyTap,
  createInitialSession,
  isTerminalStatus,
  toRoundSnapshot,
} from './session';
import {
  castWorstSinVote,
  computeCommunitySummary,
  persistRoundCompletion,
} from './stats';
import {
  loadPostIdForDay,
  loadPostMetaById,
  loadSession,
  loadUserRecord,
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
  if ('location' in cloned) {
    delete cloned.location;
  }
  if ('children' in cloned && Array.isArray(cloned.children)) {
    cloned.children = cloned.children.map(stripLocationFromNode);
  }
  return cloned;
}

/**
 * Strip server-only structural hints (`location`) before sending scene AST to client.
 * Visual rendering tokens (`sinFlags`, `role`, opaque `id`) remain intact for SceneView.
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
    unsavedGuestNotice: false,
    showLoginPrompt: false,
  };
}

async function buildUserSummary(
  kv: Kv,
  actor: ResolvedActor,
  overrideRecord?: StoredUserRecord | null,
): Promise<UserSummary> {
  if (!actor.authenticated || !actor.userId) {
    return userRecordToSummary(actor, null);
  }
  if (overrideRecord) {
    return userRecordToSummary(actor, overrideRecord);
  }
  try {
    const rec = await loadUserRecord(kv, actor.userId);
    return userRecordToSummary(actor, rec);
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
): Promise<CommunitySummary> {
  return computeCommunitySummary(kv, puzzle, actor.persistActorId, {
    redditApi,
    currentUserId: actor.userId,
    currentUsername: actor.authenticated ? actor.username : null,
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
  const puzzle = puzzleForDay(targetDay);

  const loadedSession = actor.persistActorId
    ? await loadSession(deps.kv, actor.persistActorId, targetDay, isPractice)
    : null;
  const session = loadedSession ?? createInitialSession(targetDay);

  const [user, community, archive, todayPost] = await Promise.all([
    buildUserSummary(deps.kv, actor),
    buildCommunitySummary(deps.kv, deps.reddit, puzzle, actor),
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
  const puzzle = puzzleForDay(req.day);

  const existing = actor.persistActorId
    ? await loadSession(deps.kv, actor.persistActorId, req.day, isPractice)
    : null;
  const current = existing ?? createInitialSession(req.day);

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
    buildUserSummary(deps.kv, responseActor, updatedRecord),
    buildCommunitySummary(deps.kv, deps.reddit, puzzle, responseActor),
  ]);

  const completed = isTerminalStatus(transition.session.status);
  const revealHitSin = transition.sin ? toRevealSin(transition.sin, true) : null;
  const decoyHint =
    transition.outcome === 'miss'
      ? buildDecoyHint(req.targetId, puzzle, req.nodeLabel)
      : null;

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
  const puzzle = puzzleForDay(req.day);

  const existing = actor.persistActorId
    ? await loadSession(deps.kv, actor.persistActorId, req.day, isPractice)
    : null;
  const current = existing ?? createInitialSession(req.day);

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
    buildUserSummary(deps.kv, actor, updatedRecord),
    buildCommunitySummary(deps.kv, deps.reddit, puzzle, actor),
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
  const puzzle = puzzleForDay(req.day);

  const existing = actor.persistActorId
    ? await loadSession(deps.kv, actor.persistActorId, req.day, isPractice)
    : null;
  const current = existing ?? createInitialSession(req.day);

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
  const puzzle = puzzleForDay(req.day);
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

export { MAX_STRIKES };
