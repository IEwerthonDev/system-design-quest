import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleAuthRequest } from './http';
import { AuthError, type AuthService } from './service';

function failingService(err: unknown): AuthService {
  return {
    getMe: async () => Promise.reject(err),
  } as unknown as AuthService;
}

function loggedEntry(spy: ReturnType<typeof vi.spyOn>) {
  return JSON.parse(spy.mock.calls[0]![0] as string);
}

describe('handleAuthRequest error logging', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs the route when the user store cannot be created', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await handleAuthRequest({ method: 'GET', url: '/api/auth/me', env: {} });
    expect(result.status).toBe(503);
    expect(loggedEntry(spy)).toMatchObject({ route: 'GET /api/auth/me', errorName: 'Error' });
  });

  it('logs unexpected failures with route, error name and message only', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await handleAuthRequest({
      method: 'GET',
      url: '/api/auth/me?x=1',
      headers: { cookie: 'sdq_session=abc' },
      service: failingService(new TypeError('fetch failed')),
    });
    expect(result.status).toBe(500);
    expect(loggedEntry(spy)).toEqual({
      level: 'error',
      route: 'GET /api/auth/me',
      errorName: 'TypeError',
      errorMessage: 'fetch failed',
    });
  });

  it('does not log client errors', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await handleAuthRequest({
      method: 'GET',
      url: '/api/auth/me',
      service: failingService(new AuthError('UNAUTHORIZED', 'Authentication required')),
    });
    expect(result.status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('OAuth callback sends the player back to the game', () => {
  const service = (publicNickname?: string): AuthService =>
    ({
      handleGoogleCallback: async () => ({ setCookie: 'sdq_session=abc; Path=/' }),
      getMe: async () => ({ authenticated: true, publicNickname }),
    }) as unknown as AuthService;

  it.each([
    ['nickname already claimed', 'ewe', '/play?auth=ok'],
    ['first login, nickname still missing', undefined, '/play?auth=claim'],
  ])('%s → %s', async (_name, nick, location) => {
    const result = await handleAuthRequest({
      method: 'GET',
      url: '/api/auth/callback',
      query: { code: 'c', state: 's' },
      service: service(nick),
      env: { AUTH_BASE_URL: 'https://systems-grimoire.vercel.app/' },
    });
    expect(result.status).toBe(302);
    expect(result.headers?.Location).toBe(`https://systems-grimoire.vercel.app${location}`);
  });

  it('Google error goes to /play?auth=error, relative when AUTH_BASE_URL is unset', async () => {
    const result = await handleAuthRequest({
      method: 'GET',
      url: '/api/auth/callback',
      query: { error: 'access_denied' },
      service: service('ewe'),
      env: {},
    });
    expect(result.headers?.Location).toBe('/play?auth=error');
  });
});
