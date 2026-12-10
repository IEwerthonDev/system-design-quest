import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeShareVerdict, SANDBOX_PROBLEM_ID, type ArchitectureGraph, type SharedDesign, type ShareVerdict } from '@sdq/shared';
import type { BlueprintCanvas } from '../blueprint/blueprint-canvas';
import { adoptViewerLocale, getLocale, LOCALE_STORAGE_KEY, resetViewerLocale } from '../i18n/locale';
import { initGameState } from '../test-hook';
import { mountSharedView } from './shared-view';
import { fetchSharedDesign } from './short-link';

const at = new Date('2026-12-09T12:00:00.000Z');

/** Cliente → API, banco que ninguém alcança: NO_SINK (grave) no cliente e UNREACHABLE (aviso) no banco. */
const graph: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Jogadores', position: { x: 0, y: 0 } },
    { id: 'a', type: 'app_server', label: 'API', position: { x: 300, y: 0 } },
    { id: 'db', type: 'sql_db', label: 'Banco', position: { x: 600, y: 0 } },
  ],
  edges: [{ id: 'e1', from: 'c', to: 'a', direction: 'forward' }],
} as ArchitectureGraph;

const stats = { nodes: 3, edges: 1, loadRps: 1200, servedRps: 1100, p95LatencyMs: 40, availabilityPct: 99.9 };

function setPhone(phone: boolean): void {
  window.matchMedia = ((query: string) => ({ matches: phone, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
}

function mount(design: SharedDesign, verdict: ShareVerdict | null) {
  initGameState();
  const calls: string[] = [];
  const canvas = {
    setGraph: () => undefined,
    resetHistory: () => undefined,
    setLocked: () => undefined,
    updateSimulation: () => undefined,
    setShortcutsEnabled: () => undefined,
    fitToView: () => calls.push('fit'),
    revealPoint: (p: { x: number; y: number }) => calls.push(`reveal:${p.x}`),
    setFlaggedNodes: (ids: readonly string[]) => {
      calls.push(`flag:${ids.join(',')}`);
      return ids.length ? { x: 42, y: 0 } : null;
    },
  } as unknown as BlueprintCanvas;
  const container = document.createElement('div');
  document.body.append(container);
  const view = mountSharedView(container, { canvas, canvasHost: null, view: { slug: 'abcDEF12', design, stats, verdict }, onFork: vi.fn(), onExit: vi.fn() });
  const q = <T extends HTMLElement = HTMLElement>(id: string) => container.querySelector<T>(`[data-testid="${id}"]`);
  const all = (id: string) => [...container.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  return { view, calls, container, q, all };
}

const lab: SharedDesign = { v: 1, problemId: SANDBOX_PROBLEM_ID, graph, lang: 'pt-BR' };
const mission: SharedDesign = { v: 1, problemId: 'url-shortener', graph, lang: 'pt-BR' };

beforeEach(() => {
  localStorage.clear();
  resetViewerLocale();
  setPhone(false);
});
afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  resetViewerLocale();
});

describe('bloco do veredito no link (AD-135)', () => {
  it('números do diagnóstico destacados: zero em verde, avisos em tom de aviso, graves em vermelho', () => {
    const base = computeShareVerdict(SANDBOX_PROBLEM_ID, graph, at)!;
    const { q } = mount(lab, { ...base, blockers: 0, majors: 1 });
    const nums = [...q('shared-verdict-summary')!.querySelectorAll<HTMLElement>('.sg-verdict__n')];
    expect(nums.map((n) => [n.textContent, n.dataset.tone])).toEqual([['0', 'ok'], ['1', 'warn']]);
    expect(q('shared-verdict-summary')!.textContent).toBe('Diagnóstico do juiz: 0 problemas graves · 1 aviso');
    expect([...q('shared-verdict-summary')!.querySelectorAll('.sg-verdict__count')].map((c) => c.textContent)).toEqual(['0 problemas graves', '1 aviso']);
    document.body.replaceChildren();
    const again = mount(lab, { ...base, blockers: 2, majors: 0 });
    const tones = [...again.q('shared-verdict-summary')!.querySelectorAll<HTMLElement>('.sg-verdict__n')].map((n) => n.dataset.tone);
    expect(tones).toEqual(['hot', 'ok']);
  });

  it('Laboratório: sem nota, "Diagnóstico do juiz: N problemas graves · M avisos", achados com texto humano', () => {
    const verdict = computeShareVerdict(SANDBOX_PROBLEM_ID, graph, at)!;
    const { view, q, all } = mount(lab, verdict);
    const block = q('shared-verdict')!;
    expect(block.dataset.kind).toBe('lab');
    expect(q('shared-verdict-summary')!.textContent).toBe(
      `Diagnóstico do juiz: ${verdict.blockers} problema${verdict.blockers === 1 ? '' : 's'} grave${verdict.blockers === 1 ? '' : 's'} · ${verdict.majors} aviso${verdict.majors === 1 ? '' : 's'}`,
    );
    expect(block.textContent).not.toMatch(/\/100/);
    expect(block.textContent).toContain('Juiz v2');
    const items = all('shared-verdict-finding');
    expect(items).toHaveLength(verdict.findings.length);
    expect(items[0]!.dataset.severity).toBe('blocker');
    expect(items[0]!.textContent).toMatch(/^Grave/);
    expect(block.textContent).not.toMatch(/NO_SINK|UNREACHABLE/);
    expect(window.__GAME_STATE__.sharedVerdict).toMatchObject({ kind: 'lab', blockers: verdict.blockers, majors: verdict.majors, expanded: true, flagged: null });
    expect(window.__GAME_STATE__.sharedVerdict).not.toHaveProperty('score');
    view.destroy();
    expect(window.__GAME_STATE__.sharedVerdict).toBeUndefined();
  });

  it('missão: nota, status e selo; tocar num achado destaca as peças dele e tocar de novo tira', () => {
    const verdict = computeShareVerdict('url-shortener', graph, at)!;
    const { view, q, all, calls } = mount(mission, verdict);
    expect(q('shared-verdict-summary')!.textContent).toBe(`${verdict.score}/100 · Reprovado · sem selo`);
    expect(q('shared-verdict')!.dataset.status).toBe('FAIL');
    const target = all('shared-verdict-finding').find((el) => el instanceof HTMLButtonElement)!;
    const finding = verdict.findings.find((f) => f.code === target.dataset.code)!;
    target.click();
    expect(calls).toContain(`flag:${finding.nodeIds.join(',')}`);
    expect(calls).toContain('reveal:42');
    expect(target.getAttribute('aria-pressed')).toBe('true');
    expect(window.__GAME_STATE__.sharedVerdict?.flagged).toBe(finding.code);
    target.click();
    expect(calls.at(-1)).toBe('flag:');
    expect(window.__GAME_STATE__.sharedVerdict?.flagged).toBeNull();
    view.destroy();
  });

  it('peça destacada já visível fora do painel: a câmera não se mexe; escondida sob o painel: leva ao meio', () => {
    const verdict = computeShareVerdict('url-shortener', graph, at)!;
    const { view, all, calls, q } = mount(mission, verdict);
    const piece = document.createElement('div');
    piece.className = 'sdq-node sdq-node--flagged';
    document.body.append(piece);
    const rect = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    const panel = q('shared-view')!;
    panel.getBoundingClientRect = () => rect(0, 0, 380, 600);
    panel.getClientRects = () => [rect(0, 0, 380, 600)] as unknown as DOMRectList;
    const target = all('shared-verdict-finding').find((el) => el instanceof HTMLButtonElement)!;
    piece.getBoundingClientRect = () => rect(600, 200, 100, 80);
    target.click();
    expect(calls.some((c) => c.startsWith('reveal:'))).toBe(false);
    target.click();
    piece.getBoundingClientRect = () => rect(200, 200, 100, 80);
    target.click();
    expect(calls).toContain('reveal:42');
    view.destroy();
  });

  it('no celular começa numa linha recolhida; tocar abre e reenquadra o desenho', () => {
    setPhone(true);
    const { view, q, calls } = mount(lab, computeShareVerdict(SANDBOX_PROBLEM_ID, graph, at)!);
    const toggle = q<HTMLButtonElement>('shared-verdict-toggle')!;
    const body = q('shared-verdict')!.querySelector<HTMLElement>('.sg-verdict__body')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(body.hidden).toBe(true);
    expect(q('shared-verdict')!.contains(q('shared-verdict-finding'))).toBe(true);
    const fits = calls.filter((c) => c === 'fit').length;
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(body.hidden).toBe(false);
    expect(calls.filter((c) => c === 'fit').length).toBeGreaterThan(fits);
    expect(window.__GAME_STATE__.sharedVerdict?.expanded).toBe(true);
    view.destroy();
  });

  it('sem veredito (problema que sumiu) não mostra o bloco', () => {
    const { view, q } = mount(lab, null);
    expect(q('shared-verdict')).toBeNull();
    view.destroy();
  });

  it('fetch: usa o veredito do servidor; resposta antiga sem veredito ou com lixo calcula o mesmo aqui', async () => {
    const server = computeShareVerdict('url-shortener', graph, at)!;
    const reply = (body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    const got = await fetchSharedDesign('abcDEF12', reply({ design: mission, verdict: server }));
    expect(got.status === 'ok' && got.view.verdict).toEqual(server);
    for (const verdict of [undefined, { kind: 'mission', score: 100 }]) {
      const old = await fetchSharedDesign('abcDEF12', reply({ design: mission, verdict }));
      expect(old.status).toBe('ok');
      if (old.status === 'ok') expect({ ...old.view.verdict, at: '' }).toEqual({ ...server, at: '' });
    }
  });
});

describe('idioma do link segue quem vê, não o autor (AD-135)', () => {
  it('sdq-locale=en: painel e veredito em EN mesmo com o desenho publicado em PT', () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    adoptViewerLocale(undefined, 'pt-BR');
    const { view, q, container } = mount(lab, computeShareVerdict(SANDBOX_PROBLEM_ID, graph, at)!);
    expect(q('shared-verdict-summary')!.textContent).toMatch(/^Judge's diagnosis: \d+ serious problems? · \d+ warnings?$/);
    expect(q('shared-fork')!.textContent).toBe('Open in my canvas');
    expect(q('shared-view-stats')!.textContent).toContain('Load');
    expect(container.textContent).toContain('Judge v2');
    expect(q('shared-verdict-finding')!.textContent).toMatch(/^Serious/);
    view.destroy();
  });

  it('sem sdq-locale e navegador en-US: EN, sem gravar a escolha', () => {
    expect(adoptViewerLocale(undefined, 'en-US')).toBe('en');
    expect(getLocale()).toBe('en');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.lang).toBe('en');
    const { view, q } = mount(mission, computeShareVerdict('url-shortener', graph, at)!);
    expect(q('shared-verdict-summary')!.textContent).toMatch(/^\d+\/100 · Failed · no seal$/);
    expect(q('shared-exit')!.textContent).toBe('Go to the board');
    view.destroy();
  });

  it('sem sdq-locale e navegador pt-BR: PT', () => {
    expect(adoptViewerLocale(undefined, 'pt-BR')).toBe('pt-BR');
    const { view, q } = mount(mission, computeShareVerdict('url-shortener', graph, at)!);
    expect(q('shared-verdict-summary')!.textContent).toMatch(/^\d+\/100 · Reprovado · sem selo$/);
    expect(q('shared-fork')!.textContent).toBe('Abrir no meu canvas');
    view.destroy();
  });

  it('sdq-locale=pt-BR vence o navegador en-US', () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'pt-BR');
    expect(adoptViewerLocale(undefined, 'en-US')).toBe('pt-BR');
    expect(getLocale()).toBe('pt-BR');
  });
});
