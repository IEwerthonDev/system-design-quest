import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph, CanvasNote } from '@sdq/shared';
import { initGameState } from '../test-hook';
import { wireShareButton } from './share-button';
import { mountSharedView } from './shared-view';
import { fetchSharedDesign, publishShortLink, readSharedSlug } from './short-link';
import type { BlueprintCanvas } from '../blueprint/blueprint-canvas';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
    { id: 'a', type: 'app_server', label: 'API', position: { x: 300, y: 0 } },
  ],
  edges: [{ id: 'e1', from: 'c', to: 'a', direction: 'forward' }],
};

const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

describe('short link client', () => {
  it('reads ?d=<slug> and refuses anything that is not a slug', () => {
    expect(readSharedSlug('?d=abcDEF12')).toBe('abcDEF12');
    expect(readSharedSlug('')).toBeNull();
    expect(readSharedSlug('?d=../x')).toBe('invalid');
  });

  it('publishes the drawing with the UI language and returns the short link', async () => {
    const fetchImpl = vi.fn((_url: string, _init?: RequestInit) => reply(201, { slug: 'abcDEF12', url: 'https://sg.example/d/abcDEF12' }));
    const result = await publishShortLink({ problemId: 'url-shortener', graph, notes: [{ id: 'n1', anchor: { kind: 'free' }, text: 'x' }] }, fetchImpl);
    expect(result).toEqual({ ok: true, slug: 'abcDEF12', url: 'https://sg.example/d/abcDEF12' });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('/api/share');
    const sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ v: 1, problemId: 'url-shortener', lang: 'pt-BR', notes: [{ id: 'n1', anchor: { kind: 'free' }, text: 'x' }] });
    expect(await publishShortLink({ problemId: 'url-shortener', graph }, () => reply(429, {}))).toEqual({ ok: false, status: 429 });
    expect(await publishShortLink({ problemId: 'url-shortener', graph }, () => Promise.reject(new Error('offline')))).toEqual({ ok: false, status: 0 });
  });

  it('fetches a published design and recomputes its numbers locally', async () => {
    const ok = await fetchSharedDesign('abcDEF12', () => reply(200, { design: { v: 1, problemId: 'url-shortener', graph } }));
    expect(ok.status).toBe('ok');
    if (ok.status === 'ok') expect(ok.view.stats.nodes).toBe(2);
    expect((await fetchSharedDesign('abcDEF12', () => reply(404, {}))).status).toBe('missing');
    expect((await fetchSharedDesign('abcDEF12', () => reply(200, { design: { v: 1, problemId: 'url-shortener', graph: { nodes: [{ id: 'x', type: 'rocket' }], edges: [] } } }))).status).toBe('error');
  });
});

describe('Compartilhar button', () => {
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });
  afterEach(() => host.remove());

  it('shows the short link with a copy button', async () => {
    const button = document.createElement('button');
    const copied: string[] = [];
    wireShareButton(button, {
      host,
      problemId: 'url-shortener',
      getGraph: () => graph,
      publish: async () => ({ ok: true, slug: 'abcDEF12', url: 'https://sg.example/d/abcDEF12' }),
      copyText: async (text) => {
        copied.push(text);
      },
    });
    button.click();
    await vi.waitFor(() => expect(host.querySelector('[data-testid="share-link-ready"]')).not.toBeNull());
    const field = host.querySelector<HTMLInputElement>('[data-testid="share-link-field"]')!;
    expect(field.value).toBe('https://sg.example/d/abcDEF12');
    host.querySelector<HTMLButtonElement>('[data-testid="share-link-copy"]')!.click();
    await vi.waitFor(() => expect(copied).toEqual(['https://sg.example/d/abcDEF12']));
    expect(button.getAttribute('aria-busy')).toBeNull();
  });

  it('falls back to the hash link when publishing fails', async () => {
    const button = document.createElement('button');
    wireShareButton(button, { host, problemId: 'url-shortener', getGraph: () => graph, publish: async () => ({ ok: false, status: 503 }) });
    button.click();
    await vi.waitFor(() => expect(host.querySelector('[data-testid="share-copy-failed"]')).not.toBeNull());
    expect(host.querySelector<HTMLInputElement>('[data-testid="share-link-field"]')!.value).toContain('#sdq1.');
    history.replaceState(null, '', '/');
  });
});

describe('read-only shared view', () => {
  it('locks the canvas, runs the simulation and forks on demand', () => {
    initGameState();
    const calls: string[] = [];
    const canvas = {
      root: document.createElement('div'),
      setGraph: (g: ArchitectureGraph) => calls.push(`graph:${g.nodes.length}`),
      resetHistory: () => calls.push('reset'),
      setLocked: (v: boolean) => calls.push(`locked:${v}`),
      updateSimulation: (p: { running?: boolean }) => calls.push(`running:${p.running}`),
      setShortcutsEnabled: () => undefined,
      fitToView: () => calls.push('fit'),
    } as unknown as BlueprintCanvas;
    const container = document.createElement('div');
    const onFork = vi.fn();
    const view = mountSharedView(container, {
      canvas,
      canvasHost: null,
      view: { slug: 'abcDEF12', design: { v: 1, problemId: 'url-shortener', graph, title: 'Meu desenho' }, stats: { nodes: 2, edges: 1, loadRps: 1200, servedRps: 1100, p95LatencyMs: 40, availabilityPct: 99.9 }, verdict: null },
      onFork,
      onExit: vi.fn(),
    });
    expect(calls).toEqual(expect.arrayContaining(['graph:2', 'locked:true', 'running:true']));
    expect(container.querySelector('[data-testid="shared-view-title"]')!.textContent).toBe('Meu desenho');
    expect(container.querySelector('[data-testid="shared-view-stats"]')!.textContent).toContain('1,2k req/s');
    expect(window.__GAME_STATE__.sharedView).toEqual({ slug: 'abcDEF12', readOnly: true, nodes: 2, edges: 1 });
    container.querySelector<HTMLButtonElement>('[data-testid="shared-fork"]')!.click();
    expect(onFork).toHaveBeenCalledOnce();
    view.destroy();
    expect(calls).toEqual(expect.arrayContaining(['locked:false', 'running:false']));
    expect(window.__GAME_STATE__.sharedView).toBeUndefined();
    expect(container.querySelector('[data-testid="shared-view"]')).toBeNull();
  });
});

describe('shared view notes and tour (AD-126)', () => {
  const notes: CanvasNote[] = [
    { id: 'a', anchor: { kind: 'free' }, text: '**Aviso** <script>alert(1)</script> [x](javascript:alert(1))' },
    { id: 'b', anchor: { kind: 'node', id: 'c' }, text: '- [doc](https://example.com/doc)' },
    { id: 'c', anchor: { kind: 'edge', id: 'e1' }, text: 'na conexão' },
  ];
  const mount = () => {
    initGameState();
    const calls: string[] = [];
    let marker: ((id: string) => void) | null = null;
    const canvas = {
      root: document.createElement('div'),
      setGraph: () => undefined,
      resetHistory: () => undefined,
      setLocked: () => undefined,
      updateSimulation: () => undefined,
      setShortcutsEnabled: () => undefined,
      fitToView: () => calls.push('fit'),
      setNotes: (n: CanvasNote[], o?: { persist?: boolean }) => calls.push(`notes:${n.length}:${o?.persist}`),
      setActiveNote: (id: string | null) => calls.push(`active:${id}`),
      getNoteFocusPoint: (id: string) => ({ x: id.charCodeAt(0), y: 10 }),
      revealPoint: (p: { x: number }) => calls.push(`reveal:${p.x}`),
      onNoteMarker: (fn: (id: string) => void) => {
        marker = fn;
        return () => {
          marker = null;
        };
      },
    } as unknown as BlueprintCanvas;
    const container = document.createElement('div');
    document.body.append(container);
    const view = mountSharedView(container, {
      canvas,
      canvasHost: null,
      view: { slug: 'abcDEF12', design: { v: 1, problemId: 'url-shortener', graph, notes }, stats: { nodes: 2, edges: 1, loadRps: 1200, servedRps: 1100, p95LatencyMs: 40, availabilityPct: 99.9 }, verdict: null },
      onFork: vi.fn(),
      onExit: vi.fn(),
    });
    return { view, calls, container, clickMarker: (id: string) => marker?.(id) };
  };

  it('hands the notes to the canvas without saving them and runs the tour with prev/next and Esc', () => {
    const { view, calls, container } = mount();
    expect(calls).toContain('notes:3:false');
    expect(window.__GAME_STATE__.tour).toEqual({ open: false, index: 0, total: 3, noteId: null });
    const tour = container.querySelector<HTMLButtonElement>('[data-testid="shared-tour"]')!;
    expect(tour.textContent).toContain('3');
    tour.click();
    expect(window.__GAME_STATE__.tour).toEqual({ open: true, index: 1, total: 3, noteId: 'a' });
    expect(calls).toContain(`reveal:${'a'.charCodeAt(0)}`);
    const reader = container.querySelector<HTMLElement>('[data-testid="note-reader"]')!;
    expect(reader.hidden).toBe(false);
    expect(reader.querySelector('[data-testid="note-reader-count"]')!.textContent).toBe('1 / 3');
    expect(reader.querySelector<HTMLButtonElement>('[data-testid="note-reader-prev"]')!.disabled).toBe(true);
    reader.querySelector<HTMLButtonElement>('[data-testid="note-reader-next"]')!.click();
    expect(window.__GAME_STATE__.tour?.noteId).toBe('b');
    expect(calls).toContain('active:b');
    const link = reader.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://example.com/doc');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.target).toBe('_blank');
    reader.querySelector<HTMLButtonElement>('[data-testid="note-reader-next"]')!.click();
    expect(reader.querySelector<HTMLButtonElement>('[data-testid="note-reader-next"]')!.disabled).toBe(true);
    reader.querySelector<HTMLButtonElement>('[data-testid="note-reader-prev"]')!.click();
    expect(window.__GAME_STATE__.tour?.index).toBe(2);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(window.__GAME_STATE__.tour?.open).toBe(false);
    expect(reader.hidden).toBe(true);
    view.destroy();
    expect(window.__GAME_STATE__.tour).toBeUndefined();
    expect(calls).toContain('notes:0:false');
  });

  it('a marker click opens that note; the text is rendered without HTML or javascript: links', () => {
    const { view, container, clickMarker } = mount();
    clickMarker('a');
    expect(window.__GAME_STATE__.tour).toEqual({ open: true, index: 1, total: 3, noteId: 'a' });
    const body = container.querySelector<HTMLElement>('[data-testid="note-reader-body"]')!;
    expect(body.querySelector('script')).toBeNull();
    expect(body.querySelector('a')).toBeNull();
    expect(body.querySelector('strong')!.textContent).toBe('Aviso');
    expect(body.textContent).toContain('<script>alert(1)</script>');
    expect(body.textContent).toContain('[x](javascript:alert(1))');
    view.destroy();
  });
});
