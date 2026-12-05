import { dayIndex, issueOf } from '../../shared/day';
import type { CreatedPost, RedditApi } from './reddit';

export interface CreateSinspotPostOptions {
  readonly day?: number | undefined;
  readonly title?: string | undefined;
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
  const targetDay = options?.day ?? dayIndex();
  const title = options?.title ?? `SINSPOT ${issueOf(targetDay)}`;

  return redditApi.submitCustomPost({
    subredditName: ctx.subredditName,
    title,
    postData: { day: targetDay },
    textFallback: `Play ${title} — spot today's hidden UX sins inside the Reddit interactive post.`,
  });
}
