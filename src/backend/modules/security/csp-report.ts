import type { Context } from 'hono';

export interface CspReportOptions {
  /** Max reports accepted per IP per window. */
  maxPerMinute?: number;
  /** Max request body size in bytes. */
  maxBytes?: number;
  windowMs?: number;
  now?: () => number;
}

/**
 * Receives browser CSP violation reports (`report-uri` / `report-to`).
 *
 * This is an UNAUTHENTICATED endpoint, so it must stay cheap and bounded:
 * - per-IP rate limit (in-memory, bounded map),
 * - body size cap (Content-Length + actual text),
 * - logs a truncated line only; never persists reports to the database.
 *
 * It is registered BEFORE the CSRF and audit middleware in app.ts: browsers do
 * not send a CSRF token with reports, and each report must not become an audit row.
 */
export function createCspReportHandler(options: CspReportOptions = {}) {
  const maxPerMinute = options.maxPerMinute ?? 20;
  const maxBytes = options.maxBytes ?? 8192;
  const windowMs = options.windowMs ?? 60_000;
  const now = options.now ?? Date.now;

  // Per-instance buckets so tests (and multiple apps) do not share state.
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const MAX_BUCKETS = 5000;

  return async (c: Context) => {
    const ip =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      c.req.header('x-real-ip') ||
      'unknown';

    const t = now();
    const bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= t) {
      if (buckets.size >= MAX_BUCKETS) {
        for (const [key, value] of buckets) if (value.resetAt <= t) buckets.delete(key);
        if (buckets.size >= MAX_BUCKETS) return c.body(null, 429);
      }
      buckets.set(ip, { count: 1, resetAt: t + windowMs });
    } else if (bucket.count >= maxPerMinute) {
      return c.body(null, 429);
    } else {
      bucket.count += 1;
    }

    const declared = Number(c.req.header('content-length') ?? '0');
    if (Number.isFinite(declared) && declared > maxBytes) return c.body(null, 413);

    const raw = await c.req.text();
    if (raw.length > maxBytes) return c.body(null, 413);

    if (raw) {
      // Truncate: reports can embed long URLs; keep logs bounded.
      console.warn('[CSP]', raw.slice(0, 512));
    }
    return c.body(null, 204);
  };
}
