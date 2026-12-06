import { createCspReportHandler } from '@backend/modules/security/csp-report';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function makeApp(options: Parameters<typeof createCspReportHandler>[0] = {}) {
  const app = new Hono();
  app.post('/csp-report', createCspReportHandler(options));
  return app;
}

const report = JSON.stringify({
  'csp-report': {
    'document-uri': 'http://localhost/editor/x',
    'violated-directive': "script-src 'self'",
    'blocked-uri': 'http://evil.example/x.js',
  },
});

describe('csp-report handler', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    warn.mockRestore();
  });

  it('accepts a report, returns 204 and logs a truncated line', async () => {
    const app = makeApp();
    const res = await app.request('/csp-report', {
      method: 'POST',
      headers: { 'content-type': 'application/csp-report' },
      body: report,
    });
    expect(res.status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = String(warn.mock.calls[0]?.[1] ?? '');
    expect(logged).toContain('csp-report');
    expect(logged.length).toBeLessThanOrEqual(512);
  });

  it('accepts an empty body without logging', async () => {
    const app = makeApp();
    const res = await app.request('/csp-report', { method: 'POST' });
    expect(res.status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });

  it('rejects oversized declared content-length with 413', async () => {
    const app = makeApp({ maxBytes: 10 });
    const res = await app.request('/csp-report', {
      method: 'POST',
      headers: { 'content-length': '9999' },
      body: report,
    });
    expect(res.status).toBe(413);
    expect(warn).not.toHaveBeenCalled();
  });

  it('rejects oversized actual body with 413', async () => {
    const app = makeApp({ maxBytes: 10 });
    const res = await app.request('/csp-report', { method: 'POST', body: 'x'.repeat(50) });
    expect(res.status).toBe(413);
  });

  it('rate limits per IP after maxPerMinute', async () => {
    const app = makeApp({ maxPerMinute: 2 });
    const send = () =>
      app.request('/csp-report', {
        method: 'POST',
        headers: { 'x-forwarded-for': '1.2.3.4' },
        body: report,
      });
    expect((await send()).status).toBe(204);
    expect((await send()).status).toBe(204);
    expect((await send()).status).toBe(429);
  });

  it('rate limits are isolated per IP', async () => {
    const app = makeApp({ maxPerMinute: 1 });
    const send = (ip: string) =>
      app.request('/csp-report', {
        method: 'POST',
        headers: { 'x-forwarded-for': ip },
        body: report,
      });
    expect((await send('a')).status).toBe(204);
    expect((await send('a')).status).toBe(429);
    expect((await send('b')).status).toBe(204);
  });

  it('window expiry resets the bucket', async () => {
    let time = 0;
    const app = makeApp({ maxPerMinute: 1, windowMs: 1000, now: () => time });
    const send = () => app.request('/csp-report', { method: 'POST', body: report });
    expect((await send()).status).toBe(204);
    expect((await send()).status).toBe(429);
    time = 1001;
    expect((await send()).status).toBe(204);
  });
});
