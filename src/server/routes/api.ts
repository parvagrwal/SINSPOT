import { Hono, type Context } from 'hono';
import type { ApiErrorResponse } from '../../shared/api';
import { getDevvitDeps, type ServerDeps } from '../adapters/devvit';
import { ARCHETYPES } from '../content/archetypes/index';
import { REDIS_KEYS } from '../core/store';
import { NOOP_TELEMETRY_PORT } from '../core/telemetry';
import {
  handleArchive,
  handleBlitzNext,
  handleBlitzTap,
  handleFinish,
  handleFocusVote,
  handleHint,
  handleInit,
  handlePeerPassDonate,
  handlePeerPassUse,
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

  router.post('/focus-vote', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok) {
      return c.json<ApiErrorResponse>(
        { type: 'error', code: 'BAD_REQUEST', message: 'Invalid JSON request body.' },
        400,
      );
    }
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleFocusVote(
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

  router.post('/peer-pass/donate', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok) {
      return c.json<ApiErrorResponse>(
        { type: 'error', code: 'BAD_REQUEST', message: 'Invalid JSON request body.' },
        400,
      );
    }
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handlePeerPassDonate(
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

  router.post('/peer-pass/use', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok) {
      return c.json<ApiErrorResponse>(
        { type: 'error', code: 'BAD_REQUEST', message: 'Invalid JSON request body.' },
        400,
      );
    }
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handlePeerPassUse(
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

  router.get('/blitz/next', async (c) => {
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleBlitzNext(
      deps,
      { excludeArchetype: c.req.query('exclude') },
      now,
      c.req.header('x-sinspot-guest'),
    );
    if (!result.ok) {
      return c.json(errorPayload(result), result.status);
    }
    return c.json(result.data, 200);
  });

  router.post('/blitz/tap', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok) {
      return c.json<ApiErrorResponse>(
        { type: 'error', code: 'BAD_REQUEST', message: 'Invalid JSON request body.' },
        400,
      );
    }
    const deps = getDeps();
    const now = deps.nowMs ? deps.nowMs() : Date.now();
    const result = await handleBlitzTap(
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

  const telemetryPort = () => getDeps().telemetry ?? NOOP_TELEMETRY_PORT;
  const invalidTelemetryBody = (error: string) => ({
    error,
    receipt: {
      status: 'JOURNEY_RECEIPT_INVALID' as const,
      message: 'Invalid: Event payload was not recorded.',
    },
  });

  router.post('/telemetry/journey/app-ready', async (c) => {
    const res = await telemetryPort().appReady();
    return c.json(res, 200);
  });

  router.post('/telemetry/journey/start', async (c) => {
    const res = await telemetryPort().startJourney();
    return c.json(res, 200);
  });

  router.post('/telemetry/journey/progress', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok || typeof parsedBody.body !== 'object' || parsedBody.body === null) {
      return c.json(invalidTelemetryBody('Expected a JSON object body.'), 400);
    }
    const body = parsedBody.body as Record<string, unknown>;
    if (typeof body.journeyId !== 'string' || body.journeyId.trim().length === 0) {
      return c.json(invalidTelemetryBody('journeyId is required.'), 400);
    }
    if (typeof body.progress !== 'number' || !Number.isFinite(body.progress) || body.progress < 0 || body.progress > 1) {
      return c.json(invalidTelemetryBody('progress must be a number between 0 and 1.'), 400);
    }
    const action = typeof body.action === 'string' && body.action.trim().length > 0 ? body.action : undefined;
    const actionDetails =
      typeof body.actionDetails === 'string' && body.actionDetails.trim().length > 0
        ? body.actionDetails
        : undefined;
    const res = await telemetryPort().journeyProgress({
      journeyId: body.journeyId,
      progress: body.progress,
      ...(action !== undefined ? { action } : {}),
      ...(actionDetails !== undefined ? { actionDetails } : {}),
    });
    return c.json(res, 200);
  });

  router.post('/telemetry/journey/interaction', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok || typeof parsedBody.body !== 'object' || parsedBody.body === null) {
      return c.json(invalidTelemetryBody('Expected a JSON object body.'), 400);
    }
    const body = parsedBody.body as Record<string, unknown>;
    if (typeof body.action !== 'string' || body.action.trim().length === 0) {
      return c.json(invalidTelemetryBody('action is required.'), 400);
    }
    const journeyId =
      typeof body.journeyId === 'string' && body.journeyId.trim().length > 0 ? body.journeyId : undefined;
    const actionDetails =
      typeof body.actionDetails === 'string' && body.actionDetails.trim().length > 0
        ? body.actionDetails
        : undefined;
    const res = await telemetryPort().journeyInteraction({
      action: body.action,
      ...(journeyId !== undefined ? { journeyId } : {}),
      ...(actionDetails !== undefined ? { actionDetails } : {}),
    });
    return c.json(res, 200);
  });

  router.post('/telemetry/journey/end', async (c) => {
    const parsedBody = await parseJsonBody(c);
    if (!parsedBody.ok || typeof parsedBody.body !== 'object' || parsedBody.body === null) {
      return c.json(invalidTelemetryBody('Expected a JSON object body.'), 400);
    }
    const body = parsedBody.body as Record<string, unknown>;
    if (typeof body.journeyId !== 'string' || body.journeyId.trim().length === 0) {
      return c.json(invalidTelemetryBody('journeyId is required.'), 400);
    }
    const rawGame =
      typeof body.game === 'object' && body.game !== null
        ? (body.game as Record<string, unknown>)
        : undefined;
    const game = rawGame
      ? {
          win: typeof rawGame.win === 'boolean' ? rawGame.win : false,
          score: typeof rawGame.score === 'number' && Number.isFinite(rawGame.score) ? rawGame.score : 0,
        }
      : undefined;
    const res = await telemetryPort().endJourney({
      journeyId: body.journeyId,
      complete: typeof body.complete === 'boolean' ? body.complete : false,
      ...(game !== undefined ? { game } : {}),
    });
    return c.json(res, 200);
  });

  return router;
}

export const api = createApiRoutes();
