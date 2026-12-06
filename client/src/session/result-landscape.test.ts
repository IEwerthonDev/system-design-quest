import { afterEach, describe, expect, it } from 'vitest';
import { mountPhaseNavigation } from './phase-navigation';
import { resetSessionStore } from './session-store';

describe('tela de resultado no celular deitado (MOBILE.md)', () => {
  afterEach(() => document.body.replaceChildren());

  it('o resultado rola abaixo do botão Início fixo, sem passar por baixo dele', () => {
    resetSessionStore();
    const container = document.createElement('div');
    document.body.append(container);
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study' });
    const css = document.getElementById('sdq-phase-nav-styles')?.textContent ?? '';
    const block = css.match(/@media \(orientation: landscape\) and \(max-height: 500px\) \{([\s\S]*?)\n {4}\}/)?.[1] ?? '';
    expect(block).toMatch(/\.sdq-phase-result-bar:not\(:empty\) ~ \[data-testid="result-panel-host"\] \.sdq-result \{[^}]*top: calc\(56px/);
    const barTop = /\.sdq-phase-result-bar \{ top: max\((\d+)px/.exec(block)?.[1];
    expect(Number(barTop) + 40).toBeLessThanOrEqual(56);
  });
});
