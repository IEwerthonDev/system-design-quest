import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUTHOR_URL, ISSUES_URL, PAGE_FILES, PAGE_PATHS, type PageLocale } from './copy';
import { applyPageTemplate, renderPageBody, renderPageHead } from './render';

const vercel = JSON.parse(readFileSync(resolve(__dirname, '../../../vercel.json'), 'utf8')) as {
  rewrites: Array<{ source: string; destination: string }>;
};
const template = readFileSync(resolve(__dirname, '../../termos.html'), 'utf8');
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const LOCALES: PageLocale[] = ['pt-BR', 'en'];

describe('Termos e Privacidade', () => {
  for (const locale of LOCALES) {
    it(`privacidade (${locale}) diz o que guarda, com quem, por quanto tempo e como pedir (LGPD)`, () => {
      const text = doc(renderPageBody('privacy', locale)).body.textContent ?? '';
      expect(text).toMatch(/Google/);
      expect(text).toMatch(/LGPD|13[.,]709/);
      expect(text).toMatch(/sdq_session/);
      expect(text).toMatch(/90/);
      expect(text).toMatch(/Vercel/);
      expect(text).toMatch(/Upstash/);
      expect(text).toMatch(/15/);
      const links = [...doc(renderPageBody('privacy', locale)).querySelectorAll('a')].map((a) => a.getAttribute('href'));
      expect(links).toEqual(expect.arrayContaining([ISSUES_URL, AUTHOR_URL]));
    });

    it(`termos (${locale}) falam de uso justo, IA que pode errar, sem garantia e licença MIT`, () => {
      const text = doc(renderPageBody('terms', locale)).body.textContent ?? '';
      expect(text).toMatch(/MIT/);
      expect(text).toMatch(locale === 'en' ? /without warranty/ : /sem garantia/);
      expect(text).toMatch(locale === 'en' ? /can be wrong/ : /podem errar/);
    });

    it(`páginas em ${locale} ligam entre si e para a outra língua`, () => {
      const d = doc(renderPageBody('terms', locale));
      const hrefs = [...d.querySelectorAll('a')].map((a) => a.getAttribute('href'));
      expect(hrefs).toEqual(expect.arrayContaining([PAGE_PATHS.privacy[locale], PAGE_PATHS.status[locale], PAGE_PATHS.terms[locale === 'en' ? 'pt-BR' : 'en']]));
      expect(d.querySelectorAll('h1')).toHaveLength(1);
    });
  }

  it('o template vira página completa em EN, com lang, título e canonical próprios', () => {
    const pt = applyPageTemplate(template, 'terms', 'pt-BR');
    const en = applyPageTemplate(pt, 'terms', 'en');
    const d = doc(en);
    expect(d.documentElement.lang).toBe('en');
    expect(d.title).toBe('Terms of use · Systems Grimoire');
    expect(d.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://systems-grimoire.vercel.app/en/terms');
    expect(en.match(/<h1>/g)).toHaveLength(1);
  });

  it('cada página tem rewrite no vercel.json apontando para o arquivo gerado', () => {
    for (const [id, files] of Object.entries(PAGE_FILES) as Array<[keyof typeof PAGE_FILES, Record<PageLocale, string>]>) {
      for (const locale of LOCALES) {
        const rule = vercel.rewrites.find((r) => r.source === PAGE_PATHS[id][locale]);
        expect(rule?.destination).toBe(`/${files[locale]}`);
      }
    }
  });
});

describe('404 e status', () => {
  it('404 traz as duas línguas, mostra PT sem JS e não é indexada', () => {
    const d = doc(renderPageBody('notFound', 'pt-BR'));
    expect(d.querySelector('[data-lang="pt-BR"]')?.hasAttribute('hidden')).toBe(false);
    expect(d.querySelector('[data-lang="en"]')?.hasAttribute('hidden')).toBe(true);
    expect(d.querySelector('a.pg-btn')?.getAttribute('href')).toBe('/');
    expect(renderPageHead('notFound', 'pt-BR')).toContain('noindex');
  });

  it('status lista API, banco, login, juiz e ranking e tem um botão para checar de novo', () => {
    const d = doc(renderPageBody('status', 'en'));
    expect([...d.querySelectorAll('[data-row]')].map((el) => el.getAttribute('data-row'))).toEqual(['api', 'kv', 'auth', 'judge', 'leaderboard']);
    expect(d.querySelector('[data-recheck]')?.textContent).toBe('Check again');
    expect(d.querySelector('[role="status"]')).not.toBeNull();
  });
});
