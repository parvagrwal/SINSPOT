import type { UiResponse } from '@devvit/web/shared';
import { Hono } from 'hono';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { createPost } from '../core/post';

/**
 * Create the `/internal/menu` Hono sub-router with injectable `ServerDeps`.
 */
export function createMenuRoutes(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const router = new Hono();

  router.post('/post-create', async (c) => {
    const { reddit } = getDeps();
    const ctx = reddit.getContext();
    try {
      const post = await createPost(reddit);
      return c.json<UiResponse>(
        {
          navigateTo: `https://reddit.com/r/${ctx.subredditName}/comments/${post.id}`,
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
