import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindCanvasShortcuts, mountShortcutsDialog, type CanvasShortcutHandlers } from './canvas-shortcuts';
import { filterCommands, mountCommandPalette, type CanvasCommand } from './command-palette';

function handlers(active = true): CanvasShortcutHandlers & Record<string, ReturnType<typeof vi.fn>> {
  return {
    isActive: vi.fn(() => active),
    toggleMinimap: vi.fn(),
    toggleLock: vi.fn(),
    toggleLeft: vi.fn(),
    toggleRight: vi.fn(),
    toggleSimulation: vi.fn(),
    setMode: vi.fn(),
    focusSearch: vi.fn(),
    openCommands: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    openShortcuts: vi.fn(),
  } as never;
}

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(ev);
  return ev;
}

describe('atalhos do canvas (CANVAS-V2 §3)', () => {
  let h: ReturnType<typeof handlers>;
  let unbind: () => void;
  beforeEach(() => {
    h = handlers();
    unbind = bindCanvasShortcuts(h);
  });
  afterEach(() => {
    unbind();
    document.body.innerHTML = '';
  });

  it('com diálogo modal aberto as teclas de uma letra e símbolo não disparam', () => {
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    document.body.append(modal);
    for (const k of ['m', 'l', '1', '/', '?', ']', '+']) press(k);
    expect(h.toggleMinimap).not.toHaveBeenCalled();
    expect(h.toggleLock).not.toHaveBeenCalled();
    expect(h.setMode).not.toHaveBeenCalled();
    expect(h.focusSearch).not.toHaveBeenCalled();
    expect(h.openShortcuts).not.toHaveBeenCalled();
    expect(h.toggleRight).not.toHaveBeenCalled();
    expect(h.zoomIn).not.toHaveBeenCalled();
    modal.remove();
    press('m');
    expect(h.toggleMinimap).toHaveBeenCalledTimes(1);
  });

  it('a lista do "?" mostra G (glossário), I (ficha da runa) e Ctrl+D (duplicar)', () => {
    const dialog = mountShortcutsDialog(document.body);
    dialog.open();
    const keys = [...document.querySelectorAll('[data-testid="canvas-shortcuts"] dd')].map((dd) => dd.textContent);
    expect(keys).toEqual(expect.arrayContaining(['G', 'I', 'Ctrl+D']));
    dialog.destroy();
  });

  it('cada tecla chama a ação certa', () => {
    press('m');
    expect(h.toggleMinimap).toHaveBeenCalledTimes(1);
    press('L');
    expect(h.toggleLock).toHaveBeenCalledTimes(1);
    expect(press('b', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(h.toggleLeft).toHaveBeenCalledTimes(1);
    press(']');
    expect(h.toggleRight).toHaveBeenCalledTimes(1);
    press('Enter', { shiftKey: true });
    expect(h.toggleSimulation).toHaveBeenCalledTimes(1);
    press('1');
    press('2');
    press('3');
    expect(vi.mocked(h.setMode).mock.calls.map((c) => c[0])).toEqual(['design', 'disaster', 'diagram']);
    expect(press('/').defaultPrevented).toBe(true);
    expect(h.focusSearch).toHaveBeenCalledTimes(1);
    press('k', { ctrlKey: true });
    press('k', { metaKey: true });
    expect(h.openCommands).toHaveBeenCalledTimes(2);
    press('+');
    press('=');
    press('-');
    expect(h.zoomIn).toHaveBeenCalledTimes(2);
    expect(h.zoomOut).toHaveBeenCalledTimes(1);
    press('?', { shiftKey: true });
    expect(h.openShortcuts).toHaveBeenCalledTimes(1);
  });

  it('nenhum atalho de letra solta dispara digitando num campo', () => {
    const input = document.createElement('input');
    const area = document.createElement('textarea');
    document.body.append(input, area);
    for (const target of [input, area]) {
      for (const key of ['m', 'l', ']', '1', '2', '3', '/', '+', '-', '?']) press(key, {}, target);
      press('Enter', { shiftKey: true }, target);
      press('b', { ctrlKey: true }, target);
    }
    for (const fn of ['toggleMinimap', 'toggleLock', 'toggleRight', 'setMode', 'focusSearch', 'zoomIn', 'zoomOut', 'openShortcuts', 'toggleSimulation', 'toggleLeft']) {
      expect(h[fn], fn).not.toHaveBeenCalled();
    }
  });

  it('Ctrl+K abre os comandos mesmo com foco num campo', () => {
    const input = document.createElement('input');
    document.body.append(input);
    press('k', { ctrlKey: true }, input);
    expect(h.openCommands).toHaveBeenCalledTimes(1);
  });

  it('um slider não conta como campo de texto', () => {
    const range = document.createElement('input');
    range.type = 'range';
    document.body.append(range);
    press('m', {}, range);
    expect(h.toggleMinimap).toHaveBeenCalledTimes(1);
  });

  it('Ctrl+M, Shift+M e Alt+1 não são atalhos', () => {
    press('m', { ctrlKey: true });
    press('M', { shiftKey: true });
    press('1', { altKey: true });
    expect(h.toggleMinimap).not.toHaveBeenCalled();
    expect(h.setMode).not.toHaveBeenCalled();
  });

  it('fora do canvas (outra fase ou diálogo aberto) nada dispara', () => {
    unbind();
    const off = handlers(false);
    unbind = bindCanvasShortcuts(off);
    press('m');
    press('k', { ctrlKey: true });
    expect(off.toggleMinimap).not.toHaveBeenCalled();
    expect(off.openCommands).not.toHaveBeenCalled();
  });
});

describe('lista de atalhos (?)', () => {
  it('abre, lista os atalhos e fecha com Esc devolvendo o foco', () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const dialog = mountShortcutsDialog(document.body);
    dialog.open();
    expect(dialog.isOpen()).toBe(true);
    expect(dialog.root.textContent).toContain('Shift+Enter');
    expect(dialog.root.textContent).toContain('Ctrl+K');
    dialog.root.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dialog.isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    dialog.destroy();
  });
});

describe('menu de comandos (Ctrl+K)', () => {
  const ran: string[] = [];
  const commands: CanvasCommand[] = [
    { id: 'sim', group: 'action', label: 'Simular', keys: 'Shift+Enter', run: () => ran.push('sim') },
    { id: 'mode-disaster', group: 'mode', label: 'Desastre', keys: '2', run: () => ran.push('disaster') },
    { id: 'add-rate_limiter', group: 'add', label: 'Adicionar Rate Limiter', keywords: 'contador 429', run: () => ran.push('rl') },
    { id: 'add-cache_redis', group: 'add', label: 'Adicionar Cache', keywords: 'memoria', run: () => ran.push('cache') },
    { id: 'off', group: 'action', label: 'Desabilitado', disabled: true, run: () => ran.push('off') },
  ];

  it('filtra por nome e palavra de uso', () => {
    expect(filterCommands(commands, '429').map((c) => c.id)).toEqual(['add-rate_limiter']);
    expect(filterCommands(commands, 'desas').map((c) => c.id)).toEqual(['mode-disaster']);
    expect(filterCommands(commands, '').map((c) => c.id)).not.toContain('off');
  });

  it('setas escolhem, Enter roda e fecha, Esc fecha sem rodar', () => {
    ran.length = 0;
    const palette = mountCommandPalette(document.body, () => commands);
    palette.open();
    const input = palette.root.querySelector<HTMLInputElement>('[data-testid="command-input"]')!;
    expect(document.activeElement).toBe(input);
    input.value = 'adicionar';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(ran).toEqual(['cache']);
    expect(palette.isOpen()).toBe(false);
    palette.open();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(palette.isOpen()).toBe(false);
    expect(ran).toEqual(['cache']);
    palette.destroy();
  });

  it('sem resultado mostra a frase de vazio', () => {
    const palette = mountCommandPalette(document.body, () => commands);
    palette.open();
    const input = palette.root.querySelector<HTMLInputElement>('[data-testid="command-input"]')!;
    input.value = 'xyzzy';
    input.dispatchEvent(new Event('input'));
    expect(palette.root.textContent).toContain('Nenhum comando com “xyzzy”');
    palette.destroy();
  });
});
