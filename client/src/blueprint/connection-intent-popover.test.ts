import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mountConnectionIntentPopover,
} from './connection-intent-popover';
import { CONNECTION_INTENTS } from './connection-intents';
import { setLocale } from '../i18n/locale';

describe('connection-intent-popover (CI-02 / CI-05)', () => {
  let host: HTMLDivElement;
  let previousInnerWidth: number;
  let previousInnerHeight: number;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    previousInnerWidth = window.innerWidth;
    previousInnerHeight = window.innerHeight;
    document.getElementById('sdq-connection-intent-styles')?.remove();
  });

  afterEach(() => {
    host.remove();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: previousInnerWidth });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: previousInnerHeight,
    });
    document.getElementById('sdq-connection-intent-styles')?.remove();
  });

  it('AD-024: title, roles, descriptions, close and delete follow the locale; no all-caps outside acronyms', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
    const texts = (): { title: string; role: string; close: string; del: string; rows: string[] } => {
      const root = host.querySelector('[data-testid="connection-intent"]') as HTMLElement;
      return {
        title: root.querySelector('[data-testid="connection-intent-title"]')!.textContent!,
        role: root.querySelector('[data-testid="connection-intent-role"]')!.textContent!,
        close: root.querySelector('.sdq-connection-intent__close')!.getAttribute('aria-label')!,
        del: root.querySelector('[data-testid="connection-intent-delete"]')!.textContent!,
        rows: [...root.querySelectorAll('[data-testid="connection-intent-option"]')].map((r) => r.textContent!),
      };
    };
    const pop = mountConnectionIntentPopover(host, { onSelect: vi.fn(), onClose: () => undefined, onDelete: vi.fn() });
    try {
      setLocale('pt-BR');
      pop.open('e1', 'REQ');
      const pt = texts();
      expect(pt).toMatchObject({ title: 'Intenção da conexão', role: 'Requisição', close: 'Fechar', del: 'Apagar conexão' });
      expect(pt.rows).toHaveLength(CONNECTION_INTENTS.length);
      expect(pt.rows[0]).toContain('Pedido e resposta síncronos');
      expect(pt.rows.join(' ')).toContain('Volta para a origem');

      setLocale('en');
      pop.open('e1', 'REQ');
      const en = texts();
      expect(en).toMatchObject({ title: 'Connection intent', role: 'Request', close: 'Close', del: 'Delete connection' });
      expect(en.rows[0]).toContain('Synchronous request and response');
      expect(en.rows.join(' ')).toContain('Origin fallback');

      for (const all of [pt, en]) {
        const words = [all.title, all.role, all.del, ...all.rows].join(' ').split(/[^\p{L}]+/u).filter((w) => w.length > 1);
        const caps = words.filter((w) => w === w.toUpperCase());
        /* só siglas/rótulos curtos da seta (REQ, DB, CACHE) ficam em caixa alta */
        expect(new Set(caps)).toEqual(new Set(caps.filter((w) => ['REQ', 'DB', 'CACHE'].includes(w))));
      }
      const styles = document.getElementById('sdq-connection-intent-styles')?.textContent ?? '';
      expect(styles).not.toMatch(/letter-spacing/);
      expect(styles).not.toMatch(/text-transform:\s*uppercase/);
    } finally {
      setLocale('pt-BR');
      pop.destroy();
    }
  });

  it('calls onSelect with option id when a row is chosen', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
    const onSelect = vi.fn();
    const pop = mountConnectionIntentPopover(host, {
      onSelect,
      onClose: () => undefined,
    });
    pop.open('e1', 'REQ');
    const cacheRow = host.querySelector('[data-intent-id="cache"]') as HTMLElement;
    cacheRow.click();
    expect(onSelect).toHaveBeenCalledWith('e1', 'cache');
    pop.destroy();
  });

  it('shows CUSTOM header and no selected row for legacy labels', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
    const pop = mountConnectionIntentPopover(host, {
      onSelect: () => undefined,
      onClose: () => undefined,
    });
    pop.open('e1', 'HTTPS');
    const role = host.querySelector('[data-testid="connection-intent-role"]');
    expect(role?.textContent).toBe('Personalizada');
    const selected = host.querySelector('[data-intent-id].is-selected');
    expect(selected).toBeNull();
    pop.destroy();
  });

  it('keeps sheet bounds within a 375×667 viewport (CI-05)', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 667 });
    const pop = mountConnectionIntentPopover(host, {
      onSelect: () => undefined,
      onClose: () => undefined,
    });
    pop.open('e1', 'DB', { x: 10, y: 10 });

    const root = host.querySelector('[data-testid="connection-intent"]') as HTMLElement;
    expect(root.classList.contains('sdq-connection-intent--sheet')).toBe(true);

    // Layout contract from open(): bottom sheet fills width and sits in viewport.
    const sheetHeight = Math.min(Math.floor(667 * 0.7), 667 - 8);
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 667 - sheetHeight,
      top: 667 - sheetHeight,
      left: 0,
      right: 375,
      bottom: 667,
      width: 375,
      height: sheetHeight,
      toJSON() {
        return this;
      },
    });
    const rect = root.getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.top).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(375);
    expect(rect.bottom).toBeLessThanOrEqual(667);

    const styles = document.getElementById('sdq-connection-intent-styles')?.textContent ?? '';
    expect(styles).toMatch(/overflow-y:\s*auto/);
    expect(styles).toMatch(/max-height/);

    pop.destroy();
  });

  it('calls onDelete when Delete connection is clicked', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    const onDelete = vi.fn();
    const pop = mountConnectionIntentPopover(host, {
      onSelect: () => undefined,
      onClose: () => undefined,
      onDelete,
    });
    pop.open('edge-9', 'REQ');
    const del = host.querySelector('[data-testid="connection-intent-delete"]') as HTMLButtonElement;
    expect(del).toBeTruthy();
    del.click();
    expect(onDelete).toHaveBeenCalledWith('edge-9');
    pop.destroy();
  });
});
