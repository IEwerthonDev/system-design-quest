import { describe, expect, it } from 'vitest';
import { e2eHooksEnabled } from './e2e-hooks';

describe('window.__SDQ_E2E__ só fora de produção', () => {
  it('liga no dev server (onde o Playwright roda) e num build de teste com VITE_E2E_HOOKS=true', () => {
    expect(e2eHooksEnabled({ DEV: true })).toBe(true);
    expect(e2eHooksEnabled({ DEV: false, VITE_E2E_HOOKS: 'true' })).toBe(true);
  });

  it('fica desligado no build de produção', () => {
    expect(e2eHooksEnabled({ DEV: false })).toBe(false);
    expect(e2eHooksEnabled({ DEV: false, VITE_E2E_HOOKS: '1' })).toBe(false);
  });
});
