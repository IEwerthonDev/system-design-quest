import { afterEach, describe, expect, it } from 'vitest';
import { canRunKeyShortcut, isModalOpen, isTypingTarget } from './keyboard-guard';

const key = (k: string, init: KeyboardEventInit = {}): KeyboardEvent => new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });

describe('guard único dos atalhos', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('digitando: campo de texto, textarea, select e contenteditable; slider e checkbox não', () => {
    const text = document.createElement('input');
    const range = Object.assign(document.createElement('input'), { type: 'range' });
    const area = document.createElement('textarea');
    const sel = document.createElement('select');
    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect([text, area, sel, editable].map(isTypingTarget)).toEqual([true, true, true, true]);
    expect(isTypingTarget(range)).toBe(false);
    expect(isTypingTarget(document.createElement('button'))).toBe(false);
    /* evento na janela (sem nó como alvo) olha o foco */
    document.body.append(text);
    text.focus();
    expect(isTypingTarget(window)).toBe(true);
    expect(isTypingTarget(document)).toBe(false);
  });

  it('atalho de uma tecla não roda com Ctrl/Cmd/Alt, digitando, já tratado ou com diálogo modal aberto', () => {
    const btn = document.createElement('button');
    document.body.append(btn);
    const on = (ev: KeyboardEvent): boolean => {
      let ok = false;
      btn.addEventListener('keydown', (e) => (ok = canRunKeyShortcut(e)), { once: true });
      btn.dispatchEvent(ev);
      return ok;
    };
    expect(on(key('g'))).toBe(true);
    expect(on(key('g', { ctrlKey: true }))).toBe(false);
    expect(on(key('g', { metaKey: true }))).toBe(false);
    expect(on(key('g', { altKey: true }))).toBe(false);
    const handled = key('g');
    handled.preventDefault();
    expect(on(handled)).toBe(false);

    const scrim = document.createElement('div');
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    scrim.append(dialog);
    document.body.append(scrim);
    expect(isModalOpen()).toBe(true);
    expect(on(key('g'))).toBe(false);
    scrim.hidden = true;
    expect(isModalOpen()).toBe(false);
    expect(on(key('g'))).toBe(true);
  });
});
