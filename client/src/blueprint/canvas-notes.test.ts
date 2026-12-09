import { beforeEach, describe, expect, it } from 'vitest';
import { evaluateSimulation, SANDBOX_PROBLEM_ID, type CanvasNote } from '@sdq/shared';
import { createSession, getNotes as getSessionNotes, getSession, resetSessionStore } from '../session/session-store';
import { buildDraft, loadDraft, saveDraft } from '../session/draft';
import { initGameState } from '../test-hook';
import { connectForTest, mountBlueprintCanvas, placeComponentForTest, type BlueprintCanvas } from './blueprint-canvas';
import { renderNoteMarkdown } from './note-markdown';

function pointer(type: string, init: { clientX?: number; clientY?: number; pointerId?: number; button?: number } = {}): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  Object.defineProperty(event, 'clientX', { value: init.clientX ?? 0 });
  Object.defineProperty(event, 'clientY', { value: init.clientY ?? 0 });
  Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
  Object.defineProperty(event, 'button', { value: init.button ?? 0 });
  return event;
}

function mount(): { host: HTMLElement; canvas: BlueprintCanvas } {
  const host = document.createElement('div');
  Object.defineProperty(host, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }),
  });
  document.body.append(host);
  return { host, canvas: mountBlueprintCanvas(host) };
}

const noteEl = (host: HTMLElement, id: string): HTMLElement => host.querySelector(`[data-note-id="${id}"]`) as HTMLElement;
const pos = (el: HTMLElement): { x: number; y: number } => ({ x: Number.parseFloat(el.style.left), y: Number.parseFloat(el.style.top) });

function write(host: HTMLElement, text: string): void {
  const area = host.querySelector<HTMLTextAreaElement>('[data-testid="canvas-note-editor"]')!;
  area.value = text;
  host.querySelector<HTMLButtonElement>('[data-testid="canvas-note-save"]')!.click();
}

describe('canvas notes (AD-126)', () => {
  beforeEach(() => {
    resetSessionStore();
    initGameState();
    createSession('url-shortener', 'study');
    document.body.innerHTML = '';
  });

  it('the tool pins a note to the selected piece, and the note follows the piece when it moves', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    canvas.selectNode?.(id);
    canvas.startNote?.();
    write(host, 'cache **aqui**');
    const [note] = canvas.getNotes!();
    expect(note).toMatchObject({ anchor: { kind: 'node', id }, text: 'cache **aqui**' });
    const el = noteEl(host, note!.id);
    expect(el.querySelector('strong')!.textContent).toBe('aqui');
    const before = pos(el);
    const card = host.querySelector(`[data-testid="blueprint-node-${id}"]`) as HTMLElement;
    card.setPointerCapture = () => undefined;
    card.dispatchEvent(pointer('pointerdown', { clientX: 150, clientY: 150 }));
    window.dispatchEvent(pointer('pointermove', { clientX: 250, clientY: 210 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 250, clientY: 210 }));
    const after = pos(el);
    expect(after.x - before.x).toBeCloseTo(100, 0);
    expect(after.y - before.y).toBeCloseTo(60, 0);
    expect(getSessionNotes()).toHaveLength(1);
    expect(window.__GAME_STATE__.notes).toHaveLength(1);
    canvas.destroy();
  });

  it('without a selection the tool waits for a click and drops a free note there; empty notes vanish', () => {
    const { host, canvas } = mount();
    canvas.startNote?.();
    expect(host.classList.contains('sdq-blueprint--placing-note')).toBe(true);
    host.dispatchEvent(pointer('pointerdown', { clientX: 300, clientY: 200 }));
    expect(canvas.getNotes!()[0]?.anchor.kind).toBe('free');
    host.querySelector<HTMLButtonElement>('[data-testid="canvas-note-cancel"]')!.click();
    expect(canvas.getNotes!()).toHaveLength(0);
    expect(canvas.undo()).toBe(false);
    canvas.startNote?.();
    host.dispatchEvent(pointer('pointerdown', { clientX: 300, clientY: 200 }));
    write(host, 'solta');
    expect(canvas.getNotes!()[0]).toMatchObject({ anchor: { kind: 'free' }, text: 'solta' });
    canvas.destroy();
  });

  it('a note on a connection sits at its midpoint; dragging a note pins its offset', () => {
    const { host, canvas } = mount();
    const a = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    const b = placeComponentForTest(canvas, 'app_server', { x: 400, y: 0 });
    connectForTest(canvas, a, b);
    const edgeId = canvas.getGraph().edges[0]!.id;
    canvas.addNote?.({ kind: 'edge', id: edgeId });
    write(host, 'na conexão');
    const edgeNote = canvas.getNotes!()[0]!;
    const el = noteEl(host, edgeNote.id);
    expect(pos(el).x + 130).toBeCloseTo((100 + 500) / 2, 0);
    canvas.addNote?.({ kind: 'node', id: b });
    write(host, 'na peça');
    const nodeNote = canvas.getNotes!()[1]!;
    const nel = noteEl(host, nodeNote.id);
    const start = pos(nel);
    nel.dispatchEvent(pointer('pointerdown', { clientX: 10, clientY: 10, pointerId: 7 }));
    window.dispatchEvent(pointer('pointermove', { clientX: 40, clientY: 70, pointerId: 7 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 40, clientY: 70, pointerId: 7 }));
    expect(pos(nel)).toEqual({ x: start.x + 30, y: start.y + 60 });
    const moved = canvas.getNotes!()[1]!;
    expect(moved.anchor).toMatchObject({ kind: 'node', id: b });
    expect(moved.anchor.kind === 'node' && moved.anchor.dx !== undefined).toBe(true);
    canvas.destroy();
  });

  it('undo and redo cover creating, editing, moving and deleting notes', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    canvas.resetHistory();
    canvas.addNote?.({ kind: 'node', id });
    write(host, 'um');
    const noteId = canvas.getNotes!()[0]!.id;
    noteEl(host, noteId).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    write(host, 'dois');
    expect(canvas.getNotes!()[0]!.text).toBe('dois');
    noteEl(host, noteId).querySelector<HTMLButtonElement>('[data-testid="canvas-note-delete"]')!.click();
    expect(canvas.getNotes!()).toHaveLength(0);
    expect(canvas.undo()).toBe(true);
    expect(canvas.getNotes!()[0]!.text).toBe('dois');
    expect(host.querySelectorAll('[data-testid="canvas-note"]')).toHaveLength(1);
    expect(canvas.undo()).toBe(true);
    expect(canvas.getNotes!()[0]!.text).toBe('um');
    expect(canvas.undo()).toBe(true);
    expect(canvas.getNotes!()).toHaveLength(0);
    expect(getSessionNotes()).toHaveLength(0);
    expect(canvas.redo()).toBe(true);
    expect(canvas.getNotes!()[0]!.text).toBe('um');
    expect(getSessionNotes()[0]!.text).toBe('um');
    canvas.destroy();
  });

  it('deleting a piece keeps its notes as free notes where they were (and undo pins them back)', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    canvas.addNote?.({ kind: 'node', id });
    write(host, 'fica');
    canvas.deleteNode?.(id);
    expect(canvas.getNotes!()[0]!.anchor).toEqual({ kind: 'free', x: 320, y: 100 });
    canvas.undo();
    expect(canvas.getNotes!()[0]!.anchor).toEqual({ kind: 'node', id });
    canvas.destroy();
  });

  it('locked: notes become numbered markers that report clicks', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    const notes: CanvasNote[] = [
      { id: 'x', anchor: { kind: 'free' }, text: 'um' },
      { id: 'y', anchor: { kind: 'node', id }, text: 'dois' },
    ];
    canvas.setLocked?.(true);
    canvas.setNotes?.(notes, { persist: false });
    expect(getSessionNotes()).toHaveLength(0);
    const markers = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="note-marker"]')];
    expect(markers.map((m) => m.textContent)).toEqual(['1', '2']);
    expect(host.querySelector('[data-testid="canvas-note"]')).toBeNull();
    const seen: string[] = [];
    canvas.onNoteMarker?.((noteId) => seen.push(noteId));
    markers[1]!.click();
    expect(seen).toEqual(['y']);
    expect(pos(markers[0]!).x).toBeLessThan(100);
    canvas.setActiveNote?.('y');
    expect(markers[1]!.getAttribute('aria-current')).toBe('true');
    canvas.destroy();
  });

  it('notes never touch the graph: the simulation is the same with and without them, and the draft keeps them', () => {
    resetSessionStore();
    createSession(SANDBOX_PROBLEM_ID, 'sandbox');
    const { host, canvas } = mount();
    const a = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    const b = placeComponentForTest(canvas, 'app_server', { x: 300, y: 0 });
    connectForTest(canvas, a, b);
    const before = structuredClone(canvas.getGraph());
    canvas.addNote?.({ kind: 'node', id: b });
    write(host, 'sem efeito');
    canvas.addNote?.({ kind: 'free', x: 10, y: 10 });
    write(host, 'nada');
    expect(canvas.getGraph()).toEqual(before);
    expect(evaluateSimulation(canvas.getGraph())).toEqual(evaluateSimulation(before));
    const draft = buildDraft(getSession()!);
    expect(draft?.notes?.map((n) => n.text)).toEqual(['sem efeito', 'nada']);
    expect(JSON.stringify(draft?.graph)).not.toContain('sem efeito');
    const storage = new Map<string, string>();
    const fake = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) } as unknown as Storage;
    saveDraft(draft!, fake);
    expect(loadDraft(fake)?.notes?.map((n) => n.text)).toEqual(['sem efeito', 'nada']);
    canvas.destroy();
  });
});

describe('note markdown in the DOM', () => {
  it('builds elements with textContent: no HTML from the text, links only http(s) with noopener', () => {
    const frag = renderNoteMarkdown('<img src=x onerror=alert(1)> **b** [ok](https://a.dev) [no](javascript:alert(1))\n- item');
    const div = document.createElement('div');
    div.append(frag);
    expect(div.querySelector('img')).toBeNull();
    expect(div.textContent).toContain('<img src=x onerror=alert(1)>');
    const links = div.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute('href')).toBe('https://a.dev/');
    expect(links[0]!.rel).toBe('noopener noreferrer');
    expect(div.querySelector('li')!.textContent).toBe('item');
  });
});
