export const NO_STORE = 'no-store';

export interface PublicCache {
  /** Quanto tempo a CDN da Vercel serve a resposta sem chamar a função. */
  sMaxAgeSec: number;
  /** Depois disso, quanto tempo ainda serve a cópia velha enquanto revalida em segundo plano. */
  staleWhileRevalidateSec: number;
}

/** Cache só na CDN (`max-age=0` no navegador): o pico bate na borda, não na função. */
export function publicCacheHeader({ sMaxAgeSec, staleWhileRevalidateSec }: PublicCache): string {
  return `public, max-age=0, s-maxage=${sMaxAgeSec}, stale-while-revalidate=${staleWhileRevalidateSec}`;
}
