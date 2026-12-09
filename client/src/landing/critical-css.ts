import postcss, { type AtRule, type ChildNode, type Container, type Rule } from 'postcss';
import { DEFERRED_CSS_ATTR } from './deferred-css';

const PSEUDO = /::?[a-zA-Z-]+(\((?:[^()]|\([^()]*\))*\))?/g;
const ATTR_WITH_VALUE = /\[[^\]=]+[~|^$*]?=[^\]]*\]/g;
const KEEP_AT_RULES = new Set(['font-face', 'property', 'layer', 'charset']);

/**
 * Forma "larga" do seletor: sem pseudo-classes, pseudo-elementos nem atributos com valor (estados que o JS
 * liga depois). Na dúvida entra no crítico; o CSS completo chega logo atrás.
 */
function loosen(selector: string): string {
  let s = selector.replace(PSEUDO, '').replace(ATTR_WITH_VALUE, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/([>+~])\s*(?=[>+~])/g, '$1 * ');
  if (!s) return '*';
  if (/^[>+~]/.test(s)) s = `* ${s}`;
  if (/[>+~]$/.test(s)) s = `${s} *`;
  return s;
}

function matches(root: ParentNode, selector: string): boolean {
  const s = loosen(selector);
  if (/^(html|:root|\*)$/.test(s)) return true;
  try {
    return root.querySelector(s) !== null;
  } catch {
    return true;
  }
}

function animationNames(rule: Rule): string[] {
  const names: string[] = [];
  rule.walkDecls(/^animation(-name)?$/, (d) => {
    for (const part of d.value.split(/[\s,]+/)) if (/^[a-zA-Z_][\w-]*$/.test(part)) names.push(part);
  });
  return names;
}

/**
 * CSS crítico: as regras do bundle que acertam algum elemento de `root` (o topo e o hero pré-renderizados),
 * na mesma ordem do original, com @media/@supports preservados e só os @keyframes usados por elas.
 */
export function extractCriticalCss(css: string, root: ParentNode): string {
  const ast = postcss.parse(css);
  const used = new Set<string>();
  const keyframes: AtRule[] = [];

  const prune = (container: Container<ChildNode>): void => {
    for (const node of [...(container.nodes ?? [])]) {
      if (node.type === 'comment') node.remove();
      else if (node.type === 'rule') {
        if (node.selectors.some((sel) => matches(root, sel))) animationNames(node).forEach((n) => used.add(n));
        else node.remove();
      } else if (node.type === 'atrule') {
        const name = node.name.toLowerCase();
        if (name.endsWith('keyframes')) keyframes.push(node);
        else if (KEEP_AT_RULES.has(name)) continue;
        else if (node.nodes) {
          prune(node);
          if (!node.nodes.length) node.remove();
        } else node.remove();
      }
    }
  };
  prune(ast);
  for (const k of keyframes) if (!used.has(k.params.trim())) k.remove();
  return ast.toString().trim();
}

/**
 * Troca o `<link rel="stylesheet">` do bundle por preload + `<style>` com o crítico + o mesmo link em
 * `media="print"` (não bloqueia o primeiro paint; o `main.ts` liga) e `<noscript>` pra quem não roda JS.
 * A CSP já aceita `<style>` (style-src 'unsafe-inline') e nada aqui é script inline.
 */
export function inlineCriticalCss(html: string, href: string, critical: string): string {
  const tag = new RegExp(`<link rel="stylesheet"([^>]*) href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`);
  const found = html.match(tag);
  if (!found) return html;
  const attrs = found[1] ?? '';
  const safe = critical.replace(/<\/style/gi, '<\\/style');
  return html.replace(
    found[0],
    [
      `<link rel="preload" as="style"${attrs} href="${href}">`,
      `<style data-critical>${safe}</style>`,
      `<link rel="stylesheet"${attrs} href="${href}" media="print" ${DEFERRED_CSS_ATTR}>`,
      `<noscript><link rel="stylesheet"${attrs} href="${href}"></noscript>`,
    ].join('\n    '),
  );
}
