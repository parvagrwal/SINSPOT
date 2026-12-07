import { clampDayIndex, dayIndex, issueCodeOf, issueOf } from '../../shared/day';
import { archetypeForDay, puzzleForDay } from './generator';
import type { CreatedPost, RedditApi } from './reddit';
import {
  acquireDailyPostLock,
  clearPostForDay,
  loadPostMetaById,
  REDIS_KEYS,
  releaseDailyPostLock,
  savePostMeta,
  type Kv,
} from './store';

const SCREEN_DESIGN_PROMPTS: Readonly<Record<string, string>> = {
  'food-checkout':
    'In a real food-delivery checkout, which defect hurts user trust fastest — weak fee hierarchy, clipped CTA framing, or undersized edit controls?',
  'bank-transfer':
    'Money movement demands zero ambiguity. Which defect on this transfer sheet would make you hesitate before confirming?',
  'music-player':
    'Media controls live on muscle memory. Which flaw here would break eyes-free playback control first?',
  'shopping-cart':
    'Cart screens balance density and clarity. Which layout or pricing sin stood out most to you today?',
  'ride-summary':
    'Post-trip receipts get glanced at for three seconds. Which issue here hides critical fare or route context?',
  'streaming-episode':
    'Streaming pages juggle metadata and playback CTAs. Which visual sin felt sneakiest?',
  'fitness-summary':
    'Workout recaps rely on fast metric scanning. Which typographic or hierarchy sin slowed your eye down?',
  'boarding-pass':
    'At an airport gate, bad contrast or clipped actions cause real stress. Which defect here is the worst offender?',
  'calendar-event':
    'Scheduling details need airtight alignment and hierarchy. Which sin took you longest to spot?',
  'weather-dashboard':
    'Forecast cards pack several units on one screen. Which visual inconsistency broke the scan pattern?',
  'chat-thread':
    'Messaging UIs hide flaws inside familiar bubble rhythms. Did your eye catch the decoy or the real sin first?',
  'profile-settings':
    'Settings rows depend on consistent affordances and toggles. Which subtle inconsistency almost slipped past you?',
  'signup-form':
    'Account creation drops off fast when inputs fail UX basics. Which sin here hurts form completion most?',
  'transit-departures':
    'Live departure boards depend on scannable contrast and status cues. Which flaw is most dangerous to a rushing commuter?',
};

/**
 * Build a spoiler-free, screen-specific discussion prompt posted by the app on each daily post.
 * Never reveals injected sin answers and is never stored in Redis.
 */
export function buildDiscussionCommentText(day: number): string {
  const puzzle = puzzleForDay(day);
  const arch = archetypeForDay(day);
  const prompt =
    SCREEN_DESIGN_PROMPTS[arch.archetypeId] ??
    'Which UX sin on today’s screen caught your eye last — and why does it hurt real usability?';
  const editionNote = puzzle.editionTag ? ` · ${puzzle.editionTag}` : '';

  return [
    `**SINSPOT ${issueCodeOf(day)} — ${puzzle.productName}** (${puzzle.shortDate}${editionNote})`,
    '',
    `${puzzle.sinCount} deliberate UX defects are hiding on today’s ${puzzle.category.toLowerCase()} screen. Drop your **Copy score card** grid below and compare notes! *(Use \`>!spoilers!<` + '` when naming a specific sin.)*',
    '',
    `> **Design prompt:** ${prompt}`,
  ].join('\n');
}

/**
 * Ensure at most 1 top-level app discussion comment exists on a newly created SINSPOT post,
 * distinguishing/stickying when permitted and catching permission errors safely.
 */
export async function ensureDailyDiscussionComment(
  redditApi: RedditApi,
  postId: string,
  day: number,
  kv?: Kv,
): Promise<string | null> {
  if (kv) {
    const existingMeta = await loadPostMetaById(kv, postId);
    if (existingMeta?.commentId) {
      return existingMeta.commentId;
    }
  }

  try {
    const submitted = await redditApi.submitAppComment(
      postId,
      buildDiscussionCommentText(day),
    );
    if (!submitted) return null;

    if (kv) {
      await kv.hSet(REDIS_KEYS.postMeta(postId), { commentId: submitted.id });
    }

    let stickied = false;
    try {
      stickied = await redditApi.distinguishComment(submitted.id, true);
    } catch {
      stickied = false;
    }
    console.info(
      `[post] discussion comment created on ${postId}: id=${submitted.id} sticky=${stickied}`,
    );

    return submitted.id;
  } catch (error) {
    console.error(`[post] Failed to create discussion comment on ${postId}:`, error);
    return null;
  }
}

export interface CreateSinspotPostOptions {
  readonly day?: number | undefined;
  readonly title?: string | undefined;
  readonly kv?: Kv | undefined;
  readonly nowMs?: number | undefined;
  readonly skipComment?: boolean | undefined;
}

export interface EnsureDailyPostOptions {
  readonly kv: Kv;
  readonly day?: number | undefined;
  readonly nowMs?: number | undefined;
  readonly lockToken?: string | undefined;
}

export type EnsureDailyPostResult =
  | {
      readonly status: 'created';
      readonly created: true;
      readonly day: number;
      readonly post: CreatedPost;
      readonly permalink: string;
    }
  | {
      readonly status: 'already-exists';
      readonly created: false;
      readonly day: number;
      readonly post: CreatedPost;
      readonly permalink: string;
    }
  | {
      readonly status: 'lock-busy';
      readonly created: false;
      readonly day: number;
      readonly post: null;
      readonly permalink: null;
    };

/**
 * Resolve today's effective issue index after applying the moderator `dayOffset` setting.
 */
export async function resolveEffectiveTodayDay(
  redditApi: RedditApi,
  nowMs: number = Date.now(),
): Promise<number> {
  const baseDay = dayIndex(nowMs);
  const dayOffset = await redditApi.getSettingNumber('dayOffset', 0);
  return clampDayIndex(baseDay + dayOffset);
}

/**
 * Normalize a Reddit permalink path or URL into a canonical `https://www.reddit.com/...` URL.
 */
export function normalizeRedditPermalink(
  permalink: string | null | undefined,
  subredditName: string,
  postId: string,
): string {
  const trimmed = permalink?.trim();
  if (trimmed) {
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      return trimmed;
    }
    if (trimmed.startsWith('/')) {
      return `https://www.reddit.com${trimmed}`;
    }
  }
  const cleanId = postId.replace(/^t3_/, '');
  return `https://www.reddit.com/r/${encodeURIComponent(subredditName)}/comments/${encodeURIComponent(cleanId)}/`;
}

/**
 * Create an Interactive SINSPOT custom post via the injected `RedditApi` seam
 * and attach one spoiler-free app discussion comment.
 */
export async function createPost(
  redditApi: RedditApi,
  options?: CreateSinspotPostOptions,
): Promise<CreatedPost> {
  const ctx = redditApi.getContext();
  const nowMs = options?.nowMs ?? Date.now();
  const targetDay =
    options?.day !== undefined
      ? clampDayIndex(options.day)
      : await resolveEffectiveTodayDay(redditApi, nowMs);
  const title = options?.title ?? `SINSPOT ${issueOf(targetDay)}`;

  const created = await redditApi.submitCustomPost({
    subredditName: ctx.subredditName,
    title,
    postData: { day: targetDay },
    textFallback: `Play ${title} — spot today's hidden UX sins inside the Reddit interactive post.`,
  });

  if (options?.kv) {
    await savePostMeta(options.kv, {
      day: targetDay,
      postId: created.id,
      permalink: normalizeRedditPermalink(created.permalink, ctx.subredditName, created.id),
      createdAtMs: nowMs,
    });
  }

  if (!options?.skipComment) {
    await ensureDailyDiscussionComment(redditApi, created.id, targetDay, options?.kv);
  }

  return created;
}

/**
 * Idempotently ensure a single daily custom post exists for `day` (or effective today).
 * Uses `hSetNX` (falling back to `watch/multi/exec`) to guard against double-fires across
 * `daily-post`, `heal-post`, `onAppInstall`, `onAppUpgrade`, and moderator triggers.
 */
export async function ensureDailyPost(
  redditApi: RedditApi,
  options: EnsureDailyPostOptions,
): Promise<EnsureDailyPostResult> {
  const ctx = redditApi.getContext();
  const nowMs = options.nowMs ?? Date.now();
  const targetDay =
    options.day !== undefined
      ? clampDayIndex(options.day)
      : await resolveEffectiveTodayDay(redditApi, nowMs);
  const token = options.lockToken ?? `${Math.random().toString(36).slice(2, 10)}`;

  const lock = await acquireDailyPostLock(options.kv, targetDay, nowMs, token);

  if (lock.status === 'existing') {
    const cached = await loadPostMetaById(options.kv, lock.postId);
    const rawPermalink =
      cached?.permalink || (await redditApi.getPostPermalink(lock.postId));
    const permalink = normalizeRedditPermalink(rawPermalink, ctx.subredditName, lock.postId);
    if (!cached || !cached.permalink) {
      await savePostMeta(options.kv, {
        day: targetDay,
        postId: lock.postId,
        permalink,
        createdAtMs: nowMs,
      });
    }
    return {
      status: 'already-exists',
      created: false,
      day: targetDay,
      post: { id: lock.postId, permalink, url: permalink },
      permalink,
    };
  }

  if (lock.status === 'busy') {
    return {
      status: 'lock-busy',
      created: false,
      day: targetDay,
      post: null,
      permalink: null,
    };
  }

  try {
    const created = await createPost(redditApi, {
      day: targetDay,
      kv: options.kv,
      nowMs,
    });
    const permalink = normalizeRedditPermalink(created.permalink, ctx.subredditName, created.id);
    return {
      status: 'created',
      created: true,
      day: targetDay,
      post: created,
      permalink,
    };
  } catch (error) {
    await releaseDailyPostLock(options.kv, targetDay, lock.lockValue);
    throw error;
  }
}

/**
 * Reset today's (or specified day's) Redis post lock and post mapping so the next run reposts cleanly.
 */
export async function resetDailyPost(
  kv: Kv,
  redditApi: RedditApi,
  nowMs: number = Date.now(),
): Promise<{ readonly day: number; readonly clearedPostId: string | null }> {
  const targetDay = await resolveEffectiveTodayDay(redditApi, nowMs);
  const clearedPostId = await clearPostForDay(kv, targetDay);
  return { day: targetDay, clearedPostId };
}
