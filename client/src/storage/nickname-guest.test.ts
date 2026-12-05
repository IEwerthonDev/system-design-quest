import { describe, expect, it } from 'vitest';
import { isGeneratedNickname } from './nickname';

describe('isGeneratedNickname', () => {
  it('auto-created guest ids are not shown as names', () => {
    expect(isGeneratedNickname('player_5446')).toBe(true);
    expect(isGeneratedNickname('')).toBe(true);
    expect(isGeneratedNickname('alice')).toBe(false);
    expect(isGeneratedNickname('player_one')).toBe(false);
  });
});
