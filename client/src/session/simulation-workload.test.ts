import { t } from '../i18n/t';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
import { mountBlueprintCanvas, type BlueprintCanvas } from '../blueprint/blueprint-canvas';
import { getGameState, initGameState } from '../test-hook';
import { mountPhaseNavigation, type PhaseNavigation } from './phase-navigation';
import { getGraph, resetSessionStore } from './session-store';

function clickAdvanceRequirements(root: ParentNode = document): void {
  const advance = root.querySelector<HTMLButtonElement>('[data-testid="requirements-advance"]')!;
  advance.click();
  if (root.querySelector('[data-testid="requirements-warning"]:not([hidden])')) {
    advance.click();
  }
}

type BlueprintWindow = Window & { __BLUEPRINT__?: BlueprintCanvas };

function twoTier(graph: ArchitectureGraph): ArchitectureGraph {
  return {
    ...graph,
    nodes: [
      { id: 'client', type: 'client_web', label: 'Client', position: { x: 0, y: 0 } },
      { id: 'lb', type: 'load_balancer', label: 'LB', position: { x: 300, y: 0 } },
    ],
    edges: [{ id: 'client-lb', from: 'client', to: 'lb', direction: 'forward' }],
    simulation: { ...graph.simulation!, running: true },
  };
}

describe('simulation workload controls drive the engine', () => {
  let host: HTMLElement;
  let container: HTMLElement;
  let blueprint: BlueprintCanvas;
  let nav: PhaseNavigation;

  const edgeTraffic = (): string | null | undefined =>
    host.querySelector('g[data-edge-id="client-lb"] [data-testid="edge-traffic"]')?.textContent;

  const mount = (mode: 'sandbox' | 'study'): void => {
    nav = mountPhaseNavigation(container, {
      mode,
      problemId: mode === 'sandbox' ? '__sandbox__' : 'url-shortener',
      canvas: host,
    });
    if (mode === 'study') {
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
    }
    blueprint.setGraph(twoTier(getGraph()));
  };

  beforeEach(() => {
    resetSessionStore();
    initGameState();
    document.body.innerHTML = '';
    host = document.createElement('div');
    container = document.createElement('div');
    document.body.append(host, container);
    blueprint = mountBlueprintCanvas(host);
    (window as BlueprintWindow).__BLUEPRINT__ = blueprint;
  });

  afterEach(() => {
    nav.destroy();
    blueprint.destroy();
    delete (window as BlueprintWindow).__BLUEPRINT__;
  });

  for (const mode of ['sandbox'] as const) {
    it(`header traffic slider changes totalRps and edge traffic (${mode})`, () => {
      mount(mode);
      const slider = container.querySelector<HTMLInputElement>('[data-testid="sim-traffic"]')!;
      slider.value = '500';
      slider.dispatchEvent(new Event('input'));

      expect(getGameState().liveMetrics?.totalRps).toBe(10_000);
      expect(edgeTraffic()).toBe('10k/s');
      expect(container.querySelector<HTMLInputElement>('[data-testid="workload-rps"]')!.value).toBe(
        '10000',
      );

      slider.value = '1000';
      slider.dispatchEvent(new Event('input'));
      expect(getGameState().liveMetrics?.totalRps).toBe(1_000_000);
      expect(edgeTraffic()).toBe('1 mi/s');
    });

    it(`workload RPS field changes totalRps, edge traffic and the slider (${mode})`, () => {
      mount(mode);
      const rps = container.querySelector<HTMLInputElement>('[data-testid="workload-rps"]')!;
      rps.value = '25000';
      rps.dispatchEvent(new Event('change'));

      expect(getGameState().liveMetrics?.totalRps).toBe(25_000);
      expect(edgeTraffic()).toBe('25k/s');
      expect(container.querySelector<HTMLInputElement>('[data-testid="sim-traffic"]')!.value).toBe('599');
      expect(container.querySelector<HTMLInputElement>('[data-testid="workload-readRps"]')!.value).toBe('20000');
    });
  }

  it('C4: in a mission the load is the mission load; the dock only keeps speed and Simular', () => {
    mount('study');
    expect(getGraph().simulation?.rps).toBe(12_800);
    expect(container.querySelector<HTMLElement>('[data-testid="sim-traffic"]')!.closest<HTMLElement>('.sdq-sim-controls__field')!.hidden).toBe(true);
    expect(container.querySelector('[data-testid="mission-load-rps"]')?.textContent).toContain('12.800');
    expect(container.querySelector<HTMLElement>('[data-testid="workload-rps"]')!.closest<HTMLElement>('div')!.hidden).toBe(true);
    blueprint.updateSimulation({ rps: 99_000 });
    expect(getGraph().simulation?.rps).toBe(12_800);
    container.querySelector<HTMLButtonElement>('[data-testid="sim-speed-5"]')!.click();
    expect(getGraph().simulation?.speed).toBe(5);
  });

  it('Reads vs Writes slider re-splits the total shown in the workload panel', () => {
    mount('sandbox');
    const rw = container.querySelector<HTMLInputElement>('[data-testid="sim-read-ratio"]')!;
    rw.value = '50';
    rw.dispatchEvent(new Event('input'));

    expect(getGameState().liveMetrics?.totalRps).toBe(1_000);
    expect(container.querySelector<HTMLInputElement>('[data-testid="workload-readRps"]')!.value).toBe('500');
    expect(container.querySelector<HTMLInputElement>('[data-testid="workload-writeRps"]')!.value).toBe('500');
  });
});

describe('simulation controls follow a loaded graph', () => {
  beforeEach(() => {
    resetSessionStore();
    initGameState();
    document.body.innerHTML = '';
  });

  it('resyncs Start/Stop, traffic and workload when a saved or shared graph is loaded', () => {
    const host = document.createElement('div');
    const container = document.createElement('div');
    document.body.append(host, container);
    const blueprint = mountBlueprintCanvas(host);
    (window as BlueprintWindow).__BLUEPRINT__ = blueprint;
    const nav = mountPhaseNavigation(container, { mode: 'sandbox', problemId: '__sandbox__', canvas: host });

    blueprint.setGraph({
      ...twoTier(getGraph()),
      simulation: { running: true, speed: 2, traffic: 1, readRatio: 70, rps: 25_000 },
    });

    expect(container.querySelector('[data-testid="sim-start"]')?.textContent).toBe(t('sim.stop'));
    expect(container.querySelector<HTMLInputElement>('[data-testid="sim-traffic"]')!.value).toBe('599');
    expect(container.querySelector<HTMLInputElement>('[data-testid="sim-read-ratio"]')!.value).toBe('70');
    expect(container.querySelector<HTMLInputElement>('[data-testid="workload-rps"]')!.value).toBe('25000');

    nav.destroy();
    blueprint.destroy();
    delete (window as BlueprintWindow).__BLUEPRINT__;
  });
});
