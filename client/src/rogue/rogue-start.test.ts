import { describe, expect, it } from 'vitest';
import { dailySeed } from '@sdq/shared';
import { readUltimatoParam, withUltimatoParam } from './rogue-start';

const NOW = new Date('2026-12-06T12:00:00Z');

describe('Ultimato links (RG-01.3)', () => {
  it('reads ?ultimato=<seed>, with or without rules', () => {
    expect(readUltimatoParam('?ultimato=123', NOW)).toEqual({ present: true, raw: '123', start: { kind: 'free', seed: 123 } });
    expect(readUltimatoParam('?ultimato=123&rules=v2', NOW)).toMatchObject({ start: { kind: 'free', seed: 123 } });
    expect(readUltimatoParam('?other=1', NOW)).toEqual({ present: false });
  });

  it('reads the daily link: today opens the daily run, another day plays its seed as a free run', () => {
    expect(readUltimatoParam('?ultimato=daily&date=2026-12-06', NOW)).toMatchObject({ start: { kind: 'daily', date: '2026-12-06' } });
    expect(readUltimatoParam('?ultimato=daily', NOW)).toMatchObject({ start: { kind: 'daily', date: '2026-12-06' } });
    expect(readUltimatoParam('?ultimato=daily&date=2026-12-01', NOW)).toMatchObject({ start: { kind: 'free', seed: dailySeed('2026-12-01') } });
  });

  it('marks invalid links: bad seed, bad date, unknown rules', () => {
    for (const q of ['?ultimato=abc', '?ultimato=-1', '?ultimato=4294967296', '?ultimato=daily&date=2026-13-40', '?ultimato=5&rules=v9']) {
      expect(readUltimatoParam(q, NOW), q).toMatchObject({ present: true, start: null });
    }
  });

  it('writes the run into the URL and removes it again, keeping other params', () => {
    expect(withUltimatoParam('?auth=ok', { mode: 'free', seed: 9, dailyDate: null })).toBe('?auth=ok&ultimato=9&rules=v2');
    expect(withUltimatoParam('', { mode: 'daily', seed: 1, dailyDate: '2026-12-06' })).toBe('?ultimato=daily&date=2026-12-06');
    expect(withUltimatoParam('?ultimato=9&rules=v2&auth=ok', null)).toBe('?auth=ok');
  });
});
