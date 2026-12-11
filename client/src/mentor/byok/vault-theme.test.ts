import { afterEach, describe, expect, it, vi } from 'vitest';
import { PALETTE_CHANGE_EVENT } from '../../theme/palette-preference';
import { mountVault } from './vault-client';
import { VAULT_CHANNEL } from './vault-protocol';

describe('cofre da chave segue a paleta de quem joga (AD-144)', () => {
  afterEach(() => {
    delete document.documentElement.dataset.palette;
    delete document.documentElement.dataset.states;
  });

  it('manda paleta e estados ao quadro isolado quando ele fica pronto e a cada troca', () => {
    const host = document.createElement('div');
    document.body.append(host);
    document.documentElement.dataset.palette = 'parchment';
    const vault = mountVault(host, { locale: 'pt-BR', src: 'about:blank' });
    const target = vault.frame.contentWindow!;
    const sent = vi.spyOn(target, 'postMessage');
    window.dispatchEvent(new MessageEvent('message', { source: target, data: { channel: VAULT_CHANNEL, type: 'ready' } }));
    const themes = (): unknown[] => sent.mock.calls.map((c) => c[0]).filter((m) => (m as { type: string }).type === 'theme');
    expect(themes().at(-1)).toMatchObject({ palette: 'parchment', states: null });

    document.documentElement.dataset.palette = 'vigil';
    document.documentElement.dataset.states = 'cvd';
    window.dispatchEvent(new CustomEvent(PALETTE_CHANGE_EVENT));
    expect(themes().at(-1)).toMatchObject({ palette: 'vigil', states: 'cvd' });
    vault.destroy();
  });
});
