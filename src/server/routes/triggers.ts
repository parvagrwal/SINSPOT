import type {
  OnAppInstallRequest,
  OnAppUpgradeRequest,
  OnPostDeleteRequest,
  TriggerResponse,
} from '@devvit/web/shared';
import { Hono } from 'hono';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { createPost } from '../core/post';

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
    try {
      const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
      const post = await createPost(reddit, { kv, nowMs });
      const input = await safeParseJson<OnAppInstallRequest>(c);
      return c.json<TriggerResponse>(
        {
          status: 'success',
          message: `Post created in subreddit ${ctx.subredditName} with id ${post.id} (trigger: ${input?.type ?? 'AppInstall'})`,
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
    void getDeps();
    const input = await safeParseJson<OnAppUpgradeRequest>(c);
    console.log(
      `[triggers] on-app-upgrade at ${new Date().toISOString()} (${input?.type ?? 'AppUpgrade'})`,
    );
    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: 'Upgrade trigger acknowledged',
      },
      200,
    );
  });

  router.post('/on-post-delete', async (c) => {
    void getDeps();
    const input = await safeParseJson<OnPostDeleteRequest>(c);
    console.log(
      `[triggers] on-post-delete at ${new Date().toISOString()} (postId=${input?.postId ?? 'unknown'})`,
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
