import { afterEach, describe, expect, it, vi } from 'vitest';
import { logRouteError, routeErrorLogEntry } from './route-error-log';

describe('route error log', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps only route, error name and message', () => {
    const err = Object.assign(new TypeError('fetch failed'), { token: 'secret' });
    expect(routeErrorLogEntry('GET /api/leaderboard/:problemId', err)).toEqual({
      level: 'error',
      route: 'GET /api/leaderboard/:problemId',
      errorName: 'TypeError',
      errorMessage: 'fetch failed',
    });
  });

  it('describes thrown non-errors', () => {
    expect(routeErrorLogEntry('GET /api/auth/me', 'boom')).toMatchObject({
      errorName: 'NonError',
      errorMessage: 'boom',
    });
  });

  it('writes one JSON line to console.error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logRouteError('PUT /api/sessions/:id', new Error('down'));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(spy.mock.calls[0]![0] as string)).toEqual({
      level: 'error',
      route: 'PUT /api/sessions/:id',
      errorName: 'Error',
      errorMessage: 'down',
    });
  });
});
