import type { VictorySpoils } from '@sdq/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n/locale';
import { initGameState } from '../test-hook';
import type { FxEvent } from '../vfx/fx-events';
import { lootView } from './loot-view';
import { mountVictoryScreen, VICTORY_TIMING, type VictoryActions } from './victory-screen';

const SPOILS: VictorySpoils = {
  missionId: 'url-shortener',
  score: 92,
  stars: [
    { id: 'b1', done: true, fresh: true },
    { id: 'b2', done: false, fresh: false },
    { id: 'plan', done: true, fresh: false },
  ],
  loot: [
    { kind: 'seal', missionId: 'url-shortener', first: true },
    { kind: 'gauge', metric: 'p99', value: 120, target: 200, cmp: 'lte' },
    { kind: 'xp', amount: 140, parts: { mission: 110, stars: 30, followUps: 0, estimate: 0, achievements: 0, other: 0 } },
    { kind: 'mission', missionId: 'rate-limiter' },
    { kind: 'runes', missionId: 'rate-limiter', runes: ['api_gateway', 'rate_limiter'] },
  ],
};

function mount(opts: { still?: boolean; spoils?: VictorySpoils; actions?: Partial<VictoryActions>; boss?: boolean } = {}) {
  const events: FxEvent[] = [];
  const timers: Array<{ at: number; fn: () => void; on: boolean }> = [];
  let clock = 0;
  const host = document.createElement('div');
  document.body.append(host);
  const actions: VictoryActions = { details: vi.fn(), next: vi.fn(), review: vi.fn(), replay: vi.fn(), ...opts.actions };
  const screen = mountVictoryScreen(host, {
    spoils: opts.spoils ?? SPOILS,
    missionName: 'Encurtador de links',
    starTitle: (id) => `Estrela ${id}`,
    boss: opts.boss,
    still: () => opts.still ?? false,
    emit: (e) => void events.push(e),
    actions,
    locale: () => 'pt-BR',
    schedule: (ms, fn) => {
      const timer = { at: clock + ms, fn, on: true };
      timers.push(timer);
      return () => void (timer.on = false);
    },
  });
  const advance = (ms: number): void => {
    clock += ms;
    for (const timer of [...timers].sort((a, b) => a.at - b.at)) {
      if (timer.on && timer.at <= clock) {
        timer.on = false;
        timer.fn();
      }
    }
  };
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const shown = (sel: string) => [...host.querySelectorAll<HTMLElement>(sel)].filter((e) => e.dataset.shown === 'true').length;
  return { host, screen, events, advance, q, actions, shown };
}

const total = (): number =>
  VICTORY_TIMING.introMs + VICTORY_TIMING.scoreMs + SPOILS.stars.length * VICTORY_TIMING.starMs + SPOILS.loot.length * VICTORY_TIMING.lootMs + 200;

describe('tela de vitória (AD-119)', () => {
  beforeEach(() => {
    setLocale('pt-BR');
    initGameState();
  });
  afterEach(() => document.body.replaceChildren());

  it('abre com o selo e a fanfarra; a nota sobe, as estrelas acendem e o espólio vem um a um, cada um com som', () => {
    const s = mount();
    expect(s.events[0]).toEqual({ kind: 'mission.victory', missionId: 'url-shortener', boss: false });
    expect(s.q('victory-title')!.textContent).toBe('Vitória!');
    expect(s.q('victory-score')!.textContent).toBe('0');
    expect(s.shown('.sdq-victory__item')).toBe(0);
    s.advance(VICTORY_TIMING.introMs + VICTORY_TIMING.scoreMs);
    expect(s.q('victory-score')!.textContent).toBe('92');
    s.advance(SPOILS.stars.length * VICTORY_TIMING.starMs);
    expect(s.shown('.sdq-victory__star')).toBe(3);
    const starSounds = s.events.filter((e) => e.kind === 'mission.loot');
    expect(starSounds).toHaveLength(2);
    s.advance(VICTORY_TIMING.lootMs);
    expect(s.shown('.sdq-victory__item')).toBe(1);
    expect(window.__GAME_STATE__.victory).toMatchObject({ state: 'revealing', revealed: 1 });
    s.advance(total());
    expect(s.shown('.sdq-victory__item')).toBe(SPOILS.loot.length);
    expect(s.events.filter((e) => e.kind === 'mission.loot')).toHaveLength(2 + SPOILS.loot.length);
    expect(s.screen.isDone()).toBe(true);
    expect(s.q('victory-skip')!.hidden).toBe(true);
    expect(document.activeElement).toBe(s.q('victory-next'));
    expect(window.__GAME_STATE__.victory).toMatchObject({ state: 'done', revealed: SPOILS.loot.length, loot: ['seal', 'gauge', 'xp', 'mission', 'runes'], stars: 2 });
  });

  it('o espólio diz o que é em palavras: selo, métrica com a meta, XP, missão aberta e runas', () => {
    const s = mount({ still: true });
    const text = (kind: string) => s.q(`victory-loot-${kind}`)!.textContent;
    expect(text('seal')).toContain('Selo: Encurtador de links');
    expect(text('seal')).toContain('Primeiro selo desta missão');
    expect(text('gauge')).toContain('p99: 120 ms');
    expect(text('gauge')).toContain('Meta ≤ 200 ms');
    expect(text('xp')).toContain('+140 XP');
    expect(text('xp')).toContain('+110 missão · +30 estrelas');
    expect(text('mission')).toContain('Missão aberta:');
    expect(text('runes')).toContain('Runas novas: 2');
    expect(text('runes')).toContain('No Grimório da missão 2');
    expect(s.q('victory-star-b1')!.textContent).toContain('nova');
    expect(s.q('victory-star-b2')!.textContent).toContain('Estrela b2: em aberto');
  });

  it('"Pular" mostra tudo na hora e corta os sons que faltavam', () => {
    const s = mount();
    s.advance(VICTORY_TIMING.introMs);
    s.q('victory-skip')!.click();
    expect(s.q('victory-score')!.textContent).toBe('92');
    expect(s.shown('.sdq-victory__item')).toBe(SPOILS.loot.length);
    expect(s.shown('.sdq-victory__star')).toBe(3);
    expect(s.screen.isDone()).toBe(true);
    const sounds = s.events.length;
    s.advance(total());
    expect(s.events).toHaveLength(sounds);
  });

  it('Esc pula a animação; depois do fim, Esc fecha e deixa o veredito', () => {
    const s = mount();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(s.screen.isDone()).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(s.q('victory-screen')).toBeNull();
    expect(s.actions.details).toHaveBeenCalledOnce();
    expect(window.__GAME_STATE__.victory).toBeUndefined();
  });

  it('movimento reduzido ou efeitos desligados: tudo de uma vez, só a fanfarra toca', () => {
    const s = mount({ still: true });
    expect(s.q('victory-screen')!.dataset.still).toBe('true');
    expect(s.screen.isDone()).toBe(true);
    expect(s.shown('.sdq-victory__item')).toBe(SPOILS.loot.length);
    expect(s.events.map((e) => e.kind)).toEqual(['mission.victory']);
    expect(s.q('victory-skip')!.hidden).toBe(true);
  });

  it('as ações levam à próxima missão, ao desenho e a rejogar, fechando a tela', () => {
    for (const [id, key] of [
      ['victory-next', 'next'],
      ['victory-review', 'review'],
      ['victory-replay', 'replay'],
    ] as const) {
      const s = mount({ still: true });
      s.q(id)!.click();
      expect(s.actions[key]).toHaveBeenCalledOnce();
      expect(s.q('victory-screen')).toBeNull();
      document.body.replaceChildren();
    }
  });

  it('sem próxima missão não há botão de próxima; o primeiro botão recebe o foco', () => {
    const s = mount({ still: true, actions: { next: null } });
    expect(s.q('victory-next')).toBeNull();
    expect(document.activeElement).toBe(s.q('victory-review'));
  });

  it('com o chefe vencido o título diz isso', () => {
    const s = mount({ still: true, boss: true, spoils: { ...SPOILS, missionId: 'delivery-app', loot: [{ kind: 'seal', missionId: 'delivery-app', first: true }, { kind: 'boss', bossId: 'black-friday', missionId: 'delivery-app' }] } });
    expect(s.q('victory-title')!.textContent).toBe('Chefe vencido!');
    expect(s.q('victory-loot-boss')!.textContent).toContain('Troféu: Black Friday');
    expect(s.events[0]).toMatchObject({ kind: 'mission.victory', boss: true });
  });

  it('fala inglês quando o jogo está em inglês', () => {
    setLocale('en');
    const view = lootView({ kind: 'record', score: 95, previous: 88 }, 0, 'en');
    expect(view.title).toBe('Record: score 95');
    expect(view.detail).toBe('Your best was 88');
    expect(lootView({ kind: 'seal', missionId: 'url-shortener', first: false }, 0, 'en').detail).toBe('Mission sealed again');
  });
});

describe('textos da vitória', () => {
  it('PT e EN têm as mesmas chaves e os mesmos marcadores', async () => {
    const { VICTORY_UI_EN, VICTORY_UI_PT_BR } = await import('../i18n/catalog-victory');
    expect(Object.keys(VICTORY_UI_EN).sort()).toEqual(Object.keys(VICTORY_UI_PT_BR).sort());
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(VICTORY_UI_EN)) expect(vars(VICTORY_UI_EN[key]!), key).toEqual(vars(VICTORY_UI_PT_BR[key]!));
  });
});
