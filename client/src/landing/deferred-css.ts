/** Marca do `<link>` do CSS completo que o build deixa em `media="print"` (ver `critical-css.ts`). */
export const DEFERRED_CSS_ATTR = 'data-deferred-css';

/** Liga o CSS completo que o build deixou fora do caminho do primeiro paint. */
export function enableDeferredCss(doc: Document = document): void {
  for (const link of doc.querySelectorAll<HTMLLinkElement>(`link[${DEFERRED_CSS_ATTR}]`)) {
    link.media = 'all';
    link.removeAttribute(DEFERRED_CSS_ATTR);
  }
}
