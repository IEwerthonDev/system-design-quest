import { describe, expect, it } from 'vitest';
import { shouldInjectWebMetrics } from './web-metrics';

describe('métricas da Vercel', () => {
  it('liga no domínio publicado', () => {
    expect(shouldInjectWebMetrics('systems-grimoire.vercel.app')).toBe(true);
  });

  it('não liga em preview local nem em teste automatizado', () => {
    for (const host of ['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0', 'grimoire.local', '']) {
      expect(shouldInjectWebMetrics(host)).toBe(false);
    }
    expect(shouldInjectWebMetrics('systems-grimoire.vercel.app', true)).toBe(false);
  });
});
