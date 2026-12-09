/**
 * Nome da peça no cartão (AD-128): só apresentação, o texto salvo no grafo não muda.
 */

export interface LabelParts {
  /** Nome em destaque (até 2 linhas). */
  main: string;
  /** Complemento entre parênteses no fim, sem os parênteses; vazio quando não há. */
  sub: string;
}

const balanced = (s: string): boolean => {
  let depth = 0;
  for (const ch of s) {
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
};

/**
 * `"Nome (complemento)"` → `{ main: "Nome", sub: "complemento" }`. Só separa o último grupo entre parênteses
 * quando ele fecha o texto, vem depois de um espaço e não tem parênteses dentro; fora disso, `sub` fica vazio.
 */
export function splitLabel(label: string): LabelParts {
  const text = label.trim();
  const whole = { main: text, sub: '' };
  if (!text.endsWith(')')) return whole;
  const open = text.lastIndexOf('(');
  if (open <= 0 || !/\s/.test(text[open - 1]!)) return whole;
  const inner = text.slice(open + 1, -1);
  if (inner.includes(')') || inner.trim() === '') return whole;
  const main = text.slice(0, open).trim();
  if (main === '' || !balanced(main)) return whole;
  return { main, sub: inner.trim() };
}

/** Degraus do nome: tamanho padrão, um degrau menor e, se nem ele couber, o menor com reticências. */
export type LabelFit = 'base' | 'small' | 'clip';

/** Tamanhos em px de cada degrau por camada de zoom (perto/longe) e cartão compacto do toque. */
export const LABEL_FONT_PX = {
  near: { base: 18, small: 15 },
  touchNear: { base: 15, small: 13 },
  far: { base: 22, small: 18 },
} as const;

/** Próximo degrau depois de medir o atual: só desce quando o nome não cabe em 2 linhas; `clip` é o fim. */
export function nextLabelFit(current: LabelFit, overflows: boolean): LabelFit {
  if (!overflows) return current;
  return current === 'base' ? 'small' : 'clip';
}

/** A dica do editor aparece a partir deste tamanho (só aviso, não bloqueia). */
export const LONG_LABEL_HINT_CHARS = 32;

export function isLongLabel(label: string): boolean {
  return [...label.trim()].length >= LONG_LABEL_HINT_CHARS;
}
