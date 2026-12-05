import { clampDayIndex, dayIndex, issueOf } from '../../shared/day';
import type { CreatedPost, RedditApi } from './reddit';
import { savePostMeta, type Kv } from './store';

export interface CreateSinspotPostOptions {
  readonly day?: number | undefined;
  readonly title?: string | undefined;
  readonly kv?: Kv | undefined;
  readonly nowMs?: number | undefined;
}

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
