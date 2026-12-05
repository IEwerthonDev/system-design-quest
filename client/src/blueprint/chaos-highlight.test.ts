import { beforeEach, describe, expect, it } from 'vitest';
import { connectForTest, mountBlueprintCanvas, placeComponentForTest } from './blueprint-canvas';
import { createSession, resetSessionStore } from '../session/session-store';
import { initGameState, setActiveChaos } from '../test-hook';
import { setLocale } from '../i18n/locale';

describe('chaos on the canvas', () => {
  beforeEach(() => {
    resetSessionStore();
    initGameState();
    createSession('url-shortener', 'study');
    document.body.innerHTML = '';
    setLocale('pt-BR');
  });

  it('highlights the target of a CPU spike as degraded while the event is active', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = mountBlueprintCanvas(host);
    const client = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    const app = placeComponentForTest(canvas, 'app_server', { x: 300, y: 0 });
    connectForTest(canvas, client, app);

    setActiveChaos('cpu_spike', app);
    canvas.refreshPressures();

    const card = host.querySelector<HTMLElement>(`[data-testid="blueprint-node-${app}"]`)!;
    expect(card.classList.contains('sdq-node--chaos')).toBe(true);
    expect(card.dataset.chaos).toBe('degraded');
    expect(card.dataset.chaosTarget).toBe('true');
    const flag = host.querySelector<HTMLElement>(`[data-testid="node-chaos-${app}"]`)!;
    expect(flag.textContent).toBe('Alvo do desastre');
    expect(flag.title).toContain('Degradado');
    const clientCard = host.querySelector<HTMLElement>(`[data-testid="blueprint-node-${client}"]`)!;
    expect(clientCard.classList.contains('sdq-node--chaos')).toBe(false);

    setActiveChaos(null);
    canvas.refreshPressures();
    expect(card.classList.contains('sdq-node--chaos')).toBe(false);
    expect(host.querySelector<HTMLElement>(`[data-testid="node-chaos-${app}"]`)!.hidden).toBe(true);
    canvas.destroy();
  });

  it('marks a crashed instance as down', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = mountBlueprintCanvas(host);
    const client = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    const app = placeComponentForTest(canvas, 'app_server', { x: 300, y: 0 });
    connectForTest(canvas, client, app);

    setActiveChaos('instance_crash', app);
    canvas.refreshPressures();

    const card = host.querySelector<HTMLElement>(`[data-testid="blueprint-node-${app}"]`)!;
    expect(card.classList.contains('sdq-node--chaos')).toBe(true);
    expect(card.dataset.chaos).toBe('down');
    expect(host.classList.contains('sdq-blueprint--chaos')).toBe(true);
    canvas.destroy();
  });
});
