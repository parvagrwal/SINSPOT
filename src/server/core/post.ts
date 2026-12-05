import { clampDayIndex, dayIndex, issueOf } from '../../shared/day';
import type { CreatedPost, RedditApi } from './reddit';
import {
  acquireDailyPostLock,
  clearPostForDay,
  loadPostMetaById,
  releaseDailyPostLock,
  savePostMeta,
  type Kv,
} from './store';

export interface CreateSinspotPostOptions {
  readonly day?: number | undefined;
  readonly title?: string | undefined;
  readonly kv?: Kv | undefined;
  readonly nowMs?: number | undefined;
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
 * Create an Interactive SINSPOT custom post via the injected `RedditApi` seam.
 * Keeps all `@devvit/*` dependencies out of `src/server/core/`.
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
