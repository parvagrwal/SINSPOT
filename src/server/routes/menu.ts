import type { UiResponse } from '@devvit/web/shared';
import { Hono } from 'hono';
import { issueOf } from '../../shared/day';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import {
  createPost,
  ensureDailyPost,
  normalizeRedditPermalink,
  resetDailyPost,
  resolveEffectiveTodayDay,
} from '../core/post';

/**
 * Create the `/internal/menu` Hono sub-router with injectable `ServerDeps`.
 */
export function createMenuRoutes(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const router = new Hono();

  // Backwards-compatible explicit post-creation endpoint used by earlier tests/flows.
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

  // Mod menu: "Post today's Sinspot"
  router.post('/post-today', async (c) => {
    const deps = getDeps();
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
    try {
      const res = await ensureDailyPost(deps.reddit, {
        kv: deps.kv,
        nowMs,
        lockToken: 'menu-post-today',
      });
      if (res.status === 'lock-busy') {
        return c.json<UiResponse>(
          { showToast: "Today's SINSPOT is currently being created. Try again shortly." },
          200,
        );
      }
      if (res.status === 'already-exists') {
        return c.json<UiResponse>(
          {
            navigateTo: res.permalink,
            showToast: `Today's SINSPOT (${issueOf(res.day)}) is already live — opening it now.`,
          },
          200,
        );
      }
      return c.json<UiResponse>(
        {
          navigateTo: res.permalink,
          showToast: {
            text: `Posted SINSPOT ${issueOf(res.day)}`,
            appearance: 'success',
          },
        },
        200,
      );
    } catch (error) {
      console.error('[menu] post-today error:', error);
      return c.json<UiResponse>({ showToast: "Failed to post today's Sinspot." }, 400);
    }
  });

  // Mod menu: "Post a specific Sinspot"
  router.post('/post-specific', async (c) => {
    const deps = getDeps();
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
    const todayDay = await resolveEffectiveTodayDay(deps.reddit, nowMs);
    return c.json<UiResponse>(
      {
        showForm: {
          name: 'specificDayForm',
          form: {
            title: 'Post a specific Sinspot',
            description:
              'Creates an Interactive SINSPOT post bound to the chosen 0-based UTC issue day index (0 = NO. 001 · Dec 3).',
            acceptLabel: 'Create Post',
            cancelLabel: 'Cancel',
            fields: [
              {
                name: 'day',
                type: 'number',
                label: 'Issue Day Index',
                defaultValue: todayDay,
                required: true,
                helpText: 'Past day indices open automatically in Practice mode.',
              },
            ],
          },
        },
      },
      200,
    );
  });

  // Mod menu: "Reset today's Sinspot"
  router.post('/reset-today', async (c) => {
    const deps = getDeps();
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
    try {
      const { day, clearedPostId } = await resetDailyPost(deps.kv, deps.reddit, nowMs);
      return c.json<UiResponse>(
        {
          showToast: {
            text: clearedPostId
              ? `Reset SINSPOT ${issueOf(day)} mapping (${clearedPostId}). Run "Post today's Sinspot" to repost.`
              : `Cleared SINSPOT ${issueOf(day)} lock. Ready to post.`,
            appearance: 'success',
          },
        },
        200,
      );
    } catch (error) {
      console.error('[menu] reset-today error:', error);
      return c.json<UiResponse>({ showToast: "Failed to reset today's Sinspot lock." }, 400);
    }
  });

  return router;
}

export const menu = createMenuRoutes();
