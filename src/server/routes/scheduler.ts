import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { Hono } from 'hono';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';

async function parseTaskBody(c: { req: { json: <T>() => Promise<T> } }): Promise<TaskRequest | null> {
  try {
    return await c.req.json<TaskRequest>();
  } catch {
    return null;
  }
}

/**
 * Create the `/internal/scheduler` Hono sub-router with injectable `ServerDeps`.
 * Full idempotent daily-post creation is wired in T19; endpoints never throw 500s.
 */
export function createSchedulerRoutes(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const router = new Hono();

  router.post('/daily-post', async (c) => {
    void getDeps();
    const task = await parseTaskBody(c);
    console.log(
      `[scheduler] daily-post triggered at ${new Date().toISOString()} (${task?.name ?? 'daily-post'})`,
    );
    return c.json<TaskResponse>({}, 200);
  });

  router.post('/heal-post', async (c) => {
    void getDeps();
    const task = await parseTaskBody(c);
    console.log(
      `[scheduler] heal-post triggered at ${new Date().toISOString()} (${task?.name ?? 'heal-post'})`,
    );
    return c.json<TaskResponse>({}, 200);
  });

  return router;
}

export const scheduler = createSchedulerRoutes();
