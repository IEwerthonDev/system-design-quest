import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '@sdq/shared';
import { mountBlueprintCanvas } from '../blueprint/blueprint-canvas';
import { createSession, resetSessionStore } from '../session/session-store';
import { initGameState } from '../test-hook';
import { mountVersionsDrawer, versionTitle, versionWhen } from './versions-drawer';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

const n = (id: string, type: ComponentNode['type'], x: number, extra: Partial<ComponentNode> = {}): ComponentNode =>
  ({ id, type, label: id, replicas: 1, position: { x, y: 0 }, ...extra }) as ComponentNode;
const e = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });
const plain: ArchitectureGraph = {
  nodes: [n('client', 'client_web', 0), n('lb', 'load_balancer', 200), n('app', 'app_server', 400, { replicas: 8 }), n('db', 'sql_db', 600, { label: 'Postgres' })],
  edges: [e('client', 'lb'), e('lb', 'app'), e('app', 'db')],
  simulation: { running: false, speed: 1, traffic: 3, readRatio: 90 },
};
const cached: ArchitectureGraph = {
  nodes: [...plain.nodes, n('cache', 'cache_redis', 500, { config: { kind: 'cache', hitRate: 90, eviction: 'lru', maxMemoryGb: 4 } })],
  edges: [e('client', 'lb'), e('lb', 'app'), e('app', 'cache'), e('cache', 'db')],
  simulation: plain.simulation,
};

describe('versions drawer + compare view (F2)', () => {
  let host: HTMLElement;
  let storage: MemoryStorage;
  beforeEach(() => {
    resetSessionStore();
    initGameState();
    createSession('url-shortener', 'study');
    document.body.innerHTML = '';
    host = document.createElement('div');
    document.body.append(host);
    storage = new MemoryStorage();
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('AC6: Restore puts the version back as exactly one undoable history step', () => {
    const canvas = mountBlueprintCanvas(host);
    canvas.setGraph(plain);
    const drawer = mountVersionsDrawer(host, { scope: 'url-shortener', getGraph: () => canvas.getGraph(), getLocale: () => 'pt-BR', storage, onRestore: (g) => canvas.setGraph(g) });
    const sealed = drawer.seal()!;
    canvas.setGraph(cached);
    drawer.open();
    host.querySelector<HTMLInputElement>(`[data-testid="version-pick-${sealed.id}"]`)!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="versions-compare"]')!.click();
    const view = document.querySelector('[data-testid="compare-view"]')!;
    expect(view.querySelector('[data-testid="compare-restore-b"]')).toBeNull();
    view.querySelector<HTMLButtonElement>('[data-testid="compare-restore-a"]')!.click();
    expect(canvas.getGraph().nodes.map((x) => x.id)).toEqual(plain.nodes.map((x) => x.id));
    expect(document.querySelector('[data-testid="compare-view"]')).toBeNull();
    expect(canvas.undo()).toBe(true);
    expect(canvas.getGraph().nodes.some((x) => x.id === 'cache')).toBe(true);
    canvas.destroy();
  });

  it('CANVAS-V2 §5: the version title never repeats the time; the meta says "hoje, 14:32"', () => {
    const at = new Date(2026, 11, 5, 14, 32).toISOString();
    expect(versionTitle({ name: 'Submetida · 14:32', createdAt: at })).toBe('Submetida');
    expect(versionTitle({ name: 'v2 com cache', createdAt: at })).toBe('v2 com cache');
    expect(versionWhen(at, new Date(2026, 11, 5, 18, 0))).toBe('hoje, 14:32');
    expect(versionWhen(at, new Date(2026, 11, 7, 9, 0))).toBe('05/12, 14:32');
  });

  it('CANVAS-V2 §4: the comparison keeps Fechar and Restaurar in a fixed footer under a scrolling body', () => {
    let graph = plain;
    const drawer = mountVersionsDrawer(host, { scope: 'q', getGraph: () => graph, getLocale: () => 'pt-BR', storage, onRestore: () => undefined });
    const a = drawer.seal()!;
    graph = cached;
    const b = drawer.seal()!;
    drawer.open();
    host.querySelector<HTMLInputElement>(`[data-testid="version-pick-${a.id}"]`)!.click();
    host.querySelector<HTMLInputElement>(`[data-testid="version-pick-${b.id}"]`)!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="versions-compare"]')!.click();
    const view = document.querySelector<HTMLElement>('[data-testid="compare-view"]')!;
    const card = view.firstElementChild as HTMLElement;
    expect(card.lastElementChild?.className).toBe('sdq-compare__actions');
    expect(card.querySelector('.sdq-compare__body table')).toBeTruthy();
    const css = document.getElementById('sdq-compare-styles')!.textContent!;
    expect(css).toMatch(/\.sdq-compare__card \{[^}]*max-height: calc\(100dvh - 48px\)/);
    expect(css).toMatch(/\.sdq-compare__body \{[^}]*overflow-y: auto/);
    view.querySelector<HTMLButtonElement>('[data-testid="compare-done"]')!.click();
    expect(document.querySelector('[data-testid="compare-view"]')).toBeNull();
  });

  it('AC7: the better cell is marked by attribute and sr-only text, not colour only', () => {
    let graph = plain;
    const drawer = mountVersionsDrawer(host, { scope: 'q', getGraph: () => graph, getLocale: () => 'pt-BR', storage, onRestore: () => undefined });
    const a = drawer.seal()!;
    graph = cached;
    const b = drawer.seal()!;
    drawer.open();
    host.querySelector<HTMLInputElement>(`[data-testid="version-pick-${a.id}"]`)!.click();
    host.querySelector<HTMLInputElement>(`[data-testid="version-pick-${b.id}"]`)!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="versions-compare"]')!.click();
    const better = document.querySelector<HTMLElement>('[data-testid="compare-readP99-b"]')!;
    expect(better.dataset.better).toBe('true');
    expect(better.querySelector('.sr-only')?.textContent).toContain('melhor');
    expect(document.querySelector('[data-testid="compare-readP99-a"]')!.hasAttribute('data-better')).toBe(false);
    expect(document.querySelector('[data-testid="compare-workload"]')!.textContent).toContain('RPS');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('[data-testid="compare-view"]')).toBeNull();
  });

  it('picking a third version drops the oldest pick; compare is disabled with nothing picked', () => {
    let graph = plain;
    const drawer = mountVersionsDrawer(host, { scope: 'q', getGraph: () => graph, getLocale: () => 'en', storage, onRestore: () => undefined });
    const ids = [drawer.seal()!, (graph = cached, drawer.seal()!), drawer.seal()!].map((v) => v.id);
    drawer.open();
    expect(host.querySelector<HTMLButtonElement>('[data-testid="versions-compare"]')!.disabled).toBe(true);
    for (const id of ids) host.querySelector<HTMLInputElement>(`[data-testid="version-pick-${id}"]`)!.click();
    const checked = [...host.querySelectorAll<HTMLInputElement>('[data-testid^="version-pick-"]')].filter((x) => x.checked);
    expect(checked).toHaveLength(2);
    expect(host.querySelector<HTMLInputElement>(`[data-testid="version-pick-${ids[0]}"]`)!.checked).toBe(false);
  });

  it('refuses to seal an empty canvas with a visible message', () => {
    const drawer = mountVersionsDrawer(host, { scope: 'q', getGraph: () => ({ nodes: [], edges: [] }), getLocale: () => 'pt-BR', storage, onRestore: () => undefined });
    drawer.open();
    host.querySelector<HTMLButtonElement>('[data-testid="versions-seal"]')!.click();
    expect(host.querySelector('[data-testid="versions-status"]')!.textContent).toContain('Desenhe algo');
    expect(drawer.count()).toBe(0);
  });
});
