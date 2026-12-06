import { describe, expect, it } from 'vitest';
import { PAGES } from './copy';

const text = (id: 'terms' | 'privacy', locale: 'pt-BR' | 'en'): string => {
  const page = PAGES[id][locale];
  return [page.lead, ...page.sections.flatMap((s) => [s.h, ...(s.p ?? []), ...(s.ul ?? [])])].join('\n');
};

describe('termos e privacidade dizem o que o jogo guarda hoje', () => {
  it('the retired time-based leaderboard is gone from both pages, in both languages', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const id of ['terms', 'privacy'] as const) expect(text(id, locale)).not.toMatch(/ranking por tempo|time-based/i);
    }
  });

  it('privacy names what is kept: account, progress, saved designs, Ultimato leaderboard, request limits', () => {
    const pt = text('privacy', 'pt-BR');
    for (const piece of ['identificador da conta Google', 'progresso', 'desenhos que você salvar', 'ranking do Ultimato', 'contadores de requisições']) expect(pt).toContain(piece);
    const en = text('privacy', 'en');
    for (const piece of ['Google account identifier', 'progress', 'designs you save', 'Ultimatum leaderboard', 'request counters']) expect(en).toContain(piece);
  });
});
