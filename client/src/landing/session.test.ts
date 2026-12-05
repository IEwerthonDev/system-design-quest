import { describe, expect, it, vi } from 'vitest';
import { fetchLandingUser, initialOf, toLandingUser } from './session';

const reply = (status: number, body: unknown): typeof fetch =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

describe('landing session (who is signed in, for the avatar)', () => {
  it('signed in: name and Google photo', async () => {
    const user = await fetchLandingUser(
      reply(200, { authenticated: true, displayName: 'Ewerthon Silva', pictureUrl: 'https://lh3.googleusercontent.com/a/x' }),
    );
    expect(user).toEqual({ name: 'Ewerthon Silva', pictureUrl: 'https://lh3.googleusercontent.com/a/x' });
  });

  it('signed out, server error or network failure all read as signed out', async () => {
    expect(await fetchLandingUser(reply(200, { authenticated: false }))).toBeNull();
    expect(await fetchLandingUser(reply(401, {}))).toBeNull();
    expect(await fetchLandingUser(reply(500, {}))).toBeNull();
    expect(await fetchLandingUser(vi.fn(async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch)).toBeNull();
  });

  it('falls back to nickname, then the e-mail name; drops photos that are not https Google', () => {
    expect(toLandingUser({ authenticated: true, publicNickname: 'arquimago' })?.name).toBe('arquimago');
    expect(toLandingUser({ authenticated: true, email: 'dev@example.com' })?.name).toBe('dev');
    expect(toLandingUser({ authenticated: true, displayName: 'A', pictureUrl: 'http://lh3.googleusercontent.com/a' })?.pictureUrl).toBeUndefined();
    expect(toLandingUser({ authenticated: true, displayName: 'A', pictureUrl: 'https://googleusercontent.com.evil.io/a' })?.pictureUrl).toBeUndefined();
  });

  it('initial keeps accents whole', () => {
    expect(initialOf('érica')).toBe('É');
    expect(initialOf('  ')).toBe('');
  });
});
