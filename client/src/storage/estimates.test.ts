import { describe, expect, it } from 'vitest';
import { loadEstimates, saveEstimates } from './estimates';

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  };
}

describe('estimates storage (F2)', () => {
  it('round-trips the numbers per mission and drops junk', () => {
    const s = memory();
    saveEstimates('rate-limiter', { replicas: 10, peak: 20_000 }, s);
    expect(loadEstimates('rate-limiter', s)).toEqual({ replicas: 10, peak: 20_000 });
    expect(loadEstimates('chat-system', s)).toEqual({});
    s.setItem('sdq-estimates:x', '{"a":"nope","b":3}');
    expect(loadEstimates('x', s)).toEqual({ b: 3 });
  });
});
