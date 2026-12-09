import { parseNoteMarkdown, type NoteInline } from '@sdq/shared';

function inlineNodes(parts: readonly NoteInline[]): Node[] {
  return parts.map((part) => {
    if (part.type === 'br') return document.createElement('br');
    if (part.type === 'code') {
      const code = document.createElement('code');
      code.textContent = part.text;
      return code;
    }
    let node: HTMLElement | Text;
    if (part.type === 'link') {
      const a = document.createElement('a');
      a.href = part.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = part.text;
      node = a;
    } else node = document.createTextNode(part.text);
    if (!part.bold) return node;
    const strong = document.createElement('strong');
    strong.append(node);
    return strong;
  });
}

/**
 * Texto da nota em DOM (AD-126): parágrafos, listas, negrito, código e links http/https. Só createElement e
 * textContent: o texto do jogador nunca passa por innerHTML.
 */
export function renderNoteMarkdown(text: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const block of parseNoteMarkdown(text)) {
    if (block.type === 'paragraph') {
      const p = document.createElement('p');
      p.append(...inlineNodes(block.inline));
      fragment.append(p);
      continue;
    }
    const ul = document.createElement('ul');
    for (const item of block.items) {
      const li = document.createElement('li');
      li.append(...inlineNodes(item));
      ul.append(li);
    }
    fragment.append(ul);
  }
  return fragment;
}

/** Estilo do texto renderizado (cartão do canvas e leitor do link). */
export const NOTE_PROSE_CSS = `
  .sdq-note-prose { overflow-wrap: anywhere; }
  .sdq-note-prose p, .sdq-note-prose ul { margin: 0 0 6px; }
  .sdq-note-prose p:last-child, .sdq-note-prose ul:last-child { margin-bottom: 0; }
  .sdq-note-prose ul { padding-left: 18px; }
  .sdq-note-prose li { margin: 2px 0; }
  .sdq-note-prose strong { color: var(--g-bone, #ede8f1); font-weight: 700; }
  .sdq-note-prose a { color: var(--g-arcane, #c493ea); text-decoration: underline; text-underline-offset: 2px; }
  .sdq-note-prose a:focus-visible { outline: 2px solid var(--g-focus, #c493ea); outline-offset: 2px; }
  .sdq-note-prose code { font: 500 0.9em/1.3 var(--g-font-mono, monospace); background: var(--g-abyss, #0a0810); padding: 0 3px; border-radius: 2px; }
`;
