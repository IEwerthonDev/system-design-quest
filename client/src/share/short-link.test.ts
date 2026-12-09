import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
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
    const result = await publishShortLink({ problemId: 'url-shortener', graph, notes: [{ text: 'x' }] }, fetchImpl);
    expect(result).toEqual({ ok: true, slug: 'abcDEF12', url: 'https://sg.example/d/abcDEF12' });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('/api/share');
    const sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ v: 1, problemId: 'url-shortener', lang: 'pt-BR', notes: [{ text: 'x' }] });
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
    } as unknown as BlueprintCanvas;
    const container = document.createElement('div');
    const onFork = vi.fn();
    const view = mountSharedView(container, {
      canvas,
      canvasHost: null,
      view: { slug: 'abcDEF12', design: { v: 1, problemId: 'url-shortener', graph, title: 'Meu desenho' }, stats: { nodes: 2, edges: 1, loadRps: 1200, servedRps: 1100, p95LatencyMs: 40, availabilityPct: 99.9 } },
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
