import { describe, expect, it } from 'vitest';
import { generateSessionId } from './session-id';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('generateSessionId', () => {
  it('prefers crypto.randomUUID', () => {
    expect(
      generateSessionId({ randomUUID: () => 'from-random-uuid', getRandomValues: (a) => a }),
    ).toBe('from-random-uuid');
  });

  it('falls back to getRandomValues with a v4 UUID shape', () => {
    let seed = 7;
    const id = generateSessionId({
      getRandomValues: <T extends ArrayBufferView | null>(array: T): T => {
        const bytes = array as unknown as Uint8Array;
        for (let i = 0; i < bytes.length; i += 1) bytes[i] = (seed = (seed * 31 + 11) % 256);
        return array;
      },
    });
    expect(id).toMatch(UUID_V4);
  });

  it('still produces distinct UUIDs without crypto', () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateSessionId(undefined)));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(UUID_V4);
  });
});
