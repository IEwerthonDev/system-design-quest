import { describe, expect, it } from 'vitest';
import { extractCriticalCss, inlineCriticalCss } from './critical-css';
import { enableDeferredCss } from './deferred-css';

const fold = (): HTMLElement => {
  const root = document.createElement('div');
  root.innerHTML = `<header class="lp-top"><a class="lp-brand" href="/">x</a></header>
<section class="lp-hero"><h1><span class="lp-h1-line">Monte</span></h1><a class="lp-btn" data-play href="/play">Jogar</a></section>`;
  return root;
};

const CSS = `:root{--g-void:#050408}
.lp-top{display:flex}
.lp-hero h1{font-size:96px;animation:lp-rise .4s}
.lp-btn:hover{color:red}
.lp-hero[data-motion='on'] .lp-h1-line{opacity:1}
.lp-court{display:grid}
.lp-judge::before{content:''}
@media (max-width:600px){.lp-hero h1{font-size:62px}.lp-court{display:block}}
@media (max-width:380px){.lp-court{gap:4px}}
@keyframes lp-rise{from{opacity:0}to{opacity:1}}
@keyframes lp-seal{from{opacity:0}to{opacity:1}}
@font-face{font-family:X;src:url(/x.woff2)}`;

describe('critical CSS of the landing (LANDING-V2 §8)', () => {
  const out = extractCriticalCss(CSS, fold());

  it('keeps tokens and every rule that styles the top bar and the hero, states included', () => {
    expect(out).toContain(':root{--g-void:#050408}');
    expect(out).toContain('.lp-top{display:flex}');
    expect(out).toContain('.lp-hero h1{font-size:96px');
    expect(out).toContain('.lp-btn:hover{color:red}');
    expect(out).toContain(".lp-hero[data-motion='on'] .lp-h1-line{opacity:1}");
  });

  it('leaves out what is below the fold, and media queries left empty', () => {
    expect(out).not.toContain('.lp-court');
    expect(out).not.toContain('.lp-judge');
    expect(out).toContain('@media (max-width:600px){.lp-hero h1{font-size:62px}}');
    expect(out).not.toContain('max-width:380px');
  });

  it('keeps only the keyframes the kept rules use, and font faces', () => {
    expect(out).toContain('@keyframes lp-rise');
    expect(out).not.toContain('lp-seal');
    expect(out).toContain('@font-face');
  });

  it('swaps the blocking stylesheet for preload + inline style + a non-blocking copy, with a no-JS fallback', () => {
    const html = `<head><link rel="stylesheet" crossorigin href="/assets/main-a.css"></head><body></body>`;
    const res = inlineCriticalCss(html, '/assets/main-a.css', '.a{color:red}');
    expect(res).toContain('<link rel="preload" as="style" crossorigin href="/assets/main-a.css">');
    expect(res).toContain('<style data-critical>.a{color:red}</style>');
    expect(res).toContain('<link rel="stylesheet" crossorigin href="/assets/main-a.css" media="print" data-deferred-css>');
    expect(res).toContain('<noscript><link rel="stylesheet" crossorigin href="/assets/main-a.css"></noscript>');
    expect(res.match(/<link rel="stylesheet"/g)).toHaveLength(2);
  });

  it('the app turns the deferred stylesheet on as soon as it runs', () => {
    document.head.innerHTML = '<link rel="stylesheet" href="/a.css" media="print" data-deferred-css>';
    enableDeferredCss(document);
    const link = document.head.querySelector('link')!;
    expect(link.media).toBe('all');
    expect(link.hasAttribute('data-deferred-css')).toBe(false);
    document.head.innerHTML = '';
  });

  it('never lets the inlined CSS close its own style tag', () => {
    const res = inlineCriticalCss('<link rel="stylesheet" href="/a.css"></body>', '/a.css', 'a{content:"</style>"}');
    expect(res).not.toContain('"</style>"');
  });
});
