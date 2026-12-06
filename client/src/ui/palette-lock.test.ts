import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentType } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { mountPalette, PALETTE_DROP_EVENT, type PaletteHandle } from './palette';

describe('restricted Grimório (T17, RG-02.1)', () => {
  let container: HTMLDivElement;
  let dropTarget: HTMLDivElement;
  let handle: PaletteHandle;
  let unlocked: Set<ComponentType>;
  const placed = vi.fn();
  const refused = vi.fn();
  const tile = (type: string): HTMLElement => container.querySelector<HTMLElement>(`.sdq-palette__browse [data-component-type="${type}"]`)!;

  beforeEach(() => {
    setLocale('pt-BR');
    placed.mockReset();
    refused.mockReset();
    container = document.createElement('div');
    dropTarget = document.createElement('div');
    document.body.append(container, dropTarget);
    unlocked = new Set<ComponentType>(['client_web', 'load_balancer', 'app_server', 'sql_db']);
    handle = mountPalette(container, {
      tier: 2,
      dropTarget,
      lock: { isLocked: (t) => !unlocked.has(t), isNew: (t) => t === 'cache_redis', onRefused: refused, footerKey: 'rogue.palette.hint' },
    });
    dropTarget.addEventListener(PALETTE_DROP_EVENT, placed);
  });

  afterEach(() => {
    handle.destroy();
    container.remove();
    dropTarget.remove();
    vi.unstubAllGlobals();
  });

  it('shows locked types with a padlock and the text, not only dimmed', () => {
    const cache = tile('cache_redis');
    expect(cache.getAttribute('aria-disabled')).toBe('true');
    expect(cache.draggable).toBe(false);
    expect(cache.getAttribute('aria-label')).toBe('Cache, bloqueada: ganhe como recompensa');
    const lock = container.querySelector<HTMLElement>('[data-testid="palette-locked-cache_redis"]')!;
    expect(lock.hidden).toBe(false);
    expect(lock.textContent).toBe('Bloqueada: ganhe como recompensa');
    expect(lock.querySelector('svg')).not.toBeNull();
    expect(tile('app_server').hasAttribute('aria-disabled')).toBe(false);
    expect(container.querySelector('[data-testid="palette-footer"]')!.textContent).toContain('Réplicas e configurações nunca bloqueiam');
  });

  it('keyboard refuses a locked type and still places an unlocked one', () => {
    tile('cache_redis').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(placed).not.toHaveBeenCalled();
    expect(refused).toHaveBeenCalledWith('cache_redis');
    tile('app_server').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(placed).toHaveBeenCalledTimes(1);
  });

  it('drag refuses a locked type', () => {
    const ev = new Event('dragstart', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { setData: vi.fn() } });
    tile('cache_redis').dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(refused).toHaveBeenCalledWith('cache_redis');
  });

  it('tap refuses a locked type on touch', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('pointer: coarse') || query.includes('hover: none'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    tile('cache_redis').click();
    expect(placed).not.toHaveBeenCalled();
    expect(refused).toHaveBeenCalledWith('cache_redis');
  });

  it('a type won as a reward unlocks after refreshLocks and is marked "nova"', () => {
    unlocked.add('cache_redis');
    handle.refreshLocks();
    const cache = tile('cache_redis');
    expect(cache.hasAttribute('aria-disabled')).toBe(false);
    expect(cache.draggable).toBe(true);
    expect(cache.querySelector<HTMLElement>('.sdq-palette__new')!.hidden).toBe(false);
    expect(cache.querySelector('.sdq-palette__new')!.textContent).toBe('nova');
  });
});
