import { playWaveNow } from '../rogue/rogue-run.test-helper';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOONS, CURSES, describePrereq, getCurse, RELICS, ROGUE_RULES_V3, ROGUE_START_GRAPH, type ArchitectureGraph } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { createRogueController, type RogueController } from '../rogue/rogue-controller';
import { mountPhaseNavigation, type PhaseNavigation } from '../session/phase-navigation';
import { getGraph, resetSessionStore, setGraph } from '../session/session-store';
import { initGameState } from '../test-hook';
import { mountRogueCodex } from './rogue-codex';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

/** Round 3, one curse active (first card of the first Crossroads). */
function round3(): RogueController {
  const c = createRogueController({ start: { kind: 'free', seed: 24 }, mode: 'rogue', storage: memoryStorage(), testHook: false, trackFn: () => undefined });
  playWaveNow(c, ROGUE_START_GRAPH);
  playWaveNow(c, ROGUE_START_GRAPH);
  c.choose(0);
  expect(c.state()).toMatchObject({ status: 'building', round: 3 });
  return c;
}

const withReadCache = (g: ArchitectureGraph): ArchitectureGraph => ({
  ...g,
  nodes: [...g.nodes, { id: 'cache', type: 'cache_redis', label: 'Redis', position: { x: 500, y: 200 } }],
  edges: [...g.edges, { id: 'e-app-cache', from: 'app', to: 'cache', direction: 'forward' }],
});

describe('Códex (T20, RG-07)', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => document.body.replaceChildren());

  it('lists every curse, relic and Bênção of the ruleset', () => {
    const c = round3();
    const codex = mountRogueCodex(ROGUE_RULES_V3);
    document.body.append(codex.root);
    codex.update(c.state(), ROGUE_START_GRAPH);
    const total = CURSES.length + RELICS.length + BOONS.length;
    expect(codex.root.querySelector('[data-testid="codex-count"]')!.textContent).toBe(`${total} de ${total}`);
    expect(codex.root.querySelectorAll('[data-testid="codex-curses"] li')).toHaveLength(CURSES.length);
    expect(codex.root.querySelectorAll('[data-testid="codex-relics"] li')).toHaveLength(RELICS.length);
    expect(codex.root.querySelectorAll('[data-testid="codex-boons"] li')).toHaveLength(BOONS.length);
    const item = codex.root.querySelector('[data-testid="codex-curse-cache_stampede"]')!;
    expect(item.textContent).toContain('Rara');
    expect(item.textContent).toContain('grau máximo III');
    expect(item.textContent).toContain(describePrereq(getCurse('cache_stampede')!.prereq.anchor, 'pt'));
  });

  it('states: active with tier, may show up, locked with the generated requirement', () => {
    const c = round3();
    const active = c.state().curses[0]!;
    const codex = mountRogueCodex(ROGUE_RULES_V3);
    codex.update(c.state(), ROGUE_START_GRAPH);
    const badge = (id: string) => codex.root.querySelector(`[data-testid="${id}"] [data-testid="codex-badge"]`)!;
    expect(badge(`codex-curse-${active.curseId}`).textContent).toBe(`Ativa · grau ${['I', 'II', 'III'][active.tier - 1]}`);
    expect(badge('codex-curse-cache_stampede').textContent).toBe(`Bloqueada: falta ${describePrereq(getCurse('cache_stampede')!.prereq.anchor, 'pt')}`);
    expect(badge('codex-curse-traffic_surge').textContent).toBe('Pode aparecer');
    expect(badge('codex-relic-astrolabe').textContent).toBe('Pode vir como recompensa');
  });

  it('recomputes when the drawing changes', () => {
    const c = round3();
    const codex = mountRogueCodex(ROGUE_RULES_V3);
    codex.update(c.state(), ROGUE_START_GRAPH);
    const stateOf = () => codex.root.querySelector<HTMLElement>('[data-testid="codex-curse-cache_stampede"]')!.dataset.state;
    expect(stateOf()).toBe('locked');
    codex.update(c.state(), withReadCache(ROGUE_START_GRAPH));
    expect(stateOf()).toBe('can');
  });

  it('filters by family and by state', () => {
    const c = round3();
    const codex = mountRogueCodex(ROGUE_RULES_V3);
    codex.update(c.state(), ROGUE_START_GRAPH);
    const select = codex.root.querySelector<HTMLSelectElement>('[data-testid="codex-family"]')!;
    select.value = 'curse:cache_edge';
    select.dispatchEvent(new Event('change'));
    const ids = [...codex.root.querySelectorAll<HTMLElement>('li[data-testid]')].map((li) => li.dataset.testid!.replace('codex-curse-', ''));
    expect(ids.sort()).toEqual(CURSES.filter((d) => d.family === 'cache_edge').map((d) => d.id).sort());
    select.value = 'boon:vision';
    select.dispatchEvent(new Event('change'));
    expect(codex.root.querySelectorAll('li[data-testid^="codex-boon-"]')).toHaveLength(BOONS.filter((b) => b.family === 'vision').length);
    expect(codex.root.querySelectorAll('li[data-testid^="codex-curse-"]')).toHaveLength(0);
    select.value = 'all';
    select.dispatchEvent(new Event('change'));
    codex.root.querySelector<HTMLButtonElement>('[data-testid="codex-state-active"]')!.click();
    expect(codex.root.querySelector('[data-testid="codex-state-active"]')!.getAttribute('aria-pressed')).toBe('true');
    const active = [...codex.root.querySelectorAll<HTMLElement>('li[data-testid]')];
    expect(active.map((li) => li.dataset.state)).toEqual(active.map(() => 'active'));
    expect(active.map((li) => li.dataset.testid)).toContain(`codex-curse-${c.state().curses[0]!.curseId}`);
    codex.root.querySelector<HTMLButtonElement>('[data-testid="codex-state-locked"]')!.click();
    expect([...codex.root.querySelectorAll<HTMLElement>('li[data-testid]')].every((li) => li.dataset.state === 'locked')).toBe(true);
  });
});

describe('Códex tab in the run', () => {
  let container: HTMLDivElement;
  let nav: PhaseNavigation | null = null;
  let pending: (() => void) | null = null;
  beforeEach(() => {
    setLocale('pt-BR');
    resetSessionStore();
    initGameState();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    nav?.destroy();
    nav = null;
    container.remove();
  });

  it('is a panel tab and follows the drawing after the debounce', () => {
    const storage = memoryStorage();
    const c = createRogueController({ start: { kind: 'free', seed: 41 }, mode: 'rogue', storage });
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', storage, rogue: c, rogueTimer: { setTimeout: (fn: () => void) => ((pending = fn), 1), clearTimeout: () => void (pending = null) } });
    expect(document.querySelector('[data-testid="canvas-tab-codex"]')!.textContent).toBe('Códex');
    const badge = () => document.querySelector('[data-testid="codex-curse-cache_stampede"] [data-testid="codex-badge"]')!.textContent;
    expect(badge()).toContain('Bloqueada: falta Cache');
    setGraph(withReadCache(getGraph()));
    pending!();
    expect(badge()).toBe('Bloqueada: a partir da rodada 2');
  });
});
