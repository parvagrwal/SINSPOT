import { context, reddit, redis, settings } from '@devvit/web/server';
import { isT1, isT2, isT3 } from '@devvit/web/shared';
import type {
  CreatedPost,
  RedditApi,
  RedditUserProfile,
  RequestContextInfo,
  SubmitCustomPostInput,
  SubmittedComment,
  SubscribeResult,
  UserFlairInfo,
} from '../core/reddit';
import type {
  Kv,
  KvSetOptions,
  KvZMember,
  KvZRangeOptions,
} from '../core/store';

export interface ServerDeps {
  readonly kv: Kv;
  readonly reddit: RedditApi;
  readonly nowMs?: (() => number) | undefined;
}

/**
 * Production `@devvit/redis` adapter implementing the pure `Kv` seam.
 */
export class DevvitKv implements Kv {
  async get(key: string): Promise<string | null> {
    const val = await redis.get(key);
    return val ?? null;
  }

  async set(key: string, value: string, options?: KvSetOptions): Promise<boolean> {
    const setOpts: { nx?: boolean; expiration?: Date } = {};
    if (options?.nx) setOpts.nx = true;
    if (options?.ttlSeconds !== undefined) {
      setOpts.expiration = new Date(Date.now() + options.ttlSeconds * 1000);
    }
    const res = await redis.set(key, value, setOpts);
    return typeof res === 'string' && res.length > 0;
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await redis.del(...keys);
  }

  async expire(key: string, ttlSeconds: number): Promise<void> {
    await redis.expire(key, ttlSeconds);
  }

  async incrBy(key: string, delta: number): Promise<number> {
    return redis.incrBy(key, delta);
  }

  async hGet(key: string, field: string): Promise<string | null> {
    const val = await redis.hGet(key, field);
    return val ?? null;
  }

  async hSet(key: string, fieldValues: Readonly<Record<string, string>>): Promise<number> {
    return redis.hSet(key, { ...fieldValues });
  }

  async hSetNX(key: string, field: string, value: string): Promise<boolean> {
    const inserted = await redis.hSetNX(key, field, value);
    return inserted === 1;
  }

  async hDel(key: string, ...fields: string[]): Promise<number> {
    if (fields.length === 0) return 0;
    return redis.hDel(key, fields);
  }

  async watchClaimHashField(key: string, field: string, value: string): Promise<boolean> {
    const txn = await redis.watch(key);
    try {
      const existing = await redis.hGet(key, field);
      if (existing !== undefined && existing.length > 0) {
        await txn.unwatch();
        return false;
      }
      await txn.multi();
      await txn.hSet(key, { [field]: value });
      const res = await txn.exec();
      return Array.isArray(res) && res.length > 0;
    } catch (error) {
      await txn.discard().catch(() => {});
      throw error;
    }
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    return redis.hGetAll(key);
  }

  async hIncrBy(key: string, field: string, delta: number): Promise<number> {
    return redis.hIncrBy(key, field, delta);
  }

  async zAdd(key: string, member: string, score: number): Promise<number> {
    return redis.zAdd(key, { member, score });
  }

  async zRange(
    key: string,
    start: number,
    stop: number,
    options?: KvZRangeOptions,
  ): Promise<readonly KvZMember[]> {
    const rangeOpts: { by: 'rank' | 'score'; reverse?: boolean } = {
      by: options?.by ?? 'rank',
    };
    if (options?.reverse !== undefined) {
      rangeOpts.reverse = options.reverse;
    }
    return redis.zRange(key, start, stop, rangeOpts);
  }
}

/**
 * Production `@devvit/reddit` / `@devvit/server` adapter implementing `RedditApi`.
 * Safely wraps optional or unpublished-restricted Reddit capabilities so requests never 500.
 */
export class DevvitRedditApi implements RedditApi {
  getContext(): RequestContextInfo {
    const rawDay =
      context.postData && typeof context.postData === 'object'
        ? (context.postData as Record<string, unknown>).day
        : undefined;
    const postDataDay =
      typeof rawDay === 'number' && Number.isFinite(rawDay) ? Math.floor(rawDay) : null;

    return {
      subredditName: context.subredditName,
      subredditId: context.subredditId,
      userId: context.userId ?? null,
      username: context.username ?? null,
      snoovatar: context.snoovatar ?? null,
      postId: context.postId ?? null,
      postDataDay,
      loid: context.loid ?? null,
    };
  }

  async getCurrentUsername(): Promise<string | null> {
    try {
      const username = await reddit.getCurrentUsername();
      return username ?? null;
    } catch {
      return null;
    }
  }

  async getUserById(userId: string): Promise<RedditUserProfile | null> {
    if (!isT2(userId)) return null;
    try {
      const user = await reddit.getUserById(userId);
      if (!user) return null;
      let snoovatarUrl: string | null = null;
      try {
        snoovatarUrl = (await user.getSnoovatarUrl()) ?? null;
      } catch {
        snoovatarUrl = null;
      }
      return {
        id: user.id,
        username: user.username,
        snoovatarUrl,
      };
    } catch {
      return null;
    }
  }

  async getSnoovatarUrl(username: string): Promise<string | null> {
    try {
      const url = await reddit.getSnoovatarUrl(username);
      return url ?? null;
    } catch {
      return null;
    }
  }

  async getSettingNumber(name: string, fallback = 0): Promise<number> {
    try {
      const raw = await settings.get<number | string>(name);
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        return Math.trunc(raw);
      }
      if (typeof raw === 'string' && raw.trim() !== '') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return Math.trunc(parsed);
      }
      return fallback;
    } catch {
      return fallback;
    }
  }

  async submitCustomPost(opts: SubmitCustomPostInput): Promise<CreatedPost> {
    const post = await reddit.submitCustomPost({
      subredditName: opts.subredditName,
      title: opts.title,
      postData: { ...opts.postData },
      ...(opts.textFallback ? { textFallback: { text: opts.textFallback } } : {}),
    });
    return {
      id: post.id,
      permalink: post.permalink,
      url: post.url,
    };
  }

  async getPostPermalink(postId: string): Promise<string | null> {
    if (!isT3(postId)) return null;
    try {
      const post = await reddit.getPostById(postId);
      return post.permalink ?? null;
    } catch {
      return null;
    }
  }

  async submitAppComment(postId: string, text: string): Promise<SubmittedComment | null> {
    if (!isT3(postId)) return null;
    try {
      const comment = await reddit.submitComment({
        id: postId,
        text,
        runAs: 'APP',
      });
      return { id: comment.id };
    } catch {
      return null;
    }
  }

  async distinguishComment(commentId: string, sticky: boolean): Promise<boolean> {
    if (!isT1(commentId)) return false;
    try {
      const comment = await reddit.getCommentById(commentId);
      await comment.distinguish(sticky);
      return true;
    } catch {
      return false;
    }
  }

  async subscribeCurrentSubreddit(): Promise<SubscribeResult> {
    const sub = context.subredditName;
    try {
      await reddit.subscribeToCurrentSubreddit();
      return { subscribed: true };
    } catch {
      return {
        subscribed: false,
        fallbackUrl: `https://www.reddit.com/r/${encodeURIComponent(sub)}/`,
      };
    }
  }

  async getUserFlair(subredditName: string, username: string): Promise<UserFlairInfo | null> {
    try {
      const user = await reddit.getUserByUsername(username);
      if (!user) return null;
      const flair = await user.getUserFlairBySubreddit(subredditName);
      if (!flair) return null;
      return {
        text: flair.flairText ?? null,
        cssClass: flair.flairCssClass ?? null,
      };
    } catch {
      return null;
    }
  }

  async setUserFlair(opts: {
    readonly subredditName: string;
    readonly username: string;
    readonly text: string;
    readonly cssClass?: string | undefined;
  }): Promise<boolean> {
    try {
      await reddit.setUserFlair({
        subredditName: opts.subredditName,
        username: opts.username,
        text: opts.text,
        ...(opts.cssClass ? { cssClass: opts.cssClass } : {}),
      });
      return true;
    } catch {
      return false;
    }
  }
}

const defaultDeps: ServerDeps = {
  kv: new DevvitKv(),
  reddit: new DevvitRedditApi(),
};

/**
 * Resolve production Devvit dependencies at request time.
 */
export function getDevvitDeps(): ServerDeps {
  return defaultDeps;
}
