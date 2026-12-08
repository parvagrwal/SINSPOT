import type {
  OnAppInstallRequest,
  OnAppUpgradeRequest,
  OnPostDeleteRequest,
  TriggerResponse,
} from '@devvit/web/shared';
import { Hono } from 'hono';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { ensureDailyPost } from '../core/post';
import { clearPostByPostId, ensureInstallSalt } from '../core/store';

async function safeParseJson<T>(c: { req: { json: () => Promise<T> } }): Promise<T | null> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

/**
 * Create the `/internal/triggers` Hono sub-router with injectable `ServerDeps`.
 */
export function createTriggerRoutes(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const router = new Hono();

  router.post('/on-app-install', async (c) => {
    const deps = getDeps();
    const { kv, reddit } = deps;
    const ctx = reddit.getContext();
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
    try {
      await ensureInstallSalt(kv);
      const result = await ensureDailyPost(reddit, {
        kv,
        nowMs,
        lockToken: 'app-install',
      });
      const input = await safeParseJson<OnAppInstallRequest>(c);
      return c.json<TriggerResponse>(
        {
          status: 'success',
          message: `Daily post ensured in ${ctx.subredditName} (day=${result.day}, status=${result.status}${result.post ? `, id=${result.post.id}` : ''}, trigger=${input?.type ?? 'AppInstall'})`,
        },
        200,
      );
    } catch (error) {
      console.error(`Error handling on-app-install: ${error}`);
      return c.json<TriggerResponse>(
        {
          status: 'error',
          message: 'Failed to handle app install trigger',
        },
        400,
      );
    }
  });

  router.post('/on-app-upgrade', async (c) => {
    const deps = getDeps();
    const { kv, reddit } = deps;
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
    const iso = new Date(nowMs).toISOString();
    const input = await safeParseJson<OnAppUpgradeRequest>(c);
    try {
      await ensureInstallSalt(kv);
      const result = await ensureDailyPost(reddit, {
        kv,
        nowMs,
        lockToken: 'app-upgrade',
      });
      console.log(
        `[triggers] on-app-upgrade at ${iso} (${input?.type ?? 'AppUpgrade'}) -> day=${result.day} status=${result.status}`,
      );
      return c.json<TriggerResponse>(
        {
          status: 'success',
          message: `Upgrade trigger ensured day=${result.day} (${result.status})`,
        },
        200,
      );
    } catch (error) {
      console.error(`[triggers] on-app-upgrade warning at ${iso}:`, error);
      return c.json<TriggerResponse>(
        {
          status: 'success',
          message: 'Upgrade trigger acknowledged with deferred post check',
        },
        200,
      );
    }
  });

  router.post('/on-post-delete', async (c) => {
    const deps = getDeps();
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
    const iso = new Date(nowMs).toISOString();
    const input = await safeParseJson<OnPostDeleteRequest>(c);
    const rawId = typeof input?.postId === 'string' ? input.postId.trim() : '';
    const postId = rawId && !rawId.startsWith('t3_') ? `t3_${rawId}` : rawId;
    let clearedDay: number | null = null;
    if (postId) {
      try {
        clearedDay = await clearPostByPostId(deps.kv, postId);
      } catch (error) {
        console.error(`[triggers] on-post-delete cleanup failed at ${iso}:`, error);
      }
    }
    console.log(
      `[triggers] on-post-delete at ${iso} (postId=${postId || 'unknown'}, clearedDay=${clearedDay ?? 'none'})`,
    );
    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: 'Post delete trigger acknowledged',
      },
      200,
    );
  });

  return router;
}

export const triggers = createTriggerRoutes();
