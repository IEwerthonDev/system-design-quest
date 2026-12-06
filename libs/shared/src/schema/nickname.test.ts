import { describe, expect, it } from 'vitest';
import { isValidNickname, normalizeNickname } from './nickname';

describe('isValidNickname', () => {
  it('accepts valid nicknames', () => {
    expect(isValidNickname('player_1')).toBe(true);
    expect(isValidNickname('ABC')).toBe(true);
  });

  it('rejects too short', () => {
    expect(isValidNickname('ab')).toBe(false);
  });

  it('rejects invalid characters', () => {
    expect(isValidNickname('player name')).toBe(false);
  });
});

describe('normalizeNickname', () => {
  it('trims whitespace', () => {
    expect(normalizeNickname('  player  ')).toBe('player');
  });
});
