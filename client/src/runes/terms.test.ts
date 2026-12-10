import { describe, expect, it } from 'vitest';
import { getComponentMeta, type ComponentType } from '@sdq/shared';
import { MISSION_GLOSSARY, glossaryEntry } from '../glossary/glossary-terms';
import { RUNE_IDS, isRuneId } from './ids';
import { renderSheet } from './render';
import { SHEETS_EN } from './sheets/en';
import { SHEETS_PT } from './sheets/pt';
import { resolveRuneTerm } from './terms';

const GLOSSARY = Object.values(MISSION_GLOSSARY).flat();
const SHEETS = [
  ['pt-BR', SHEETS_PT],
  ['en', SHEETS_EN],
] as const;

const norm = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^http\s+/, '').trim();
/** "Fila de erro (DLQ)" also answers to "DLQ"; "301 × 302" to both sides. */
const names = (term: string): string[] => {
  const parts = [term, ...term.split(/[()]|\s+[×x]\s+|\s+vs\s+/i)].map(norm).filter(Boolean);
  return [...new Set(parts)];
};

describe('rune sheet terms × mission glossary (AD-100)', () => {
  it('every glossary reference in a sheet points at a real glossary term, in both languages', () => {
    for (const [locale, sheets] of SHEETS) {
      for (const id of RUNE_IDS) {
        for (const entry of sheets[id].terms ?? []) {
          if ('glossary' in entry) expect(glossaryEntry(entry.glossary), `${locale} ${id} → ${entry.glossary}`).toBeDefined();
        }
      }
    }
  });

  it('a sheet never carries its own definition of a term the glossary already defines', () => {
    for (const [locale, sheets] of SHEETS) {
      const glossaryNames = new Map(GLOSSARY.flatMap((e) => names(e.term[locale]).map((n) => [n, e.id] as const)));
      for (const id of RUNE_IDS) {
        for (const entry of sheets[id].terms ?? []) {
          if ('glossary' in entry) continue;
          const clash = names(entry.term).find((n) => glossaryNames.has(n));
          expect(clash, `${locale} ${id}: "${entry.term}" is glossary "${clash && glossaryNames.get(clash)}"; use { glossary }`).toBeUndefined();
        }
      }
    }
  });

  it('the glossary wins: the sheet shows the glossary term and explanation', () => {
    const hit = glossaryEntry('hit-rate')!;
    for (const [locale, sheets] of SHEETS) {
      const html = renderSheet('cache_redis', sheets.cache_redis, locale, { level: 1 });
      const dl = new DOMParser().parseFromString(html, 'text/html').querySelector('[data-glossary="hit-rate"]');
      expect(dl?.querySelector('dt')?.textContent).toBe(hit.term[locale]);
      expect(dl?.querySelector('dd')?.textContent).toBe(hit.explanation[locale]);
    }
    expect(resolveRuneTerm({ term: 'LRU', def: 'x' }, 'en')).toEqual({ term: 'LRU', def: 'x' });
    expect(() => resolveRuneTerm({ glossary: 'nope' }, 'en')).toThrow(/nope/);
  });

  it('glossary terms that name a rune link to it, and only real runes', () => {
    const linked = Object.fromEntries(GLOSSARY.filter((e) => e.rune).map((e) => [e.id, e.rune]));
    expect(linked).toEqual({ 'rate-limit': 'rate_limiter', websocket: 'websocket_gateway', 'pub-sub': 'pub_sub', outbox: 'outbox_relay' });
    for (const rune of Object.values(linked)) expect(isRuneId(rune)).toBe(true);
    const labels = new Map(RUNE_IDS.map((r) => [norm(getComponentMeta(r).label), r] as const));
    for (const e of GLOSSARY) {
      const same = [e.term.en, e.term['pt-BR']].map((t) => labels.get(norm(t))).find(Boolean) as ComponentType | undefined;
      if (same) expect(e.rune, `${e.id} is the rune ${same}`).toBe(same);
    }
  });
});
