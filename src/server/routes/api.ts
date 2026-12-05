import { Hono } from 'hono';
import type { ApiErrorResponse } from '../../shared/api';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { ARCHETYPES } from '../content/archetypes/index';
import { REDIS_KEYS } from '../core/store';

function notImplemented(endpoint: string): ApiErrorResponse {
  return {
    type: 'error',
    code: 'NOT_IMPLEMENTED',
    message: `${endpoint} will be wired in Phase C/D.`,
  };
}

/**
 * Create the `/api` Hono sub-router with injectable `ServerDeps`.
 */
export function createApiRoutes(getDeps: () => ServerDeps = getDevvitDeps): Hono {
  const router = new Hono();

  router.get('/ping', async (c) => {
    const { kv } = getDeps();
    await kv.set(REDIS_KEYS.ping, 'pong');
    const value = await kv.get(REDIS_KEYS.ping);
    return c.json({ type: 'ping', result: value });
  });

  router.get('/t12/templates', (c) => {
    return c.json({ templates: ARCHETYPES });
  });

  router.get('/init', (c) => c.json(notImplemented('GET /api/init'), 501));
  router.post('/tap', (c) => c.json(notImplemented('POST /api/tap'), 501));
  router.post('/finish', (c) => c.json(notImplemented('POST /api/finish'), 501));
  router.post('/hint', (c) => c.json(notImplemented('POST /api/hint'), 501));
  router.post('/vote', (c) => c.json(notImplemented('POST /api/vote'), 501));
  router.post('/subscribe', (c) => c.json(notImplemented('POST /api/subscribe'), 501));

  return router;
}

export const api = createApiRoutes();
