import { describe, expect, it } from 'vitest';
import { dailySeed } from '@sdq/shared';
import { rogueSeedLink } from './rogue-api';
import { readUltimatoParam, replayStartOf, withUltimatoParam } from './rogue-start';

const NOW = new Date('2026-12-06T12:00:00Z');

describe('Ultimato links (RG-01.3)', () => {
  it('reads ?ultimato=<seed>, with or without rules', () => {
    expect(readUltimatoParam('?ultimato=123', NOW)).toEqual({ present: true, raw: '123', start: { kind: 'free', seed: 123 } });
    expect(readUltimatoParam('?ultimato=123&rules=v3', NOW)).toMatchObject({ start: { kind: 'free', seed: 123 } });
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
    expect(withUltimatoParam('?auth=ok', { mode: 'free', seed: 9, dailyDate: null })).toBe('?auth=ok&ultimato=9&rules=v3');
    expect(withUltimatoParam('', { mode: 'daily', seed: 1, dailyDate: '2026-12-06' })).toBe('?ultimato=daily&date=2026-12-06');
    expect(withUltimatoParam('?ultimato=9&rules=v3&auth=ok', null)).toBe('?auth=ok');
  });

  it('the share link of the end screen opens the same run', () => {
    const free = { mode: 'free' as const, seed: 987654, dailyDate: null, rules: 'v3' as const };
    expect(readUltimatoParam(new URL(rogueSeedLink('https://g.test', free)).search, NOW)).toMatchObject({ start: { kind: 'free', seed: 987654 } });
    const today = { mode: 'daily' as const, seed: dailySeed('2026-12-06'), dailyDate: '2026-12-06', rules: 'v3' as const };
    expect(readUltimatoParam(new URL(rogueSeedLink('https://g.test', today)).search, NOW)).toMatchObject({ start: { kind: 'daily', date: '2026-12-06' } });
    const past = { ...today, seed: dailySeed('2026-12-01'), dailyDate: '2026-12-01' };
    expect(readUltimatoParam(new URL(rogueSeedLink('https://g.test', past)).search, NOW)).toMatchObject({ start: { kind: 'free', seed: dailySeed('2026-12-01') } });
  });

  it('"Jogar de novo" keeps the seed and the mode; a past daily replays as a free run of its seed', () => {
    expect(replayStartOf({ mode: 'free', seed: 7, dailyDate: null }, NOW)).toEqual({ kind: 'free', seed: 7 });
    expect(replayStartOf({ mode: 'daily', seed: dailySeed('2026-12-06'), dailyDate: '2026-12-06' }, NOW)).toEqual({ kind: 'daily', date: '2026-12-06' });
    expect(replayStartOf({ mode: 'daily', seed: dailySeed('2026-12-05'), dailyDate: '2026-12-05' }, NOW)).toEqual({ kind: 'free', seed: dailySeed('2026-12-05') });
  });
});
