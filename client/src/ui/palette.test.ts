import { t } from '../i18n/t';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ComponentType } from '@sdq/shared';
import { TIER_1_TYPES } from '@sdq/shared';
import {
  mountPalette,
  PALETTE_DROP_EVENT,
  PALETTE_MIME_TYPE,
  type PaletteDropDetail,
} from './palette';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';

/** jsdom lacks DragEvent — minimal event with dataTransfer + coordinates */
function createDragEvent(
  type: string,
  init: { dataTransfer?: DataTransfer; clientX?: number; clientY?: number },
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: init.dataTransfer ?? null });
  Object.defineProperty(event, 'clientX', { value: init.clientX ?? 0 });
  Object.defineProperty(event, 'clientY', { value: init.clientY ?? 0 });
  return event;
}

/** Minimal DataTransfer mock for jsdom drag/drop tests */
function createDataTransferMock(): DataTransfer {
  const store = new Map<string, string>();
  return {
    dropEffect: 'none',
    effectAllowed: 'none',
    files: [] as unknown as FileList,
    items: [] as unknown as DataTransferItemList,
    get types() {
      return [...store.keys()] as readonly string[];
    },
    clearData: (format?: string) => {
      if (format) store.delete(format);
      else store.clear();
    },
    getData: (format: string) => store.get(format) ?? '',
    setData: (format: string, value: string) => {
      store.set(format, value);
    },
    setDragImage: () => undefined,
  } as DataTransfer;
}

describe('component palette', () => {
  let container: HTMLDivElement;
  let dropTarget: HTMLCanvasElement;

  beforeEach(() => {
    container = document.createElement('div');
    dropTarget = document.createElement('canvas');
    dropTarget.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    document.body.append(container, dropTarget);
  });

  afterEach(() => {
    container.remove();
    dropTarget.remove();
    document.documentElement.classList.remove('sdq-palette-is-collapsed');
  });

  it('renders tier-1 components grouped by palette categories', () => {
    mountPalette(container, { tier: 1 });

    const items = container.querySelectorAll('[data-component-type]');
    expect(items.length).toBe(15);

    const types = [...items].map((el) => el.getAttribute('data-component-type'));
    expect(types).toEqual(expect.arrayContaining([...TIER_1_TYPES]));
  });

  it('minimizes and expands the Componentes palette on desktop', () => {
    const palette = mountPalette(container, { tier: 1 });
    const btn = container.querySelector<HTMLButtonElement>('[data-testid="palette-collapse"]');
    expect(btn).toBeTruthy();
    expect(btn?.getAttribute('aria-expanded')).toBe('true');

    btn!.click();
    expect(palette.root.classList.contains('sdq-palette--collapsed')).toBe(true);
    expect(btn?.dataset.glyph).toBe('chevron-right');
    expect(btn?.getAttribute('aria-expanded')).toBe('false');
    expect(document.documentElement.classList.contains('sdq-palette-is-collapsed')).toBe(true);

    const css = document.getElementById('sdq-palette-styles')?.textContent ?? '';
    expect(css).toMatch(/\.sdq-palette\.sdq-palette--collapsed\s*\{[^}]*width:\s*52px/);

    btn!.click();
    expect(palette.root.classList.contains('sdq-palette--collapsed')).toBe(false);
    expect(btn?.dataset.glyph).toBe('chevron-left');
    expect(document.documentElement.classList.contains('sdq-palette-is-collapsed')).toBe(false);
  });

  it('shows category headings Client, Edge, Traffic, Compute, Data, Messaging, Observability', () => {
    mountPalette(container, { tier: 1 });

    const headings = [...container.querySelectorAll('[data-palette-category]')].map(
      (el) => el.textContent?.trim(),
    );

    expect(headings).toContain(t('category.client'));
    expect(headings).toContain(t('category.edge'));
    expect(headings).toContain(t('category.traffic'));
    expect(headings).toContain(t('category.compute'));
    expect(headings).toContain(t('category.data'));
    expect(headings).toContain(t('category.messaging'));
    expect(headings).toContain(t('category.observability'));
  });

  it('marks palette items as draggable with component labels', () => {
    mountPalette(container, { tier: 1 });

    const lb = container.querySelector('[data-component-type="load_balancer"]');
    expect(lb?.getAttribute('draggable')).toBe('true');
    expect(lb?.textContent).toBe('Load Balancer');
  });

  it('dispatches palette:drop with ComponentType when dropped on canvas', () => {
    mountPalette(container, { tier: 1, dropTarget });

    const handler = vi.fn();
    dropTarget.addEventListener(PALETTE_DROP_EVENT, handler);

    const item = container.querySelector('[data-component-type="app_server"]') as HTMLElement;
    const dataTransfer = createDataTransferMock();

    item.dispatchEvent(createDragEvent('dragstart', { dataTransfer }));

    expect(dataTransfer.getData(PALETTE_MIME_TYPE)).toBe('app_server');

    dataTransfer.setData(PALETTE_MIME_TYPE, 'app_server');
    dropTarget.dispatchEvent(
      createDragEvent('drop', {
        dataTransfer,
        clientX: 120,
        clientY: 80,
      }),
    );

    expect(handler).toHaveBeenCalledTimes(1);
    const event = handler.mock.calls[0]?.[0] as CustomEvent<PaletteDropDetail>;
    expect(event.detail.type).toBe('app_server');
    expect(event.detail.clientX).toBe(120);
    expect(event.detail.clientY).toBe(80);
  });

  it('AD-145: drop over an overlay inside the canvas rectangle places; dragenter is cancelled; over the Grimório it does not', () => {
    mountPalette(container, { tier: 1, dropTarget });
    const handler = vi.fn();
    dropTarget.addEventListener(PALETTE_DROP_EVENT, handler);
    const overlay = document.createElement('section');
    document.body.append(overlay);
    const dataTransfer = createDataTransferMock();
    dataTransfer.setData(PALETTE_MIME_TYPE, 'app_server');

    const enter = createDragEvent('dragenter', { dataTransfer, clientX: 300, clientY: 500 });
    overlay.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(dropTarget.getAttribute('data-drop-active')).toBe('true');
    const over = createDragEvent('dragover', { dataTransfer, clientX: 300, clientY: 500 });
    overlay.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);

    overlay.dispatchEvent(createDragEvent('drop', { dataTransfer, clientX: 300, clientY: 500 }));
    expect(handler).toHaveBeenCalledTimes(1);
    expect(dropTarget.hasAttribute('data-drop-active')).toBe(false);

    const outside = createDragEvent('dragover', { dataTransfer, clientX: 900, clientY: 500 });
    overlay.dispatchEvent(outside);
    expect(outside.defaultPrevented).toBe(false);

    const palette = container.querySelector('[data-testid="component-palette"]') as HTMLElement;
    const onPalette = createDragEvent('dragover', { dataTransfer, clientX: 300, clientY: 500 });
    palette.dispatchEvent(onPalette);
    expect(onPalette.defaultPrevented).toBe(false);
    palette.dispatchEvent(createDragEvent('drop', { dataTransfer, clientX: 300, clientY: 500 }));
    expect(handler).toHaveBeenCalledTimes(1);
    overlay.remove();
  });

  it('AD-145: a drag that is not a rune is left alone', () => {
    mountPalette(container, { tier: 1, dropTarget });
    const dataTransfer = createDataTransferMock();
    dataTransfer.setData('Files', 'x');
    const over = createDragEvent('dragover', { dataTransfer, clientX: 300, clientY: 300 });
    dropTarget.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    expect(dropTarget.hasAttribute('data-drop-active')).toBe(false);
  });

  it('dispatches one placement after repeated palette mount and destroy cycles', () => {
    for (let visit = 0; visit < 5; visit += 1) {
      const handle = mountPalette(container, { tier: 1, dropTarget });
      handle.destroy();
    }

    mountPalette(container, { tier: 1, dropTarget });
    const handler = vi.fn();
    dropTarget.addEventListener(PALETTE_DROP_EVENT, handler);
    const dataTransfer = createDataTransferMock();
    dataTransfer.setData(PALETTE_MIME_TYPE, 'app_server');

    dropTarget.dispatchEvent(
      createDragEvent('drop', {
        dataTransfer,
        clientX: 120,
        clientY: 80,
      }),
    );

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('removes palette chrome and its locale listener when destroyed', () => {
    const removeListener = vi.spyOn(window, 'removeEventListener');
    const handle = mountPalette(container, { tier: 1, dropTarget });

    handle.destroy();

    expect(handle.root.isConnected).toBe(false);
    expect(handle.fab.isConnected).toBe(false);
    expect(handle.backdrop.isConnected).toBe(false);
    expect(removeListener).toHaveBeenCalledWith(LOCALE_CHANGE_EVENT, expect.any(Function));
    removeListener.mockRestore();
  });

  it('tap-to-add places a component on phone / coarse pointer', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    const matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('pointer: coarse') || query.includes('hover: none'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMedia);

    dropTarget.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 400,
        height: 600,
        right: 400,
        bottom: 600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    mountPalette(container, { tier: 1, dropTarget });
    const handler = vi.fn();
    dropTarget.addEventListener(PALETTE_DROP_EVENT, handler);

    const item = container.querySelector('[data-component-type="cache_redis"]') as HTMLElement;
    item.click();

    expect(handler).toHaveBeenCalledTimes(1);
    const event = handler.mock.calls[0]?.[0] as CustomEvent<{
      type: ComponentType;
      source?: string;
    }>;
    expect(event.detail.type).toBe('cache_redis');
    expect(event.detail.source).toBe('tap');
    expect(container.querySelector('.sdq-palette')?.classList.contains('sdq-palette--collapsed')).toBe(
      true,
    );

    vi.unstubAllGlobals();
  });

  it('opens drawer via FAB and closes on backdrop on phone', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    document.documentElement.classList.add('sdq-layout--phone');

    const handle = mountPalette(container, { tier: 1, dropTarget });
    expect(handle.isOpen()).toBe(false);
    expect(container.querySelector('[data-testid="palette-fab"]')).toBeTruthy();

    handle.fab.click();
    expect(handle.isOpen()).toBe(true);
    expect(document.documentElement.classList.contains('sdq-palette-is-collapsed')).toBe(false);

    const backdrop = container.querySelector('[data-testid="palette-backdrop"]') as HTMLElement;
    backdrop.click();
    expect(handle.isOpen()).toBe(false);

    document.documentElement.classList.remove('sdq-layout--phone');
    vi.unstubAllGlobals();
  });
});
