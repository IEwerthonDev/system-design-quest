import { playWaveNow } from '../rogue/rogue-run.test-helper';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getBoon, ROGUE_START_GRAPH } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { createRogueController, type RogueController } from '../rogue/rogue-controller';
import { rubberDuck } from '../rogue/rogue-session';
import { mountPhaseNavigation, type PhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore } from '../session/session-store';
import { initGameState } from '../test-hook';
import { rogueBlessingScreen } from './rogue-boon';
import { mountRogueHud } from './rogue-hud';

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

/** Seed 123 with the start drawing and the first card at every Crossroads reaches a Bênção at the end of round 3 (seed 104 brings the Pato de borracha). */
function atBlessing(storage: Storage = memoryStorage(), seed = 123): RogueController {
  const c = createRogueController({ start: { kind: 'free', seed }, mode: 'rogue', storage, trackFn: () => undefined });
  for (let i = 0; i < 12 && c.status() !== 'blessing'; i++) {
    if (c.status() === 'crossroads') c.choose(0);
    else playWaveNow(c, ROGUE_START_GRAPH);
  }
  expect(c.status()).toBe('blessing');
  return c;
}

const key = (el: Element, k: string): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('Bênção screen (T29, RG-15.6)', () => {
  let host: HTMLElement;
  beforeEach(() => {
    setLocale('pt-BR');
    initGameState();
    host = document.createElement('div');
    document.body.append(host);
  });
  afterEach(() => host.remove());

  const mount = (c: RogueController) => rogueBlessingScreen(host, { controller: c, restart: vi.fn(), exit: vi.fn() });
  const radios = () => [...host.querySelectorAll<HTMLElement>('[role="radiogroup"] [role="radio"]')];
  const text = (ids: string | null) => (ids ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');

  it('is a radiogroup: name = Bênção, description = forecast impact + duration; __GAME_STATE__ shows the offer', () => {
    const c = atBlessing();
    mount(c);
    const offer = c.state().boonOffer!;
    expect(window.__GAME_STATE__.rogue!.boonOffer).toEqual(offer.cards.map((x) => x.boonId));
    const cards = radios();
    expect(cards).toHaveLength(offer.cards.length);
    cards.forEach((card, i) => {
      const card0 = offer.cards[i]!;
      expect(text(card.getAttribute('aria-labelledby'))).toBe(getBoon(card0.boonId)!.namePt);
      const desc = text(card.getAttribute('aria-describedby'));
      if (card0.preview) expect(desc).toMatch(/(Limpa|Ferida, −\d+) → (Limpa|Ferida, −\d+)/);
      expect(desc).toMatch(/onda|na hora|corrida|Encruzilhada/);
    });
  });

  it('arrows pick, Enter on the picked card accepts it; the HUD and the test hook show it with what is left', () => {
    const c = atBlessing();
    mount(c);
    const cards = radios();
    const accept = host.querySelector<HTMLButtonElement>('[data-testid="rogue-blessing-accept"]')!;
    expect(accept.disabled).toBe(true);
    key(cards[0]!, 'ArrowRight');
    key(cards[1]!, 'ArrowLeft');
    expect(cards[0]!.getAttribute('aria-checked')).toBe('true');
    const id = c.state().boonOffer!.cards[0]!.boonId;
    expect(accept.textContent).toBe(`Aceitar ${getBoon(id)!.namePt}`);
    key(cards[0]!, 'Enter');
    expect(c.state()).toMatchObject({ status: 'building', round: 4 });
    expect(window.__GAME_STATE__.rogue!.boons.map((b) => b.id)).toEqual([id]);
    const slot = document.createElement('div');
    const hudHost = document.createElement('div');
    document.body.append(slot, hudHost);
    const hud = mountRogueHud(slot, hudHost, { onStartWave: vi.fn(), onCurse: vi.fn() });
    hud.render(c.state(), null);
    const rows = [...hud.strip.querySelectorAll('.sdq-rogue-strip__row')];
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual(['rogue-strip-curses', 'rogue-strip-boons']);
    expect(rows[1]!.querySelector(`[data-testid="rogue-boon-chip-${id}"]`)!.textContent).toMatch(/· (até a onda \d+|corrida|\d+ usos?)$/);
    hud.destroy();
    slot.remove();
    hudHost.remove();
  });

  it('"Seguir sem bênção" shows its value, is always in reach and pays 10 × round', () => {
    const c = atBlessing();
    mount(c);
    const spoils = c.state().spoils;
    const round = c.state().round;
    const skip = host.querySelector<HTMLButtonElement>('[data-testid="rogue-blessing-skip"]')!;
    expect(skip.disabled).toBe(false);
    expect(host.querySelector('#rogue-blessing-skip-note')!.textContent).toBe(`Soma +${10 * round} ao espólio e volta ao desenho.`);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    radios()[0]!.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    skip.click();
    expect(c.state()).toMatchObject({ status: 'building', spoils: spoils + 10 * round, boons: [] });
  });

  it('each Bênção card says what it moves, its effect and the real-world lesson; the frame is the gold one', () => {
    const c = atBlessing();
    mount(c);
    expect(host.querySelector<HTMLElement>('[data-testid="rogue-blessing"]')!.dataset.kind).toBe('blessing');
    radios().forEach((card, i) => {
      const def = getBoon(c.state().boonOffer!.cards[i]!.boonId)!;
      expect(card.querySelector(`[data-testid="rogue-boon-${i}-hits"]`)!.textContent!.startsWith('Mexe em')).toBe(true);
      expect(card.querySelector(`[data-testid="rogue-boon-${i}-real"]`)!.textContent).toBe(`No mundo real${def.lessonPt}`);
    });
  });

  it('rarity comes as word + shape, and the duration as text with the waves it covers', () => {
    const c = atBlessing();
    mount(c);
    radios().forEach((card, i) => {
      const def = getBoon(c.state().boonOffer!.cards[i]!.boonId)!;
      const rar = card.querySelector('.sdq-ri-rar')!;
      expect(rar.textContent).toBe({ common: 'Comum', rare: 'Rara', legendary: 'Lendária' }[def.rarity]);
      expect(rar.querySelector('svg')).not.toBeNull();
      const dur = card.querySelector('[data-testid$="-duration"]')!;
      if (def.duration.kind === 'waves') {
        expect(dur.textContent).toContain(def.duration.n === 1 ? '1 onda' : `${def.duration.n} ondas`);
        expect(dur.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe(`Vale nas ondas ${Array.from({ length: def.duration.n }, (_, k) => 4 + k).join(', ')}`);
      }
    });
  });
});

describe('Pato de borracha on the canvas (T29)', () => {
  let container: HTMLDivElement;
  let nav: PhaseNavigation | null = null;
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
    document.querySelectorAll('.sdq-node, [data-testid^="rogue-"]').forEach((el) => el.remove());
  });

  it('marks the node that gives way first (data-duck) while it acts and drops the mark when it expires', () => {
    const storage = memoryStorage();
    const c = atBlessing(storage, 104);
    const index = c.state().boonOffer!.cards.findIndex((x) => x.boonId === 'rubber_duck');
    expect(index).toBeGreaterThanOrEqual(0);
    c.bless(index);
    for (const n of ROGUE_START_GRAPH.nodes) {
      const node = document.createElement('div');
      node.className = 'sdq-node';
      node.dataset.nodeId = n.id;
      document.body.append(node);
    }
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', storage, rogue: c, rogueTimer: { setTimeout: () => 1, clearTimeout: () => undefined } });
    const marked = [...document.querySelectorAll<HTMLElement>('.sdq-node[data-duck="true"]')];
    expect(marked).toHaveLength(1);
    const expected = rubberDuck(c.state(), c.forecast(c.workingGraph()), c.workingGraph())!;
    expect(marked[0]!.dataset.nodeId).toBe(expected.nodeId);
    expect(window.__GAME_STATE__.rogue!.duck).toBe(expected.nodeId);
    expect(document.querySelector('[data-testid="rogue-duck"]')!.textContent).toMatch(/^Pato de borracha: .+ (cede primeiro na próxima onda, (aos \d+ s|já no começo)|é o nó mais carregado)/);
    document.querySelector<HTMLButtonElement>('[data-testid="rogue-start-wave"]')!.click();
    expect(document.querySelector('.sdq-node[data-duck]')).toBeNull();
    c.finishWave();
    expect(c.state().boons.some((b) => b.boonId === 'rubber_duck')).toBe(false);
    if (c.status() === 'crossroads') c.choose(0);
    expect(document.querySelector('.sdq-node[data-duck]')).toBeNull();
    expect(window.__GAME_STATE__.rogue!.duck).toBeNull();
  });
});
