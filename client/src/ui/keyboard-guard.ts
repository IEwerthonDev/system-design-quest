/**
 * One guard for every keyboard shortcut of the game (CANVAS-V2 §3): single-letter shortcuts never fire
 * while typing, with Ctrl/Cmd/Alt held (Ctrl+G is the browser's, not the glossary's) or with a modal
 * dialog over the screen.
 */

const NON_TEXT_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color']);

/** Typing into a field (text input, textarea, select, contenteditable). An event on the window looks at the focus. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el =
    target instanceof Node ? target : typeof document === 'undefined' ? null : document.activeElement;
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(el.type);
  return el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || el.isContentEditable === true;
}

/** A modal dialog is on screen (not hidden, not inert). */
export function isModalOpen(doc: Document = document): boolean {
  return [...doc.querySelectorAll<HTMLElement>('[aria-modal="true"], dialog[open]')].some(
    (el) => !el.hidden && !el.closest('[hidden]') && !el.closest('[inert]'),
  );
}

/** Ctrl, Cmd or Alt held. */
export function hasModifier(ev: KeyboardEvent): boolean {
  return ev.ctrlKey || ev.metaKey || ev.altKey;
}

/**
 * A single-key shortcut (letter, digit, symbol) may run: not handled yet, no Ctrl/Cmd/Alt,
 * not typing and no modal dialog open.
 */
export function canRunKeyShortcut(ev: KeyboardEvent, doc: Document = document): boolean {
  return !ev.defaultPrevented && !hasModifier(ev) && !isTypingTarget(ev.target) && !isModalOpen(doc);
}
