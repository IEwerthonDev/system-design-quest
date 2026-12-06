import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SIMULATION, getMission, getProblem, localizeProblem, resolveIngressRps } from '@sdq/shared';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { getGraph, resetSessionStore } from '../session/session-store';
import { manualClock } from '../mission/manual-clock';
import { setLocale } from '../i18n/locale';
import { mountBriefingPanel } from './briefing-panel';

const q = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const SCALE = ['briefing-metric-read-rps-pico', 'briefing-metric-write-rps-pico', 'briefing-metric-storage'];

describe('o briefing não entrega a Estimativa (MISSOES-V2 §2.1)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  it('missão v2: pico de RPS, escritas e espaço ficam escondidos antes da Estimativa; DAU e proporção seguem visíveis', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: manualClock() });
    for (const id of SCALE) expect(q(container, id)).toBeNull();
    expect(q(container, 'briefing-metric-dau')).not.toBeNull();
    expect(q(container, 'briefing-metric-read-write')).not.toBeNull();
    expect(q(container, 'briefing-scale-hidden')?.hidden).toBe(false);
    expect(q(container, 'briefing-metrics')?.textContent).not.toMatch(/11\.6k|1\.152|90k/);
  });

  it('"Usar os números prontos" libera as métricas no briefing', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: manualClock() });
    q(container, 'briefing-start')!.click();
    q(container, 'estimate-skip')!.click();
    for (const id of SCALE) expect(q(container, id)).not.toBeNull();
    expect(q(container, 'briefing-scale-hidden')?.hidden).toBe(true);
  });

  it('confirmar a Estimativa também libera as métricas', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: manualClock() });
    q(container, 'briefing-start')!.click();
    q(container, 'estimate-continue')!.click();
    for (const id of SCALE) expect(q(container, id)).not.toBeNull();
  });

  it('missão com teto: a regra do teto não diz a carga antes da Estimativa', () => {
    const panel = mountBriefingPanel(container, { onStart: () => undefined });
    const f2 = localizeProblem(getProblem('rate-limiter')!, 'pt-BR');
    panel.render(f2, { hideScale: true });
    expect(q(container, 'briefing-budget-rule')?.textContent).not.toMatch(/\d RPS/);
    panel.render(f2);
    expect(q(container, 'briefing-budget-rule')?.textContent).toMatch(/\d RPS/);
  });

  it('o Arquivo (sem Estimativa) mostra as métricas como antes', () => {
    mountPhaseNavigation(container, { problemId: 'pastebin', mode: 'study', missionClock: manualClock() });
    expect(q(container, 'briefing-scale-hidden')?.hidden).toBe(true);
    expect(container.querySelectorAll('[data-testid^="briefing-metric-"]:not([data-testid*="help"]):not([data-testid*="explanation"])').length).toBeGreaterThan(0);
  });
});

describe('a Estimativa alimenta a carga (MISSOES-V2 §2.1)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  it('C4: the mission load is on the canvas from the start, whatever the estimate', () => {
    const f1 = getMission('url-shortener')!;
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: manualClock() });
    const sim = getGraph().simulation!;
    expect(resolveIngressRps(sim)).toBe(f1.workload.totalRps);
    expect(sim.readRatio).toBe(f1.workload.readRatio);
  });

  it('F2: the typed numbers are kept and shown next to the mission load', () => {
    mountPhaseNavigation(container, { problemId: 'rate-limiter', mode: 'study', missionClock: manualClock() });
    q(container, 'briefing-start')!.click();
    const input = container.querySelector<HTMLInputElement>('[data-testid="estimate-input-replicas"]')!;
    input.value = '10';
    q(container, 'estimate-continue')!.click();
    expect(JSON.parse(localStorage.getItem('sdq-estimates:rate-limiter')!)).toEqual({ replicas: 10 });
  });
});
