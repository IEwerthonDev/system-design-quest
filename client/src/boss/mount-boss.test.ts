import { BLACK_FRIDAY, getMission, type ArchitectureGraph, type SimulationEvaluation } from '@sdq/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n/locale';
import { initGameState } from '../test-hook';
import type { FxEvent } from '../vfx/fx-events';
import type { BossView } from './boss-fight';
import { mountBoss, type BossMount, type BossTimer } from './mount-boss';

const mission = getMission('delivery-app')!;

function setup(opts: { held?: number | null; speed?: number; still?: boolean; finish?: () => void; onChange?: (view: BossView) => void } = {}) {
  let clock = 0;
  let running = false;
  let held: number | null = opts.held === undefined ? 3 : opts.held;
  const events: FxEvent[] = [];
  let source: ((graph: ArchitectureGraph) => SimulationEvaluation | null) | null = null;
  let refreshed = 0;
  const timer: BossTimer = { every: () => 1, cancel: () => undefined };
  const host = document.createElement('div');
  document.body.append(host);
  const boss: BossMount = mountBoss({
    host,
    encounter: BLACK_FRIDAY,
    workload: mission.workload,
    isRunning: () => running,
    speed: () => opts.speed ?? 1,
    judge: () => ({ held, bottleneck: { id: 'app', label: 'App Server' } }),
    startHorde: () => (running = true),
    ...(opts.finish ? { finish: opts.finish } : {}),
    ...(opts.onChange ? { onChange: opts.onChange } : {}),
    emit: (e) => void events.push(e),
    still: () => opts.still ?? false,
    setPressureSource: (s) => (source = s),
    refreshPressures: () => void (refreshed += 1),
    now: () => clock,
    timer,
  });
  /** Real time in 200 ms loop steps. */
  const play = (ms: number): void => {
    for (let left = ms; left > 0; left -= 200) {
      clock += Math.min(200, left);
      boss.tick();
    }
  };
  return {
    host,
    boss,
    events,
    play,
    release: () => {
      running = true;
      boss.tick();
    },
    stop: () => {
      running = false;
      boss.tick();
    },
    jump: (ms: number) => {
      clock += ms;
      boss.tick();
    },
    setHeld: (v: number | null) => (held = v),
    source: () => source,
    refreshed: () => refreshed,
    q: (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`),
  };
}

const kinds = (events: FxEvent[]): string[] => events.map((e) => e.kind);

describe('luta de chefe: Black Friday (AD-117)', () => {
  beforeEach(() => {
    setLocale('pt-BR');
    initGameState();
  });
  afterEach(() => {
    document.body.replaceChildren();
    delete window.__GAME_STATE__?.boss;
  });

  it('soltar a horda invoca o chefe: cartão de entrada, barra de vida cheia e a primeira fase', () => {
    const s = setup();
    expect(s.q('boss-bar')!.hidden).toBe(true);
    s.release();
    expect(kinds(s.events).slice(0, 2)).toEqual(['boss.entered', 'boss.phase']);
    expect(s.q('boss-intro')!.hidden).toBe(false);
    expect(s.q('boss-intro')!.textContent).toContain('Black Friday');
    expect(s.q('boss-intro')!.querySelectorAll('li')).toHaveLength(BLACK_FRIDAY.phases.length);
    expect(s.q('boss-bar')!.hidden).toBe(false);
    expect(s.q('boss-hp')!.getAttribute('aria-valuenow')).toBe('100');
    expect(s.q('boss-phase')!.textContent).toBe('Fase 1/4 · Vitrine acesa · ×1');
    expect(window.__GAME_STATE__?.boss).toMatchObject({ id: 'black-friday', status: 'fighting', hp: 1 });
  });

  it('a vida cai com as ondas, avisa antes do pico e a pressão do canvas sobe com a fase', () => {
    const s = setup();
    s.release();
    expect(s.source()).not.toBeNull();
    s.play(5000);
    expect(s.q('boss-warning')!.hidden).toBe(false);
    expect(s.q('boss-warning')!.textContent).toBe('Pico em 3 s: ×1,5');
    expect(s.events.some((e) => e.kind === 'boss.warning')).toBe(true);
    const before = s.refreshed();
    s.play(3000);
    expect(s.q('boss-phase')!.textContent).toContain('×1,5');
    expect(s.refreshed()).toBeGreaterThan(before);
    expect(Number(s.q('boss-hp')!.getAttribute('aria-valuenow'))).toBeLessThan(100);
  });

  it('avisa cada mudança da luta, para o dock seguir a carga da fase', () => {
    const seen: string[] = [];
    const s = setup({ speed: 5, onChange: (v) => seen.push(`${v.status}×${v.multiplier}`) });
    s.release();
    s.play(9000);
    expect(seen[0]).toBe('fighting×1');
    expect(seen).toContain('fighting×1.5');
    expect(seen).toContain('fighting×2.5');
    expect(seen.at(-1)).toMatch(/^won/);
  });

  it('derrubar o chefe mostra a vitória e devolve o canvas à carga da missão', () => {
    const s = setup({ speed: 5 });
    s.release();
    s.play(9000);
    expect(s.events.at(-1)).toMatchObject({ kind: 'boss.slain', name: 'Black Friday' });
    expect(s.q('boss-bar')!.hidden).toBe(true);
    expect(s.q('boss-end')!.hidden).toBe(false);
    expect(s.q('boss-end')!.dataset.result).toBe('won');
    expect(s.q('boss-end')!.textContent).toContain('Chefe derrotado: Black Friday');
    expect(s.source()).toBeNull();
    expect(window.__GAME_STATE__?.boss).toMatchObject({ status: 'won', hp: 0 });
  });

  it('na vitória, "Concluir missão" leva ao veredito; sair do canvas some com o cartão de fim (AD-119)', () => {
    let finished = 0;
    const s = setup({ speed: 5, finish: () => void (finished += 1) });
    s.release();
    s.play(9000);
    expect(s.q('boss-finish')!.textContent).toBe('Concluir missão');
    s.q('boss-finish')!.click();
    expect(finished).toBe(1);
    expect(s.q('boss-end')!.hidden).toBe(true);
    s.boss.dismiss();
    expect(s.q('boss-end')!.hidden).toBe(true);
    expect(s.boss.view().status).toBe('won');
  });

  it('a derrota não oferece concluir, e dismiss esconde o cartão de fim', () => {
    const s = setup({ held: 1.2, finish: () => undefined });
    s.release();
    s.play(11000);
    expect(s.q('boss-end')!.hidden).toBe(false);
    expect(s.q('boss-finish')).toBeNull();
    s.boss.dismiss();
    expect(s.q('boss-end')!.hidden).toBe(true);
  });

  it('cedendo, o chefe vence e diz quem cedeu; "Lutar de novo" recomeça a luta', () => {
    const s = setup({ held: 1.2 });
    s.release();
    s.play(11000);
    const lost = s.events.at(-1);
    expect(lost).toMatchObject({ kind: 'boss.prevailed', nodeId: 'app', label: 'App Server', phase: 'Primeiras ofertas' });
    expect(s.events.filter((e) => e.kind === 'boss.strain')).toHaveLength(3);
    expect(s.q('boss-end')!.dataset.result).toBe('lost');
    expect(s.q('boss-end')!.textContent).toContain('App Server cedeu na fase 2');
    s.setHeld(3);
    s.q('boss-retry')!.click();
    expect(s.q('boss-end')!.hidden).toBe(true);
    expect(window.__GAME_STATE__?.boss).toMatchObject({ status: 'fighting', t: 0, hp: 1 });
  });

  it('parar a horda no meio cancela a luta sem cartão de fim; soltar de novo recomeça do zero', () => {
    const s = setup();
    s.release();
    s.play(4000);
    s.stop();
    expect(s.q('boss-bar')!.hidden).toBe(true);
    expect(s.q('boss-end')!.hidden).toBe(true);
    expect(s.source()).toBeNull();
    expect(window.__GAME_STATE__?.boss?.status).toBe('idle');
    s.release();
    expect(window.__GAME_STATE__?.boss).toMatchObject({ status: 'fighting', t: 0 });
  });

  it('sem desenho que meça o chefe espera; aparece quando há o que atacar', () => {
    const s = setup({ held: null });
    s.release();
    expect(s.events).toHaveLength(0);
    s.setHeld(2);
    s.stop();
    s.release();
    expect(s.events[0]?.kind).toBe('boss.entered');
  });

  it('aba escondida não avança a luta de uma vez', () => {
    const s = setup();
    s.release();
    s.jump(60_000);
    expect(s.boss.view().t).toBe(0);
    s.jump(60_000);
    expect(s.boss.view().t).toBe(1);
  });

  it('com movimento reduzido ou efeitos desligados os cartões ficam parados e a informação é a mesma', () => {
    const s = setup({ still: true });
    s.release();
    expect(s.q('boss-intro')!.dataset.still).toBe('true');
    expect(s.q('boss-bar')!.dataset.still).toBe('true');
    expect(s.q('boss-hp')!.getAttribute('aria-valuetext')).toContain('100\u00a0%');
  });

  it('fala inglês quando o jogo está em inglês', () => {
    setLocale('en');
    const s = setup();
    s.release();
    expect(s.q('boss-phase')!.textContent).toBe('Phase 1/4 · Storefront lit · ×1');
    expect(s.q('boss-intro-go')!.textContent).toBe('Face it');
  });
});

describe('textos do chefe', () => {
  it('PT e EN têm as mesmas chaves', async () => {
    const { BOSS_UI_EN, BOSS_UI_PT_BR } = await import('../i18n/catalog-boss');
    expect(Object.keys(BOSS_UI_EN).sort()).toEqual(Object.keys(BOSS_UI_PT_BR).sort());
  });
});

describe('cartões antigos', () => {
  afterEach(() => document.body.replaceChildren());
  it('a entrada do chefe fecha o cartão de combate e o de runas novas', () => {
    setLocale('pt-BR');
    initGameState();
    const clicks: string[] = [];
    for (const id of ['combat-intro-close', 'rune-unlock-close']) {
      const b = document.createElement('button');
      b.setAttribute('data-testid', id);
      b.addEventListener('click', () => clicks.push(id));
      document.body.append(b);
    }
    const host = document.createElement('div');
    document.body.append(host);
    let running = false;
    const boss = mountBoss({
      host,
      encounter: BLACK_FRIDAY,
      workload: mission.workload,
      isRunning: () => running,
      speed: () => 1,
      judge: () => ({ held: 2, bottleneck: { id: null, label: null } }),
      startHorde: () => undefined,
      emit: () => undefined,
      still: () => true,
      now: () => 0,
      timer: { every: () => 1, cancel: () => undefined },
    });
    running = true;
    boss.tick();
    expect(clicks).toEqual(['combat-intro-close', 'rune-unlock-close']);
    boss.destroy();
  });
});
