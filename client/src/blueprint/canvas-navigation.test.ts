import { beforeEach, describe, expect, it } from 'vitest';
import { createSession, resetSessionStore } from '../session/session-store';
import { initGameState } from '../test-hook';
import { mountBlueprintCanvas, placeComponentForTest, connectForTest, type BlueprintCanvas } from './blueprint-canvas';
import { PALETTE_DROP_EVENT, type PaletteDropDetail } from '../ui/palette';

function pointer(
  type: string,
  init: { clientX?: number; clientY?: number; pointerId?: number; button?: number; pointerType?: string } = {},
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clientX', { value: init.clientX ?? 0 });
  Object.defineProperty(event, 'clientY', { value: init.clientY ?? 0 });
  Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
  Object.defineProperty(event, 'button', { value: init.button ?? 0 });
  Object.defineProperty(event, 'pointerType', { value: init.pointerType ?? 'mouse' });
  return event;
}

function wheel(init: { clientX: number; clientY: number; deltaY?: number; deltaX?: number; shiftKey?: boolean; ctrlKey?: boolean }): WheelEvent {
  return new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaMode: 0, ...init });
}

/** World point drawn under a canvas pixel, from the view the canvas reports. */
function worldAt(canvas: BlueprintCanvas, x: number, y: number): { x: number; y: number } {
  const v = canvas.getView!();
  return { x: (x - v.panX) / v.scale, y: (y - v.panY) / v.scale };
}

describe('canvas v2 navigation (CANVAS-V2 §3)', () => {
  let host: HTMLDivElement;
  let canvas: BlueprintCanvas;

  beforeEach(() => {
    resetSessionStore();
    initGameState();
    createSession('url-shortener', 'study');
    document.body.innerHTML = '';
    host = document.createElement('div');
    Object.defineProperty(host, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 }),
    });
    document.body.append(host);
    canvas = mountBlueprintCanvas(host);
  });

  it('mouse wheel zooms in 10% steps around the cursor: the point under it stays put', () => {
    const before = worldAt(canvas, 500, 300);
    host.dispatchEvent(wheel({ clientX: 500, clientY: 300, deltaY: -100 }));
    expect(canvas.getZoom()).toBeCloseTo(1.1);
    const after = worldAt(canvas, 500, 300);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);

    host.dispatchEvent(wheel({ clientX: 120, clientY: 80, deltaY: 100 }));
    host.dispatchEvent(wheel({ clientX: 120, clientY: 80, deltaY: 100 }));
    expect(canvas.getZoom()).toBeCloseTo(0.9);
    expect(window.__GAME_STATE__.canvasView?.zoom).toBeCloseTo(0.9);
  });

  it('wheel zoom stays within 40–200%', () => {
    for (let i = 0; i < 30; i += 1) host.dispatchEvent(wheel({ clientX: 10, clientY: 10, deltaY: 100 }));
    expect(canvas.getZoom()).toBeCloseTo(0.4);
    for (let i = 0; i < 30; i += 1) host.dispatchEvent(wheel({ clientX: 10, clientY: 10, deltaY: -100 }));
    expect(canvas.getZoom()).toBeCloseTo(2);
  });

  it('Shift + wheel pans sideways without zooming', () => {
    const { panX, panY } = canvas.getView!();
    host.dispatchEvent(wheel({ clientX: 10, clientY: 10, deltaY: 50, shiftKey: true }));
    expect(canvas.getZoom()).toBe(1);
    expect(canvas.getView!().panX).toBe(panX - 50);
    expect(canvas.getView!().panY).toBe(panY);
  });

  it('wheel outside the canvas does not zoom it (panels keep their own scroll)', () => {
    const panel = document.createElement('div');
    document.body.append(panel);
    panel.dispatchEvent(wheel({ clientX: 10, clientY: 10, deltaY: -100 }));
    expect(canvas.getZoom()).toBe(1);
  });

  it('Space + drag pans even when the drag starts on a card, and does not move the card', () => {
    const id = placeComponentForTest(canvas, 'cdn', { x: 40, y: 50 });
    const card = host.querySelector(`[data-testid="blueprint-node-${id}"]`) as HTMLElement;
    card.setPointerCapture = () => undefined;
    const { panX, panY } = canvas.getView!();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    expect(host.classList.contains('sdq-blueprint--grab')).toBe(true);
    card.dispatchEvent(pointer('pointerdown', { clientX: 100, clientY: 100 }));
    window.dispatchEvent(pointer('pointermove', { clientX: 160, clientY: 130 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 160, clientY: 130 }));
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
    expect(canvas.getView!().panX).toBe(panX + 60);
    expect(canvas.getView!().panY).toBe(panY + 30);
    expect(canvas.getGraph().nodes[0]?.position).toEqual({ x: 40, y: 50 });
    expect(host.classList.contains('sdq-blueprint--grab')).toBe(false);
  });

  it('Space typed into a text field never arms panning', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    expect(host.classList.contains('sdq-blueprint--grab')).toBe(false);
  });

  it('middle mouse button pans from anywhere, cards included', () => {
    const id = placeComponentForTest(canvas, 'cdn', { x: 40, y: 50 });
    const card = host.querySelector(`[data-testid="blueprint-node-${id}"]`) as HTMLElement;
    const { panX } = canvas.getView!();
    card.dispatchEvent(pointer('pointerdown', { clientX: 100, clientY: 100, button: 1 }));
    window.dispatchEvent(pointer('pointermove', { clientX: 140, clientY: 100 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 140, clientY: 100 }));
    expect(canvas.getView!().panX).toBe(panX + 40);
    expect(canvas.getGraph().nodes[0]?.position).toEqual({ x: 40, y: 50 });
  });

  it('pinch zooms around the midpoint between the fingers', () => {
    const before = worldAt(canvas, 400, 300);
    host.dispatchEvent(pointer('pointerdown', { clientX: 350, clientY: 300, pointerId: 11, pointerType: 'touch' }));
    host.dispatchEvent(pointer('pointerdown', { clientX: 450, clientY: 300, pointerId: 12, pointerType: 'touch' }));
    window.dispatchEvent(pointer('pointermove', { clientX: 300, clientY: 300, pointerId: 11, pointerType: 'touch' }));
    window.dispatchEvent(pointer('pointermove', { clientX: 500, clientY: 300, pointerId: 12, pointerType: 'touch' }));
    window.dispatchEvent(pointer('pointerup', { clientX: 300, clientY: 300, pointerId: 11, pointerType: 'touch' }));
    window.dispatchEvent(pointer('pointerup', { clientX: 500, clientY: 300, pointerId: 12, pointerType: 'touch' }));
    expect(canvas.getZoom()).toBeCloseTo(2);
    const after = worldAt(canvas, 400, 300);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('lock: cards do not move, no new edges, no drops, no deletes; navigation still works', () => {
    const a = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    placeComponentForTest(canvas, 'app_server', { x: 300, y: 0 });
    canvas.setLocked!(true);
    expect(canvas.isLocked!()).toBe(true);
    expect(window.__GAME_STATE__.canvasView?.locked).toBe(true);

    const card = host.querySelector(`[data-testid="blueprint-node-${a}"]`) as HTMLElement;
    card.setPointerCapture = () => undefined;
    card.dispatchEvent(pointer('pointerdown', { clientX: 20, clientY: 20 }));
    window.dispatchEvent(pointer('pointermove', { clientX: 220, clientY: 120 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 220, clientY: 120 }));
    expect(canvas.getGraph().nodes[0]?.position).toEqual({ x: 0, y: 0 });

    host.dispatchEvent(
      new CustomEvent<PaletteDropDetail>(PALETTE_DROP_EVENT, { detail: { type: 'cdn', clientX: 100, clientY: 100 } }),
    );
    expect(canvas.getGraph().nodes).toHaveLength(2);

    const out = card.querySelector<HTMLElement>('[data-handle="out"]')!;
    out.dispatchEvent(pointer('pointerdown', { clientX: 190, clientY: 40 }));
    expect(window.__GAME_STATE__.canvasInteraction?.linkingFromId ?? null).toBeNull();

    card.dispatchEvent(pointer('pointerdown', { clientX: 20, clientY: 20 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 20, clientY: 20 }));
    card.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    expect(canvas.getGraph().nodes).toHaveLength(2);

    host.dispatchEvent(wheel({ clientX: 10, clientY: 10, deltaY: -100 }));
    expect(canvas.getZoom()).toBeCloseTo(1.1);

    canvas.setLocked!(false);
    connectForTest(canvas, a, canvas.getGraph().nodes[1]!.id);
    expect(canvas.getGraph().edges).toHaveLength(1);
  });

  it('centerOn moves the view so a world point sits mid-canvas (minimap clicks)', () => {
    canvas.centerOn!(1000, 500);
    const mid = worldAt(canvas, 400, 300);
    expect(mid.x).toBeCloseTo(1000);
    expect(mid.y).toBeCloseTo(500);
  });
});
