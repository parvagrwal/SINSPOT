import type { UiResponse } from '@devvit/web/shared';
import { Hono } from 'hono';
import { issueOf } from '../../shared/day';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { createPost, normalizeRedditPermalink } from '../core/post';

interface SpecificDayFormValues {
  day?: number | string | undefined;
}

function parseFormDay(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 0 && raw <= 3650 ? raw : null;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const n = Number.parseInt(raw.trim(), 10);
    return Number.isInteger(n) && n >= 0 && n <= 3650 ? n : null;
  }
  return null;
}

/**
 * Create the `/internal/form` Hono sub-router with injectable `ServerDeps`.
 */
export function createFormRoutes(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const router = new Hono();

  router.post('/post-specific', async (c) => {
    let body: SpecificDayFormValues;
    try {
      body = await c.req.json<SpecificDayFormValues>();
    } catch {
      return c.json<UiResponse>({ showToast: 'Invalid form submission payload.' }, 400);
    }

    const day = parseFormDay(body.day);
    if (day === null) {
      return c.json<UiResponse>(
        { showToast: 'Please enter a valid whole issue day index (0 to 3650).' },
        200,
      );
    }

    const deps = getDeps();
    const { kv, reddit } = deps;
    const ctx = reddit.getContext();
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
    try {
      const post = await createPost(reddit, { day, kv, nowMs });
      return c.json<UiResponse>(
        {
          navigateTo: normalizeRedditPermalink(post.permalink, ctx.subredditName, post.id),
          showToast: {
            text: `Posted SINSPOT ${issueOf(day)} (Day ${day})`,
            appearance: 'success',
          },
        },
        200,
      );
    } catch (error) {
      console.error('[form] post-specific error:', error);
      return c.json<UiResponse>(
        { showToast: `Failed to post SINSPOT ${issueOf(day)}.` },
        400,
      );
    }
  });

  return router;
}

export const forms = createFormRoutes();
