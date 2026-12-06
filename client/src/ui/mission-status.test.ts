import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { evaluateMission, getMission, MISSION_FIXTURES } from '@sdq/shared';
import { toCanvas, withAppReplicas, withoutCache } from '../mission/test-fixtures';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore, setGraph } from '../session/session-store';
import { manualClock, type ManualClock } from '../mission/manual-clock';
import { setLocale } from '../i18n/locale';
import { mountBlueprintCanvas, type BlueprintCanvas } from '../blueprint/blueprint-canvas';
import { getGraph } from '../session/session-store';

const F1 = getMission('url-shortener')!;
const GREAT = MISSION_FIXTURES['url-shortener/great']!;

describe('linha de status do HUD numa missão v2 (MISSOES-V2 §5.4)', () => {
  let container: HTMLDivElement;
  let clock: ManualClock;
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    clock = manualClock();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  it('F1, desenho ótimo com o slider em outro mix: status e meta "Aguentar o link espalhado" mostram o mesmo teto e gargalo', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph({ ...GREAT, simulation: { ...GREAT.simulation!, readRatio: 80 } });
    clock.advance(250);
    const live = evaluateMission(F1, GREAT).steps.find((s) => s.id === 'hold')!.live;
    const [, maxRps, bottleneck] = /Aguenta ([\d.]+) de [\d.]+ RPS · gargalo: (.+)$/.exec(live)!;
    const status = container.querySelector('[data-testid="canvas-capacity"]')!.textContent!;
    expect(status).toContain(`Aguenta até ${maxRps} RPS; gargalo: ${bottleneck}.`);
  });

  it('fora de missão v2 o status segue a carga do jogador', () => {
    mountPhaseNavigation(container, { problemId: '__sandbox__', mode: 'sandbox', missionClock: clock });
    setGraph({ ...GREAT, simulation: { ...GREAT.simulation!, readRatio: 80 } });
    const status = container.querySelector('[data-testid="canvas-capacity"]')?.textContent ?? '';
    expect(status).toContain('gargalo: SQL');
  });
});

describe('sobras da UI da missão (MISSOES-V2 §5.4)', () => {
  let container: HTMLDivElement;
  let clock: ManualClock;
  const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    clock = manualClock();
    container = document.createElement('div');
    document.body.append(container);
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
  });
  afterEach(() => document.body.replaceChildren());

  it('a aba Missão das barras do celular mostra o contador de metas', () => {
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    expect(q('tabbar-mission-count')?.textContent).toBe('4/5');
    expect(q('tabbar-mission-count')?.hidden).toBe(false);
    expect(q('canvas-land-mission-count')?.textContent).toBe('4/5');
    expect(q('tabbar-mission')?.getAttribute('aria-label')).toContain('4 de 5 metas');
    setGraph(GREAT);
    clock.advance(250);
    expect(q('tabbar-mission-count')?.textContent).toBe('5/5');
    expect(q('tabbar-mission-count')?.dataset.done).toBe('true');
  });

  it('a linha de status traz a meta atual; meta de prova vem com o valor ao vivo, menos a de capacidade, que o status já mostra', () => {
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    expect(q('canvas-capacity-goal')?.textContent).toBe(' · Meta 4 de 5 · Lembrar o que é lido');
    const noStore = { ...GREAT, nodes: GREAT.nodes.filter((n) => n.type === 'client_web' || n.type === 'app_server'), edges: [{ id: 'c-a', from: GREAT.nodes.find((n) => n.type === 'client_web')!.id, to: GREAT.nodes.find((n) => n.type === 'app_server')!.id, direction: 'forward' as const }] };
    setGraph(noStore);
    clock.advance(250);
    const live = evaluateMission(F1, noStore).steps.find((s) => s.id === 'store')!.live;
    expect(q('canvas-capacity-goal')?.textContent).toBe(` · Meta 2 de 5 · Onde mora o link: ${live}`);
    setGraph(withAppReplicas(GREAT, 2));
    clock.advance(250);
    expect(q('canvas-capacity-goal')?.textContent).toBe(' · Meta 5 de 5 · Aguentar o link espalhado');
    setGraph(GREAT);
    clock.advance(250);
    expect(q('canvas-capacity-goal')?.textContent).toBe(' · As 5 metas cumpridas');
  });

});

describe('fora de missão v2 não há meta nem contador', () => {
  afterEach(() => document.body.replaceChildren());
  it('Laboratório livre', () => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    const container = document.createElement('div');
    document.body.append(container);
    mountPhaseNavigation(container, { problemId: '__sandbox__', mode: 'sandbox', missionClock: manualClock() });
    setGraph(GREAT);
    expect(container.querySelector<HTMLElement>('[data-testid="canvas-capacity-goal"]')?.hidden).toBe(true);
    expect(container.querySelector('[data-testid="tabbar-mission-count"]')).toBeNull();
  });
});

describe('Inspetor vazio numa missão v2 (MISSOES-V2 §5.4)', () => {
  type BlueprintWindow = Window & { __BLUEPRINT__?: BlueprintCanvas };
  let container: HTMLDivElement;
  let clock: ManualClock;
  let blueprint: BlueprintCanvas;
  const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const draw = (g: typeof GREAT) => blueprint.setGraph({ ...g, simulation: getGraph().simulation });
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    clock = manualClock();
    const host = document.createElement('div');
    container = document.createElement('div');
    document.body.append(host, container);
    blueprint = mountBlueprintCanvas(host);
    (window as BlueprintWindow).__BLUEPRINT__ = blueprint;
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock, canvas: host });
    toCanvas(container);
  });
  afterEach(() => {
    blueprint.destroy();
    delete (window as BlueprintWindow).__BLUEPRINT__;
    document.body.replaceChildren();
  });

  it('"Próximo passo" é a próxima meta aberta, com "Abrir a missão"', () => {
    draw(withoutCache(GREAT));
    clock.advance(250);
    const next = q('inspector-next')!;
    expect(next.textContent).toContain('Próximo passo');
    expect(next.textContent).toContain('Lembrar o que é lido');
    if (q('canvas-left-mission')?.getAttribute('aria-pressed') === 'true') q('canvas-left-mission')!.click();
    expect(window.__GAME_STATE__.canvasView?.leftPanel).not.toBe('mission');
    q('inspector-open-mission')!.click();
    expect(window.__GAME_STATE__.canvasView?.leftPanel).toBe('mission');
    expect(q('mission-goals')).not.toBeNull();
    draw(GREAT);
    clock.advance(250);
    expect(q('inspector-next')?.textContent).toContain('Todas as metas cumpridas');
    expect(q('inspector-open-mission')).toBeNull();
  });
});
