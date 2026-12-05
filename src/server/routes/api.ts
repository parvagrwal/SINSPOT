import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import type { ApiErrorResponse } from '../../shared/api';
import { ARCHETYPES } from '../content/archetypes';

export const api = new Hono();

api.get('/init', (c) => {
  const payload: ApiErrorResponse = {
    type: 'error',
    code: 'NOT_IMPLEMENTED',
    message: 'SINSPOT daily init endpoint will be implemented in T15.',
  };
  return c.json(payload, 501);
});

api.get('/ping', async (c) => {
  await redis.set('sinspot:ping', 'pong');
  const value = await redis.get('sinspot:ping');
  console.log('ping', value);
  return c.json({ type: 'ping', result: value ?? null });
});

api.get('/t12/templates', (c) => {
  return c.json({ templates: ARCHETYPES });
});
