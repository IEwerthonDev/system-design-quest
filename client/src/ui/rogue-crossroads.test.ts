import { playWaveNow } from '../rogue/rogue-run.test-helper';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurse, ROGUE_START_GRAPH, type RunState } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { createRogueController, type RogueController } from '../rogue/rogue-controller';
import { rogueCrossroadsScreen } from './rogue-crossroads';
import { ROGUE_CARD_EVENT, type RogueCardEventDetail } from './rogue-offer';
import { mountRogueWave, segmentState } from './rogue-wave';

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

function atCrossroads(seed: number): RogueController {
  const c = createRogueController({ start: { kind: 'free', seed }, mode: 'rogue', storage: memoryStorage(), testHook: false, trackFn: () => undefined });
  while (c.status() === 'building') playWaveNow(c, ROGUE_START_GRAPH);
  expect(c.status()).toBe('crossroads');
  return c;
}

const key = (el: Element, k: string): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

describe('Encruzilhada (T19, RG-12)', () => {
  let host: HTMLElement;
  beforeEach(() => {
    setLocale('pt-BR');
    host = document.createElement('div');
    document.body.append(host);
  });
  afterEach(() => host.remove());

  const mount = (c: RogueController) => rogueCrossroadsScreen(host, { controller: c, restart: vi.fn(), exit: vi.fn() });
  const radios = () => [...host.querySelectorAll<HTMLElement>('[role="radiogroup"] [role="radio"]')];
  const text = (ids: string | null) => (ids ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');

  it('3 cards form a radiogroup: name = curse, description = impact + reward', () => {
    const c = atCrossroads(24);
    mount(c);
    const cards = radios();
    expect(cards).toHaveLength(3);
    const offer = c.state().offer!;
    cards.forEach((card, i) => {
      const def = getCurse(offer.cards[i]!.curseId)!;
      expect(text(card.getAttribute('aria-labelledby'))).toBe(def.namePt);
      const desc = text(card.getAttribute('aria-describedby'));
      expect(desc).toMatch(/Limpa no desenho atual|Ferida, −\d+ de Integridade/);
      expect(desc).toContain('Recompensa');
    });
    expect(cards.map((c) => c.tabIndex)).toEqual([0, -1, -1]);
  });

  it('arrows move and select, Home/End jump, Enter on the picked card confirms', () => {
    const c = atCrossroads(24);
    mount(c);
    const cards = radios();
    const choose = host.querySelector<HTMLButtonElement>('[data-testid="rogue-crossroads-choose"]')!;
    expect(choose.disabled).toBe(true);
    key(cards[0]!, 'ArrowDown');
    expect(cards[1]!.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(cards[1]);
    key(cards[1]!, 'ArrowLeft');
    key(cards[0]!, 'ArrowUp');
    expect(cards[2]!.getAttribute('aria-checked')).toBe('true');
    key(cards[2]!, 'Home');
    expect(cards[0]!.getAttribute('aria-checked')).toBe('true');
    expect(choose.disabled).toBe(false);
    expect(choose.textContent).toBe(`Escolher ${getCurse(c.state().offer!.cards[0]!.curseId)!.namePt}`);
    key(cards[0]!, 'End');
    const picked = c.state().offer!.cards[2]!.curseId;
    key(cards[2]!, 'Enter');
    expect(c.state().curses.map((x) => x.curseId)).toContain(picked);
  });

  it('each card teaches: what it moves, the concrete effect and why it happens in real life', () => {
    const c = atCrossroads(24);
    mount(c);
    radios().forEach((card, i) => {
      const def = getCurse(c.state().offer!.cards[i]!.curseId)!;
      expect(card.querySelector(`[data-testid="rogue-card-${i}-hits"]`)!.textContent).toMatch(/^Mexe em(carga|falhas|capacidade|latência|limite do SLO|custo|Grimório)$/);
      expect(card.querySelector('.sdq-rc__effect')!.textContent).toBe(def.effectPt);
      expect(card.querySelector(`[data-testid="rogue-card-${i}-real"]`)!.textContent).toBe(`No mundo real${def.realPt}`);
      expect(card.querySelector('.sdq-rc__facts')!.textContent).toContain(def.counterPt);
    });
  });

  it('Enter on the card already picked (by click) confirms; a second Enter on another card only moves the pick', () => {
    const c = atCrossroads(24);
    mount(c);
    const cards = radios();
    cards[1]!.click();
    key(cards[2]!, 'Enter');
    expect(cards[2]!.getAttribute('aria-checked')).toBe('true');
    expect(c.status()).toBe('crossroads');
    cards[1]!.click();
    const picked = c.state().offer!.cards[1]!.curseId;
    key(cards[1]!, 'Enter');
    expect(c.state().curses.map((x) => x.curseId)).toContain(picked);
  });

  it('arrow keys from outside the cards bring focus to the pick (first card when none)', () => {
    const c = atCrossroads(24);
    mount(c);
    const root = host.querySelector<HTMLElement>('[data-testid="rogue-crossroads"]')!;
    root.querySelector('h1')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(radios()[0]);
    expect(radios()[0]!.getAttribute('aria-checked')).toBe('true');
  });

  it('fires rogue:card-shown, -selected and -confirmed with kind and id for the effects layer', () => {
    const c = atCrossroads(24);
    const seen: [string, RogueCardEventDetail][] = [];
    const names = [ROGUE_CARD_EVENT.shown, ROGUE_CARD_EVENT.selected, ROGUE_CARD_EVENT.confirmed];
    const listen = (ev: Event): void => void seen.push([ev.type, (ev as CustomEvent<RogueCardEventDetail>).detail]);
    for (const n of names) document.addEventListener(n, listen);
    rogueCrossroadsScreen(host, { controller: c, restart: vi.fn(), exit: vi.fn(), reducedMotion: () => true });
    const ids = c.state().offer!.cards.map((x) => x.curseId);
    expect(seen.filter(([n]) => n === 'rogue:card-shown').map(([, d]) => d.id)).toEqual(ids);
    key(radios()[0]!, 'ArrowRight');
    host.querySelector<HTMLButtonElement>('[data-testid="rogue-crossroads-choose"]')!.click();
    for (const n of names) document.removeEventListener(n, listen);
    const tail = seen.slice(ids.length).map(([n, d]) => [n, d.kind, d.id, d.index]);
    expect(tail).toEqual([
      ['rogue:card-selected', 'curse', ids[1], 1],
      ['rogue:card-confirmed', 'curse', ids[1], 1],
    ]);
    expect(c.state().curses.map((x) => x.curseId)).toContain(ids[1]);
  });

  it('"Ver o desenho" hides the cards and gives the board back; Esc or a second press brings them back', () => {
    const c = atCrossroads(24);
    mount(c);
    const root = host.querySelector<HTMLElement>('[data-testid="rogue-crossroads"]')!;
    const peek = host.querySelector<HTMLButtonElement>('[data-testid="rogue-crossroads-peek"]')!;
    expect(peek.closest('footer')).not.toBeNull();
    peek.click();
    expect(root.hasAttribute('data-peek')).toBe(true);
    expect(peek.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector<HTMLElement>('.sdq-ri__scroll')!.inert).toBe(true);
    expect(peek.textContent).toBe('Voltar às cartas');
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    peek.dispatchEvent(esc);
    expect(root.hasAttribute('data-peek')).toBe(false);
    expect(host.querySelector<HTMLElement>('.sdq-ri__scroll')!.inert).toBe(false);
    peek.click();
    peek.click();
    expect(root.hasAttribute('data-peek')).toBe(false);
  });

  it('cash-out and the choice stay outside the cards', () => {
    const c = atCrossroads(24);
    mount(c);
    const group = host.querySelector('[role="radiogroup"]')!;
    for (const id of ['rogue-crossroads-cashout', 'rogue-crossroads-choose']) expect(group.contains(host.querySelector(`[data-testid="${id}"]`))).toBe(false);
  });

  it('Esc does not close; "Sacar e encerrar" is always in reach and ends the run', () => {
    const c = atCrossroads(25);
    mount(c);
    const root = host.querySelector<HTMLElement>('[data-testid="rogue-crossroads"]')!;
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    radios()[0]!.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    expect(host.contains(root)).toBe(true);
    const cash = host.querySelector<HTMLButtonElement>('[data-testid="rogue-crossroads-cashout"]')!;
    expect(cash.disabled).toBe(false);
    expect(cash.closest('footer')).not.toBeNull();
    expect(host.querySelector('#rogue-crossroads-cash-note')!.textContent).toContain(c.state().spoils.toLocaleString('pt-BR'));
    cash.click();
    expect(c.state()).toMatchObject({ status: 'ended', result: 'cashout' });
  });

  it('is modal: what is behind is inert and hidden while it is open, and comes back after', () => {
    const behind = document.createElement('button');
    host.append(behind);
    const c = atCrossroads(24);
    const screen = mount(c);
    const late = document.createElement('div');
    host.append(late);
    return Promise.resolve().then(() => {
      expect(behind.getAttribute('aria-hidden')).toBe('true');
      expect(late.getAttribute('aria-hidden')).toBe('true');
      screen.destroy();
      expect(behind.hasAttribute('aria-hidden')).toBe(false);
      expect(late.hasAttribute('aria-hidden')).toBe(false);
    });
  });

  it('rarity and danger come as word + icon, never colour alone', () => {
    const c = atCrossroads(24);
    mount(c);
    const words = ['Comum', 'Mágica', 'Rara', 'Única'];
    radios().forEach((card, i) => {
      const def = getCurse(c.state().offer!.cards[i]!.curseId)!;
      const rar = card.querySelector('.sdq-ri-rar')!;
      expect(words).toContain(rar.textContent);
      expect(rar.querySelector('svg')).not.toBeNull();
      const danger = card.querySelector('[data-testid$="-danger"]')!;
      expect(danger.textContent).toContain(`Perigo ${def.danger} de 5`);
      expect(danger.querySelector('svg')).not.toBeNull();
    });
  });

  it('the run track shows the played rounds, the next one and the load of the ones to come', () => {
    const c = atCrossroads(24);
    mount(c);
    const cells = [...host.querySelectorAll('[data-testid="rogue-screen-track"] li')];
    expect(cells).toHaveLength(10);
    expect(cells[0]!.getAttribute('aria-label')).toMatch(/^Rodada 1: (Limpa|Ferida, −\d+)$/);
    expect(cells[2]!.getAttribute('aria-label')).toBe('Rodada 3: a próxima onda, 2.100 RPS');
  });

  it('the Fate die adds "Trocar a mão" while the cycle still has its reroll', () => {
    const c = atCrossroads(24);
    const state = c.state();
    const withDie: RunState = { ...state, relics: [{ relicId: 'fate_die', since: 1, charges: null }], rerollsUsedThisCycle: 0 };
    rogueCrossroadsScreen(host, { controller: { ...c, state: () => withDie }, restart: vi.fn(), exit: vi.fn() });
    expect(host.querySelector('[data-testid="rogue-crossroads-reroll"]')!.textContent).toBe('Trocar a mão');
  });
});

describe('wave strip (T19)', () => {
  let host: HTMLElement;
  beforeEach(() => {
    setLocale('pt-BR');
    host = document.createElement('div');
    document.body.append(host);
  });
  afterEach(() => host.remove());

  const recorded = () => {
    const c = createRogueController({ start: { kind: 'free', seed: 31 }, mode: 'rogue', storage: memoryStorage(), testHook: false, trackFn: () => undefined });
    playWaveNow(c, ROGUE_START_GRAPH);
    return { record: c.lastRound()!, state: c.state() };
  };

  it('draws one segment per stretch of the wave, each with its state in words', () => {
    const { record, state } = recorded();
    const wave = mountRogueWave(host, { reducedMotion: () => true, lingerMs: 0 });
    wave.play(record, state, () => undefined);
    const segs = host.querySelectorAll<HTMLElement>('.sdq-rwave__seg');
    expect(segs).toHaveLength(record.wave.segments.length);
    record.wave.segments.forEach((s, i) => expect(segs[i]!.dataset.state).toBe(segmentState(s, record.wave.slo)));
    expect(host.querySelectorAll('[data-testid="rogue-wave-segments"] li')).toHaveLength(segs.length);
    expect(host.querySelector('[data-testid="rogue-wave-segments"] li')!.textContent).toMatch(/^0–\d+ s: .+, disponibilidade .+%, p99 \d+ ms · (folga|no limite|falhando)/);
  });

  it('the result is on screen at once and done runs right away', () => {
    const { record, state } = recorded();
    const done = vi.fn();
    const wave = mountRogueWave(host, { reducedMotion: () => false, lingerMs: 0 });
    wave.play(record, state, done);
    expect(done).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-testid="rogue-wave-outcome"]')!.textContent).toMatch(/^(Limpa · \+[\d.]+|Ferida · −\d+ · \+[\d.]+)$/);
    expect(wave.playing()).toBe(false);
  });

  it('before the wave the timeline marks the peaks of the profile; during it the playhead and the damage so far', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 31 }, mode: 'rogue', storage: memoryStorage(), testHook: false, trackFn: () => undefined });
    const wave = mountRogueWave(host, { reducedMotion: () => true, lingerMs: 0 });
    wave.setRules(c.rules);
    const forecast = c.forecast(ROGUE_START_GRAPH)!;
    wave.preview(forecast, 1);
    const peaks = host.querySelectorAll('[data-testid="rogue-wave-mark-peak"]');
    expect(peaks).toHaveLength(c.rules.wave.profile.filter((p) => p.peak).length);
    expect((peaks[0] as HTMLElement).title).toMatch(/^0:\d\d · pico \+\d+%$/);
    expect(host.querySelector('[data-testid="rogue-wave-track"]')!.getAttribute('aria-label')).toContain('pico');
    wave.live({ wave: forecast, t: 30.4, soFar: { t: 30.4, budgetUsedPct: 0, p99BreachS: 0, costUsd: 300, damage: 0 }, paused: false, speed: 'fast' });
    expect(host.querySelector('[data-testid="rogue-wave-clock"]')!.textContent).toBe('0:30 / 1:00');
    expect(host.querySelector<HTMLElement>('[data-testid="rogue-wave-head"]')!.style.left).toBe('50%');
    expect(host.querySelectorAll('.sdq-rwave__seg[data-future]').length).toBeGreaterThan(0);
    expect(host.querySelector('[data-testid="rogue-wave-outcome"]')!.textContent).toBe('Segurando');
    wave.live({ wave: forecast, t: 40, soFar: { t: 40, budgetUsedPct: 180, p99BreachS: 12, costUsd: 300, damage: 18 }, paused: true, speed: 'normal' });
    expect(host.querySelector('[data-testid="rogue-wave-outcome"]')!.textContent).toBe('Dano até agora: 18');
    expect(host.querySelector('[data-testid="rogue-wave-clock"]')!.textContent).toContain('pausada');
  });
});
