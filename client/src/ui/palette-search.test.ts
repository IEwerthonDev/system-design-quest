import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getComponentsByCategory } from '@sdq/shared';
import { mountPalette, PALETTE_DROP_EVENT, type PaletteHandle } from './palette';
import { searchComponents } from './component-search';
import { setLocale } from '../i18n/locale';

const ALL = [...getComponentsByCategory(2).values()].flat();

describe('busca do Grimório (CANVAS-V2 §1.1)', () => {
  it('casa nome, tipo e uso, sem ligar pra acento ou caixa', () => {
    expect(searchComponents('cach', ALL).slice(0, 2)).toEqual(expect.arrayContaining(['cache_redis', 'cdn']));
    expect(searchComponents('contador', ALL)[0]).toBe('rate_limiter');
    expect(searchComponents('429', ALL)).toEqual(['rate_limiter']);
    expect(searchComponents('fila', ALL)).toContain('message_queue');
    expect(searchComponents('MEMÓRIA', ALL)).toContain('cache_redis');
    expect(searchComponents('queue', ALL)).toContain('message_queue');
    expect(searchComponents('rate lim', ALL)[0]).toBe('rate_limiter');
    expect(searchComponents('xyzzy', ALL)).toEqual([]);
  });

  it('nome conta mais que uso: "cache" traz o Redis Cache antes da CDN', () => {
    const order = searchComponents('cache', ALL);
    expect(order.indexOf('cache_redis')).toBeLessThan(order.indexOf('cdn'));
  });
});

describe('Grimório v2', () => {
  let container: HTMLDivElement;
  let target: HTMLDivElement;
  let placed: string[];
  let palette: PaletteHandle;

  beforeEach(() => {
    setLocale('pt-BR');
    container = document.createElement('div');
    target = document.createElement('div');
    document.body.append(container, target);
    placed = [];
    target.addEventListener(PALETTE_DROP_EVENT, (ev) => placed.push((ev as CustomEvent<{ type: string }>).detail.type));
  });

  afterEach(() => {
    palette?.destroy();
    document.body.innerHTML = '';
    document.documentElement.classList.remove('sdq-palette-is-collapsed');
  });

  const input = (): HTMLInputElement => container.querySelector('[data-testid="palette-search"]')!;
  const type = (value: string): void => {
    input().value = value;
    input().dispatchEvent(new Event('input'));
  };
  const key = (k: string): void => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  };

  it('mostra os resultados com a escola e o uso embaixo, e esconde as escolas', () => {
    palette = mountPalette(container, { tier: 2, dropTarget: target });
    type('cach');
    const results = container.querySelector<HTMLElement>('[data-testid="palette-results"]')!;
    expect(results.hidden).toBe(false);
    expect(container.querySelector<HTMLElement>('.sdq-palette__browse')!.hidden).toBe(true);
    const status = container.querySelector('[data-testid="palette-results-status"]')!.textContent;
    expect(status).toMatch(/resultados pra “cach”/);
    const cdn = results.querySelector('[data-component-type="cdn"]')!;
    expect(cdn.textContent).toContain('Borda · cache na borda');
    expect(palette.getResults()).toContain('cache_redis');
  });

  it('setas escolhem, Enter adiciona o escolhido, Esc limpa', () => {
    palette = mountPalette(container, { tier: 2, dropTarget: target });
    type('cach');
    const first = palette.getResults()[0]!;
    const second = palette.getResults()[1]!;
    key('ArrowDown');
    expect(container.querySelector(`[data-palette-origin="search"][data-component-type="${second}"]`)!.getAttribute('data-active')).toBe('true');
    key('Enter');
    expect(placed).toEqual([second]);
    key('ArrowUp');
    key('Enter');
    expect(placed).toEqual([second, first]);
    key('Escape');
    expect(input().value).toBe('');
    expect(container.querySelector<HTMLElement>('[data-testid="palette-results"]')!.hidden).toBe(true);
  });

  it('Enter adiciona ao lado do nó selecionado quando há um', () => {
    const at: Array<{ x: number; y: number }> = [];
    target.addEventListener(PALETTE_DROP_EVENT, (ev) => {
      const d = (ev as CustomEvent<{ clientX: number; clientY: number }>).detail;
      at.push({ x: d.clientX, y: d.clientY });
    });
    palette = mountPalette(container, { tier: 2, dropTarget: target, placeNear: () => ({ clientX: 700, clientY: 240 }) });
    type('monitor');
    key('Enter');
    expect(placed).toEqual(['monitoring']);
    expect(at[0]).toEqual({ x: 700, y: 240 });
  });

  it('sem resultado, explica e sugere buscar pelo uso', () => {
    palette = mountPalette(container, { tier: 2, dropTarget: target });
    type('xyzzy');
    expect(container.querySelector('[data-testid="palette-results-status"]')!.textContent).toMatch(/Nada com “xyzzy”/);
  });

  it('"Sugeridos pra esta missão" vem primeiro, com no máximo 4 runas', () => {
    palette = mountPalette(container, {
      tier: 2,
      suggested: ['rate_limiter', 'cache_redis', 'api_gateway', 'monitoring', 'sql_db'],
    });
    const section = container.querySelector<HTMLElement>('[data-testid="palette-suggested"]')!;
    expect(section.textContent).toContain('Sugeridos pra esta missão');
    const types = [...section.querySelectorAll('[data-component-type]')].map((el) => el.getAttribute('data-component-type'));
    expect(types).toEqual(['rate_limiter', 'cache_redis', 'api_gateway', 'monitoring']);
    expect(container.querySelector('.sdq-palette__browse')!.firstElementChild).toBe(section);
  });

  it('escolas recolhíveis com contagem; só as escolas em uso abrem', () => {
    palette = mountPalette(container, { tier: 2, openSchools: (c) => c === 'traffic' });
    const traffic = container.querySelector<HTMLButtonElement>('[data-testid="palette-school-traffic"]')!;
    const data = container.querySelector<HTMLButtonElement>('[data-testid="palette-school-data"]')!;
    expect(traffic.getAttribute('aria-expanded')).toBe('true');
    expect(data.getAttribute('aria-expanded')).toBe('false');
    expect(traffic.textContent).toMatch(/Tráfego.*· 5/);
    data.click();
    expect(data.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(data.getAttribute('aria-controls')!)!.hidden).toBe(false);
  });

  it('setas no Grimório pulam as escolas recolhidas', () => {
    palette = mountPalette(container, { tier: 2, openSchools: (c) => c === 'client' || c === 'compute' });
    const visible = [...container.querySelectorAll<HTMLElement>('.sdq-palette__item')].filter((el) => !el.closest('[hidden]'));
    const lastClient = visible.find((el) => el.dataset.componentType === 'client_mobile')!;
    lastClient.focus();
    lastClient.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect((document.activeElement as HTMLElement).dataset.componentType).toBe('app_server');
  });

  it('runas grandes em grade de 2 colunas', () => {
    palette = mountPalette(container, { tier: 2 });
    const css = document.getElementById('sdq-palette-styles')!.textContent!;
    expect(css).toMatch(/\.sdq-palette__list \{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\.sdq-palette__glyph \{[^}]*width:\s*44px/);
  });

  it('focusSearch abre o Grimório recolhido e põe o foco na busca', () => {
    palette = mountPalette(container, { tier: 2 });
    palette.close();
    expect(palette.isOpen()).toBe(false);
    palette.focusSearch();
    expect(palette.isOpen()).toBe(true);
    expect(document.activeElement).toBe(input());
  });

  it('cabeçalho mostra a contagem de componentes, em PT e EN', () => {
    palette = mountPalette(container, { tier: 2 });
    expect(container.querySelector('[data-testid="palette-count"]')!.textContent).toBe(`${ALL.length} componentes`);
    setLocale('en');
    expect(container.querySelector('[data-testid="palette-count"]')!.textContent).toBe(`${ALL.length} components`);
  });
});
