import { Hono, type Context } from 'hono';
import type { ApiErrorResponse } from '../../shared/api';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { ARCHETYPES } from '../content/archetypes/index';
import { REDIS_KEYS } from '../core/store';
import {
  handleArchive,
  handleFinish,
  handleHint,
  handleInit,
  handleSubscribe,
  handleTap,
  handleVote,
  type RouteErrorResult,
} from '../core/validate';

function errorPayload(err: RouteErrorResult): ApiErrorResponse {
  return {
    type: 'error',
    code: err.code,
    message: err.message,
  };
}

async function parseJsonBody(c: Context): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    const body: unknown = await c.req.json();
    return { ok: true, body };
  } catch {
    return { ok: false };
  }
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

  router.get('/init', async (c) => {
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleInit(
      deps,
      {
        queryDay: c.req.query('day'),
        queryPractice: c.req.query('practice'),
        guestToken: c.req.header('x-sinspot-guest'),
      },
      now,
    );
    if (!result.ok) {
      return c.json(errorPayload(result), result.status);
    }
    return c.json(result.data, 200);
  });

  router.get('/archive', async (c) => {
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleArchive(deps, now, c.req.header('x-sinspot-guest'));
    if (!result.ok) {
      return c.json(errorPayload(result), result.status);
    }
    return c.json(result.data, 200);
  });

  router.post('/tap', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok) {
      return c.json<ApiErrorResponse>(
        { type: 'error', code: 'BAD_REQUEST', message: 'Invalid JSON request body.' },
        400,
      );
    }
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleTap(
      deps,
      parsedBody.body,
      now,
      c.req.header('x-sinspot-guest'),
    );
    if (!result.ok) {
      return c.json(errorPayload(result), result.status);
    }
    return c.json(result.data, 200);
  });

  router.post('/finish', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok) {
      return c.json<ApiErrorResponse>(
        { type: 'error', code: 'BAD_REQUEST', message: 'Invalid JSON request body.' },
        400,
      );
    }
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleFinish(
      deps,
      parsedBody.body,
      now,
      c.req.header('x-sinspot-guest'),
    );
    if (!result.ok) {
      return c.json(errorPayload(result), result.status);
    }
    return c.json(result.data, 200);
  });

  router.post('/hint', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok) {
      return c.json<ApiErrorResponse>(
        { type: 'error', code: 'BAD_REQUEST', message: 'Invalid JSON request body.' },
        400,
      );
    }
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleHint(
      deps,
      parsedBody.body,
      now,
      c.req.header('x-sinspot-guest'),
    );
    if (!result.ok) {
      return c.json(errorPayload(result), result.status);
    }
    return c.json(result.data, 200);
  });

  router.post('/vote', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok) {
      return c.json<ApiErrorResponse>(
        { type: 'error', code: 'BAD_REQUEST', message: 'Invalid JSON request body.' },
        400,
      );
    }
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleVote(
      deps,
      parsedBody.body,
      now,
      c.req.header('x-sinspot-guest'),
    );
    if (!result.ok) {
      return c.json(errorPayload(result), result.status);
    }
    return c.json(result.data, 200);
  });
  router.post('/subscribe', async (c) => {
    const deps = getDeps();
    const result = await handleSubscribe(deps, c.req.header('x-sinspot-guest'));
    if (!result.ok) {
      return c.json(errorPayload(result), result.status);
    }
    return c.json(result.data, 200);
  });

  return router;
}

export const api = createApiRoutes();
