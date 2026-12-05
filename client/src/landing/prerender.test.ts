import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LANDING_FILES, prerenderIndexHtml } from './prerender';

const raw = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
const vercel = JSON.parse(readFileSync(resolve(__dirname, '../../../vercel.json'), 'utf8')) as {
  rewrites: Array<{ source: string; destination: string; has?: Array<{ type: string; key: string; value?: string }> }>;
};

const pt = prerenderIndexHtml(raw, { locale: 'pt-BR', ultimatumEnabled: false });
const en = prerenderIndexHtml(pt, { locale: 'en', ultimatumEnabled: false });
const doc = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
const meta = (d: Document, sel: string): string | null | undefined => d.head.querySelector(sel)?.getAttribute('content');

describe('prerendered landing in PT and EN (LANDING-V2 §9)', () => {
  it('PT: Portuguese body, lang, title and OG', () => {
    const d = doc(pt);
    expect(d.documentElement.lang).toBe('pt-BR');
    expect(d.querySelector('h1')?.textContent).toBe('Monte o sistema. Aguente a horda.');
    expect(d.getElementById('landing')?.dataset.locale).toBe('pt-BR');
    expect(meta(d, 'meta[property="og:locale"]')).toBe('pt_BR');
    expect(meta(d, 'meta[property="og:url"]')).toBe('https://systems-grimoire.vercel.app/');
    expect(d.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://systems-grimoire.vercel.app/');
  });

  it('EN: English body, lang, title, description, canonical and OG/Twitter', () => {
    const d = doc(en);
    expect(d.documentElement.lang).toBe('en');
    expect(d.querySelector('h1')?.textContent).toBe('Build the system. Survive the horde.');
    expect(d.querySelector('[data-testid="landing-play-guest"]')?.textContent).toBe('Play now, no sign-up');
    expect(d.getElementById('landing')?.dataset.locale).toBe('en');
    expect(d.title).toBe('Systems Grimoire · build the system, survive the horde');
    expect(meta(d, 'meta[name="description"]')).toMatch(/^A system design game in your browser/);
    expect(meta(d, 'meta[property="og:title"]')).toBe('Systems Grimoire · build the system, survive the horde');
    expect(meta(d, 'meta[property="og:description"]')).toMatch(/^Build the system\. Survive the horde\./);
    expect(meta(d, 'meta[property="og:image:alt"]')).toBe('Systems Grimoire: build the system, survive the horde');
    expect(meta(d, 'meta[property="og:locale"]')).toBe('en_US');
    expect(meta(d, 'meta[property="og:locale:alternate"]')).toBe('pt_BR');
    expect(meta(d, 'meta[property="og:url"]')).toBe('https://systems-grimoire.vercel.app/?lang=en');
    expect(meta(d, 'meta[property="og:image"]')).toBe('https://systems-grimoire.vercel.app/og-image-en.png');
    expect(meta(d, 'meta[name="twitter:title"]')).toBe('Systems Grimoire · build the system, survive the horde');
    expect(d.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://systems-grimoire.vercel.app/?lang=en');
    const ld = JSON.parse(d.head.querySelector('script[type="application/ld+json"]')!.textContent!) as { description: string };
    expect(ld.description).toMatch(/^A system design game/);
    expect(en).not.toMatch(/Monte o sistema|Jogar agora/);
  });

  it('hreflang alternates stay on both pages and point at the URLs each page declares as canonical', () => {
    for (const html of [pt, en]) {
      const d = doc(html);
      expect(d.head.querySelector('link[hreflang="en"]')?.getAttribute('href')).toBe('https://systems-grimoire.vercel.app/?lang=en');
      expect(d.head.querySelector('link[hreflang="pt-BR"]')?.getAttribute('href')).toBe('https://systems-grimoire.vercel.app/');
    }
  });

  it('rendering EN straight from the source or from the PT build gives the same page', () => {
    expect(prerenderIndexHtml(raw, { locale: 'en', ultimatumEnabled: false })).toBe(en);
    expect(prerenderIndexHtml(en, { locale: 'pt-BR', ultimatumEnabled: false })).toBe(pt);
  });

  it('vercel.json sends /?lang=en to the EN file before the catch-all, which serves the PT file', () => {
    const enIdx = vercel.rewrites.findIndex((r) => r.has?.some((h) => h.type === 'query' && h.key === 'lang' && h.value === 'en'));
    const all = vercel.rewrites.findIndex((r) => r.source === '/((?!assets/|api/).*)');
    expect(vercel.rewrites[enIdx]).toMatchObject({ source: '/', destination: `/${LANDING_FILES.en}` });
    expect(vercel.rewrites[all]?.destination).toBe(`/${LANDING_FILES['pt-BR']}`);
    expect(enIdx).toBeGreaterThanOrEqual(0);
    expect(enIdx).toBeLessThan(all);
  });
});
