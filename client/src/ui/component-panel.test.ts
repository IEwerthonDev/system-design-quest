import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph, SimulationSettings } from '@sdq/shared';
import { mountBlueprintCanvas } from '../blueprint/blueprint-canvas';
import { createSession, resetSessionStore } from '../session/session-store';
import { initGameState } from '../test-hook';
import { mountComponentPanel } from './component-panel';
import { mountLoadPopover } from './load-popover';
import { mountCanvasLayout } from './canvas-layout';
import { mountSessionHeader } from './session-header';

describe('Componente tab (B2)', () => {
  beforeEach(() => {
    resetSessionStore();
    initGameState();
    createSession('url-shortener', 'study');
    document.body.innerHTML = '';
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('follows the canvas selection and edits replicas, config and delete through the canvas', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = mountBlueprintCanvas(host);
    const graph: ArchitectureGraph = {
      nodes: [{ id: 'app', type: 'app_server', label: 'App Server', replicas: 2, position: { x: 10, y: 10 } }],
      edges: [],
    };
    canvas.setGraph(graph);
    const panel = mountComponentPanel({
      getGraph: () => canvas.getGraph(),
      onReplicas: (id, n) => canvas.setNodeReplicas!(id, n),
      onConfigure: vi.fn(),
      onDelete: (id) => canvas.deleteNode!(id),
    });
    document.body.append(panel.root);
    const seen: Array<string | null> = [];
    canvas.onSelectionChange!((id) => {
      seen.push(id);
      panel.render(id);
    });
    const body = host.querySelector<HTMLElement>('[data-node-id="app"] .sdq-node__body')!;
    const down = new MouseEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 20 }) as MouseEvent & { pointerId: number };
    Object.defineProperty(down, 'pointerId', { value: 1 });
    body.dispatchEvent(down);
    expect(canvas.getSelectedNodeId!()).toBe('app');
    expect(seen.at(-1)).toBe('app');
    const plus = panel.root.querySelector<HTMLButtonElement>('[data-testid="component-replicas-plus"]')!;
    plus.click();
    expect(canvas.getGraph().nodes[0]!.replicas).toBe(3);
    panel.render('app');
    expect(panel.root.querySelector('[data-testid="component-replicas"]')!.textContent).toBe('3');
    expect(canvas.undo()).toBe(true);
    expect(canvas.getGraph().nodes[0]!.replicas).toBe(2);
    panel.root.querySelector<HTMLButtonElement>('[data-testid="component-delete"]')!.click();
    expect(canvas.getGraph().nodes).toHaveLength(0);
    expect(seen.at(-1)).toBeNull();
    canvas.destroy();
  });

  it('canvas layout hides and shows a tab, falling back from a hidden selected tab', () => {
    const shell = document.createElement('div');
    document.body.append(shell);
    const header = mountSessionHeader(shell, 'Q');
    const a = document.createElement('div');
    const b = document.createElement('div');
    const layout = mountCanvasLayout(shell, {
      header,
      tabs: [
        { id: 'findings', labelKey: 'panel.findings', root: a },
        { id: 'component', labelKey: 'panel.component', root: b },
      ],
      simControls: document.createElement('div'),
      menuItems: [],
      onOpenPalette: () => undefined,
      isPhone: () => false,
    });
    layout.setActive(true);
    layout.selectTab('component');
    layout.setTabHidden('component', true);
    expect(shell.querySelector<HTMLElement>('[data-testid="canvas-tab-component"]')!.hidden).toBe(true);
    expect(layout.getSelectedTab()).toBe('findings');
    const css = document.getElementById('sdq-canvas-layout-styles')!.textContent!;
    expect(css).toMatch(/min-width: 1101px\) and \(max-width: 1279px\)/);
    layout.destroy();
  });
});

describe('Carga popover in the dock', () => {
  it('reads and writes the read/write split, users and SLO', () => {
    document.body.innerHTML = '';
    let sim: SimulationSettings = { running: false, speed: 1, traffic: 1, readRatio: 80 };
    const onChange = vi.fn((p: Partial<SimulationSettings>) => {
      sim = { ...sim, ...p };
    });
    const host = document.createElement('div');
    document.body.append(host);
    const pop = mountLoadPopover(host, { getSettings: () => sim, onChange });
    expect(host.querySelector('[data-testid="dock-load"]')!.textContent).toContain('80/20');
    host.querySelector<HTMLButtonElement>('[data-testid="dock-load"]')!.click();
    expect(pop.isOpen()).toBe(true);
    const range = host.querySelector<HTMLInputElement>('[data-testid="dock-load-reads"]')!;
    range.value = '90';
    range.dispatchEvent(new Event('input'));
    expect(onChange).toHaveBeenCalledWith({ readRatio: 90 });
    expect(host.querySelector('[data-testid="dock-load"]')!.textContent).toContain('90/10');
    const slo = host.querySelector<HTMLInputElement>('[data-testid="dock-load-slo"]')!;
    slo.value = '99.95';
    slo.dispatchEvent(new Event('change'));
    expect(onChange).toHaveBeenCalledWith({ targetAvailability: 99.95 });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(pop.isOpen()).toBe(false);
    pop.destroy();
  });
});
