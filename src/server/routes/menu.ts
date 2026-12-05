import type { UiResponse } from '@devvit/web/shared';
import { Hono } from 'hono';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { createPost, normalizeRedditPermalink } from '../core/post';

/**
 * Create the `/internal/menu` Hono sub-router with injectable `ServerDeps`.
 */
export function createMenuRoutes(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const router = new Hono();

  router.post('/post-create', async (c) => {
    const deps = getDeps();
    const { kv, reddit } = deps;
    const ctx = reddit.getContext();
    try {
      const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
      const post = await createPost(reddit, { kv, nowMs });
      return c.json<UiResponse>(
        {
          navigateTo: normalizeRedditPermalink(post.permalink, ctx.subredditName, post.id),
        },
        200,
      );
    } catch (error) {
      console.error(`Error creating post: ${error}`);
      return c.json<UiResponse>(
        {
          showToast: 'Failed to create post',
        },
        400,
      );
    }
  });

  router.post('/example-form', (c) => {
    return c.json<UiResponse>(
      {
        showForm: {
          name: 'exampleForm',
          form: {
            title: 'Example form',
            fields: [{ name: 'message', label: 'Message', type: 'string' }],
          },
        },
      },
      200,
    );
  });

  return router;
}

export const menu = createMenuRoutes();
