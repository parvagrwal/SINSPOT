import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { Hono } from 'hono';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { ensureDailyPost } from '../core/post';

async function parseTaskBody(c: { req: { json: <T>() => Promise<T> } }): Promise<TaskRequest | null> {
  try {
    return await c.req.json<TaskRequest>();
  } catch {
    return null;
  }
}

async function runScheduledDailyCheck(
  kind: 'daily-post' | 'heal-post',
  deps: ServerDeps,
  taskName?: string,
): Promise<void> {
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const iso = new Date(nowMs).toISOString();
  try {
    const result = await ensureDailyPost(deps.reddit, {
      kv: deps.kv,
      nowMs,
      lockToken: kind,
    });
    console.log(
      `[scheduler] ${kind} triggered at ${iso} (${taskName ?? kind}) -> day=${result.day} status=${result.status}${result.post ? ` postId=${result.post.id}` : ''}`,
    );
  } catch (error) {
    console.error(`[scheduler] ${kind} failed at ${iso}:`, error);
  }
}

/**
 * Create the `/internal/scheduler` Hono sub-router with injectable `ServerDeps`.
 * Both `daily-post` and `heal-post` share idempotent `hSetNX`/`watch` locking and never 500.
 */
export function createSchedulerRoutes(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const router = new Hono();

  router.post('/daily-post', async (c) => {
    const deps = getDeps();
    const task = await parseTaskBody(c);
    await runScheduledDailyCheck('daily-post', deps, task?.name);
    return c.json<TaskResponse>({}, 200);
  });

  router.post('/heal-post', async (c) => {
    const deps = getDeps();
    const task = await parseTaskBody(c);
    await runScheduledDailyCheck('heal-post', deps, task?.name);
    return c.json<TaskResponse>({}, 200);
  });

  return router;
}

export const scheduler = createSchedulerRoutes();
