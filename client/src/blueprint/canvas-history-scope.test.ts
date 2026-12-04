import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mountBlueprintCanvas, placeComponentForTest, type BlueprintCanvas } from './blueprint-canvas';
import { createSession, resetSessionStore } from '../session/session-store';
import { initGameState } from '../test-hook';
import { mountPhaseNavigation, type PhaseNavigation } from '../session/phase-navigation';
import { clearAppUi } from '../bootstrap';

type BlueprintWindow = Window & { __BLUEPRINT__?: BlueprintCanvas };

const pressUndo = (target: EventTarget = document): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
};

describe('undo history scope', () => {
  let host: HTMLElement;
  let container: HTMLElement;
  let canvas: BlueprintCanvas;
  const navs: PhaseNavigation[] = [];

  beforeEach(() => {
    resetSessionStore();
    initGameState();
    document.body.innerHTML = '';
    host = document.createElement('div');
    container = document.createElement('div');
    document.body.append(host, container);
    createSession('url-shortener', 'study');
    canvas = mountBlueprintCanvas(host);
    (window as BlueprintWindow).__BLUEPRINT__ = canvas;
  });

  afterEach(() => {
    navs.splice(0).forEach((nav) => nav.destroy());
    canvas.destroy();
    delete (window as BlueprintWindow).__BLUEPRINT__;
  });

  const openSandbox = (): PhaseNavigation => {
    const nav = mountPhaseNavigation(container, { mode: 'sandbox', problemId: '__sandbox__', canvas: host });
    navs.push(nav);
    return nav;
  };

  it('does not undo into the previous problem after switching problems', () => {
    openSandbox();
    placeComponentForTest(canvas, 'app_server', { x: 10, y: 10 });
    clearAppUi(container, host);

    openSandbox();
    expect(canvas.getGraph().nodes).toHaveLength(0);
    expect(canvas.undo()).toBe(false);
    pressUndo();
    expect(canvas.getGraph().nodes).toHaveLength(0);
  });

  it('ignores Ctrl+Z outside the canvas phase (home screen)', () => {
    openSandbox();
    placeComponentForTest(canvas, 'app_server', { x: 10, y: 10 });
    clearAppUi(container, host);

    pressUndo();
    expect(canvas.getGraph().nodes).toHaveLength(1);
  });

  it('keeps simulation changes out of undo', () => {
    placeComponentForTest(canvas, 'app_server', { x: 10, y: 10 });
    canvas.updateSimulation({ running: true });
    canvas.updateSimulation({ traffic: 3 });

    expect(canvas.undo()).toBe(true);
    expect(canvas.getGraph().nodes).toHaveLength(0);
    expect(canvas.getGraph().simulation).toMatchObject({ running: true, rps: 8_000 });
  });

  it('undoes with Ctrl+Z while a slider has focus', () => {
    placeComponentForTest(canvas, 'app_server', { x: 10, y: 10 });
    const slider = document.createElement('input');
    slider.type = 'range';
    document.body.append(slider);

    pressUndo(slider);
    expect(canvas.getGraph().nodes).toHaveLength(0);
  });
});
