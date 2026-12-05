import { createServer, getServerPort } from '@devvit/web/server';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import type { ApiErrorResponse } from '../shared/api';
import { getDevvitDeps, type ServerDeps } from './adapters/devvit';
import { createApiRoutes } from './routes/api';
import { createFormRoutes } from './routes/forms';
import { createMenuRoutes } from './routes/menu';
import { createSchedulerRoutes } from './routes/scheduler';
import { createTriggerRoutes } from './routes/triggers';

/**
 * Construct the full Hono server app with injectable dependencies for deterministic tests.
 */
export function createServerApp(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const app = new Hono();
  const internal = new Hono();

  internal.route('/menu', createMenuRoutes(getDeps));
  internal.route('/form', createFormRoutes(getDeps));
  internal.route('/scheduler', createSchedulerRoutes(getDeps));
  internal.route('/triggers', createTriggerRoutes(getDeps));

  app.route('/api', createApiRoutes(getDeps));
  app.route('/internal', internal);

  app.notFound((c) => {
    const err: ApiErrorResponse = {
      type: 'error',
      code: 'BAD_REQUEST',
      message: `Route not found: ${c.req.method} ${c.req.path}`,
    };
    return c.json(err, 404);
  });

  app.onError((error, c) => {
    console.error('[server] unhandled error:', error);
    const err: ApiErrorResponse = {
      type: 'error',
      code: 'INTERNAL',
      message: 'Unexpected server error',
    };
    return c.json(err, 500);
  });

  return app;
}

export const app = createServerApp();

if (!process.env.NODE_TEST_CONTEXT) {
  serve({
    fetch: app.fetch,
    createServer,
    port: getServerPort(),
  });
}
