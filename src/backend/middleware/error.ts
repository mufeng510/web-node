import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { AppError, getErrorResponse } from '../utils/errors.js';
import { createId } from '../utils/id.js';
import type { Env } from './env.js';

export function errorHandler(err: Error, c: Context<Env>) {
  const requestId = c.get('requestId') || createId();

  if (err instanceof HTTPException) {
    return c.json(getErrorResponse(err, requestId), err.status);
  }

  if (err instanceof AppError) {
    return c.json(getErrorResponse(err, requestId), err.statusCode as ContentfulStatusCode);
  }

  console.error(`[${requestId}] Unhandled error:`, err);

  return c.json(getErrorResponse(err, requestId), 500);
}
