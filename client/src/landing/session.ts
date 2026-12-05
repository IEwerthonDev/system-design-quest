import type { AuthMeResponse } from '@sdq/shared';

/** O que a landing mostra de quem está logado: a foto do Google ou a inicial. */
export interface LandingUser {
  name: string;
  pictureUrl?: string;
}

const PICTURE_HOST = /(^|\.)googleusercontent\.com$/;

/** Só fotos https do Google entram (é o que a CSP img-src aceita). */
export function safePictureUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && PICTURE_HOST.test(u.hostname) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

export function toLandingUser(me: AuthMeResponse): LandingUser | null {
  if (me.authenticated !== true) return null;
  const name = (me.displayName || me.publicNickname || me.email?.split('@')[0] || '').trim();
  return { name, pictureUrl: safePictureUrl(me.pictureUrl) };
}

/** Sessão do Google pra landing; qualquer falha conta como deslogado. */
export async function fetchLandingUser(fetchFn: typeof fetch = fetch): Promise<LandingUser | null> {
  try {
    const res = await fetchFn('/api/auth/me', { credentials: 'include' });
    if (!res.ok) return null;
    return toLandingUser((await res.json()) as AuthMeResponse);
  } catch {
    return null;
  }
}

/** Primeira letra do nome (com acento e emoji inteiros), ou vazio. */
export function initialOf(name: string): string {
  const first = [...name.trim()][0] ?? '';
  return first.toLocaleUpperCase();
}
