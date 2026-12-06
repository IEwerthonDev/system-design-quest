import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeRuneDrawer, runeDrawerState, showRuneDrawer } from './drawer';
import { readLinks, runeLink } from './read-links';
import { bindRuneSearch } from './search';
import { renderIndex } from './render';
import { SHEETS_PT } from './sheets/pt';

const drawer = () => document.querySelector<HTMLElement>('[data-testid="rune-drawer"]')!;

describe('ficha por cima do canvas (AD-100)', () => {
  beforeEach(() => {
    localStorage.setItem('sdq-locale', 'pt-BR');
    document.body.innerHTML = '<div id="canvas"><button id="opener">abrir</button></div>';
  });
  afterEach(() => closeRuneDrawer());

  it('abre a ficha sem mexer no resto da página, troca de runa pelos links e fecha com Esc devolvendo o foco', async () => {
    const opener = document.getElementById('opener')!;
    opener.focus();
    await showRuneDrawer('waf', opener);
    expect(drawer().hidden).toBe(false);
    expect(drawer().querySelector('h2')?.textContent).toBe('WAF');
    expect(drawer().querySelector<HTMLAnchorElement>('[data-testid="rune-drawer-page"]')?.getAttribute('href')).toBe('/runas/waf');
    expect(document.getElementById('canvas')?.contains(opener)).toBe(true);

    drawer().querySelector<HTMLAnchorElement>('a[data-rune="rate_limiter"]')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(runeDrawerState()).toEqual({ open: true, rune: 'rate_limiter' });

    drawer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(runeDrawerState().open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('sem runa abre o índice com busca', async () => {
    await showRuneDrawer(null, null);
    expect(drawer().querySelectorAll('.rn-card').length).toBeGreaterThan(20);
    expect(drawer().querySelector('#rn-q')).not.toBeNull();
  });

  it('a busca do índice filtra por uso e esconde escola vazia', () => {
    const host = document.createElement('div');
    host.innerHTML = renderIndex(SHEETS_PT, 'pt-BR');
    document.body.append(host);
    bindRuneSearch(host);
    const input = host.querySelector<HTMLInputElement>('#rn-q')!;
    input.value = 'ataque';
    input.dispatchEvent(new Event('input'));
    const shown = [...host.querySelectorAll<HTMLElement>('.rn-card:not([hidden])')].map((c) => c.dataset.rune);
    expect(shown).toContain('waf');
    expect(shown).not.toContain('sql_db');
    expect(host.querySelector<HTMLElement>('.rn-school[data-category="data"]')!.hidden).toBe(true);
    input.value = 'xyzzy';
    input.dispatchEvent(new Event('input'));
    expect(host.querySelector<HTMLElement>('[data-empty]')!.hidden).toBe(false);
  });

  it('"Leia sobre X" é link de verdade e o clique não escapa pro cartão em volta', () => {
    const card = document.createElement('div');
    let picked = 0;
    card.addEventListener('click', () => picked++);
    const links = readLinks(['waf', 'rate_limiter'])!;
    card.append(links);
    document.body.append(card);
    const a = links.querySelector<HTMLAnchorElement>('a[data-rune="waf"]')!;
    expect(a.getAttribute('href')).toBe('/runas/waf');
    a.click();
    expect(picked).toBe(0);
    expect(readLinks([])).toBeNull();
    expect(runeLink('pub_sub').textContent).toBe('Pub/Sub');
  });
});
