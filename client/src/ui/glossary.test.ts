import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { getComponentsForTier, TIER_1_TYPES, URL_SHORTENER_ID, V2_MISSION_IDS } from '@sdq/shared';
import { missionGlossary } from '../glossary/glossary-terms';
import {
  bindComponentTooltip,
  bindGlossaryShortcut,
  countSentences,
  getComponentTooltip,
  getMetricExplanation,
  getProblemGlossaryTerms,
  openGlossaryPanel,
  resetComponentTooltip,
} from './glossary';
import { mountPalette } from './palette';

describe('glossary helpers', () => {
  it('returns tooltip content with name, description and whenToUse', () => {
    const tooltip = getComponentTooltip('load_balancer');

    expect(tooltip).toEqual({
      name: 'Load Balancer',
      description: expect.stringContaining('Distribui requisições'),
      whenToUse: expect.stringContaining('tráfego'),
    });
  });

  it('every rune has description and whenToUse in PT and EN, filled and different (AD-024)', () => {
    for (const { type } of getComponentsForTier(2)) {
      const pt = getComponentTooltip(type, 'pt-BR');
      const en = getComponentTooltip(type, 'en');
      for (const text of [pt.description, pt.whenToUse, en.description, en.whenToUse]) expect(text.trim(), type).not.toBe('');
      expect(en.description, type).not.toBe(pt.description);
      expect(en.whenToUse, type).not.toBe(pt.whenToUse);
    }
  });

  it('the palette tooltip follows the current language and shows no PT text in EN', async () => {
    const { setLocale } = await import('../i18n/locale');
    const item = document.createElement('button');
    document.body.append(item);
    const unbind = bindComponentTooltip(item, 'load_balancer');
    const pt = getComponentTooltip('load_balancer', 'pt-BR');
    try {
      setLocale('en');
      item.dispatchEvent(new Event('mouseenter'));
      const tip = document.querySelector('[data-testid="component-tooltip-description"]')!.parentElement!;
      expect(tip.textContent).toContain(getComponentTooltip('load_balancer', 'en').description);
      expect(tip.textContent).not.toContain(pt.description);
      expect(tip.textContent).not.toContain(pt.whenToUse);
      setLocale('pt-BR');
      item.dispatchEvent(new Event('mouseenter'));
      expect(document.querySelector('[data-testid="component-tooltip-description"]')!.textContent).toBe(pt.description);
    } finally {
      setLocale('pt-BR');
      unbind();
      item.remove();
    }
  });

  it('keeps component descriptions to at most two sentences for tier-1 catalog', () => {
    for (const type of TIER_1_TYPES) {
      const { description } = getComponentTooltip(type);
      expect(countSentences(description)).toBeLessThanOrEqual(2);
    }
  });

  it('exposes metric explanations for briefing labels', () => {
    expect(getMetricExplanation('DAU')).toMatch(/usuários únicos/i);
    expect(getMetricExplanation('Read RPS (pico)')).toMatch(/RPS/i);
    expect(getMetricExplanation('unknown')).toBeNull();
  });

  it('returns glossary terms for the current problem, in the asked language', () => {
    const terms = getProblemGlossaryTerms(URL_SHORTENER_ID, 'pt-BR');
    expect(terms.length).toBeGreaterThanOrEqual(4);
    expect(terms.map((t) => t.term)).toEqual(expect.arrayContaining(['Read-heavy', 'Cache-aside', 'Key-value']));
    expect(getProblemGlossaryTerms(URL_SHORTENER_ID, 'en').map((t) => t.term)).toContain('301 vs 302');
  });

  it('every one of the five missions has its own terms, filled in both languages', () => {
    for (const id of V2_MISSION_IDS) {
      const entries = missionGlossary(id);
      expect(entries.length, id).toBeGreaterThanOrEqual(5);
      expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
      for (const e of entries) {
        for (const locale of ['pt-BR', 'en'] as const) {
          expect(e.term[locale].trim(), `${id}/${e.id}`).not.toBe('');
          expect(e.explanation[locale].length, `${id}/${e.id}`).toBeLessThanOrEqual(160);
        }
      }
    }
  });
});

describe('palette component tooltips', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    resetComponentTooltip();
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    resetComponentTooltip();
    container.remove();
  });

  it('shows tooltip on hover with name, description and when to use', () => {
    mountPalette(container, { tier: 1 });

    const item = container.querySelector('[data-component-type="load_balancer"]') as HTMLElement;
    item.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    const tooltip = document.querySelector('[data-testid="component-tooltip"]');
    expect(tooltip?.hasAttribute('hidden')).toBe(false);
    expect(document.querySelector('[data-testid="component-tooltip-name"]')?.textContent).toBe(
      'Load Balancer',
    );
    expect(
      document.querySelector('[data-testid="component-tooltip-description"]')?.textContent,
    ).toContain('Distribui requisições');
    expect(document.querySelector('[data-testid="component-tooltip-when"]')?.textContent).toContain(
      'Quando usar',
    );
    expect(item.classList.contains('sdq-palette__item--tooltip-active')).toBe(true);
  });

  it('the tooltip says what the rune rarity means: cost and work to run it', () => {
    mountPalette(container, { tier: 1 });
    const db = container.querySelector('[data-component-type="sql_db"]') as HTMLElement;
    db.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    const rarity = document.querySelector<HTMLElement>('[data-testid="component-tooltip-rarity"]')!;
    expect(rarity.dataset.rarity).toBe('unique');
    expect(rarity.textContent).toContain('a mais cara de operar');
    const lb = container.querySelector('[data-component-type="load_balancer"]') as HTMLElement;
    lb.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    expect(document.querySelector<HTMLElement>('[data-testid="component-tooltip-rarity"]')!.dataset.rarity).toBe('magic');
    const heading = container.querySelector<HTMLElement>('[data-rarity-word="unique"]')!;
    expect(heading.title).toContain('quanto dá trabalho operar');
  });

  it('hides tooltip on mouse leave', () => {
    mountPalette(container, { tier: 1 });

    const item = container.querySelector('[data-component-type="cache_redis"]') as HTMLElement;
    item.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    item.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));

    const tooltip = document.querySelector('[data-testid="component-tooltip"]') as HTMLElement;
    expect(tooltip.hidden).toBe(true);
    expect(item.classList.contains('sdq-palette__item--tooltip-active')).toBe(false);
  });

  it('bindComponentTooltip cleans up listeners', () => {
    const item = document.createElement('div');
    item.tabIndex = 0;
    container.append(item);

    const cleanup = bindComponentTooltip(item, 'app_server');
    item.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    expect(document.querySelector('[data-testid="component-tooltip"]')?.hasAttribute('hidden')).toBe(
      false,
    );

    cleanup();
    item.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    expect(document.querySelector('[data-testid="component-tooltip"]')?.hasAttribute('hidden')).toBe(
      true,
    );
  });
});

describe('glossary panel', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    container.remove();
    document.getElementById('sdq-glossary-panel-styles')?.remove();
  });

  it('a term that names a rune links to its sheet; the others do not', () => {
    const panel = openGlossaryPanel('chat-system', container);
    panel.open();
    const link = container.querySelector<HTMLAnchorElement>('[data-testid="glossary-rune-pub-sub"] a');
    expect(link?.dataset.rune).toBe('pub_sub');
    expect(link?.getAttribute('href')).toBe('/runas/pub_sub');
    expect(container.querySelector('[data-testid="glossary-term-presence"] .rn-read')).toBeNull();
    panel.destroy();
  });

  it('opens panel with problem-specific terms', () => {
    const panel = openGlossaryPanel(URL_SHORTENER_ID, container);
    panel.open();

    expect(panel.isOpen()).toBe(true);
    expect(container.querySelector('[data-testid="glossary-panel"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="glossary-term-read-heavy"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="glossary-term-cache-aside"]')?.textContent).toMatch(
      /cache/i,
    );

    panel.destroy();
  });

  it('toggles with G shortcut and ignores inputs', () => {
    const panel = openGlossaryPanel(URL_SHORTENER_ID, container);
    const cleanup = bindGlossaryShortcut(panel);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g' }));
    expect(panel.isOpen()).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g' }));
    expect(panel.isOpen()).toBe(false);

    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true }),
    );
    expect(panel.isOpen()).toBe(false);

    cleanup();
    panel.destroy();
    input.remove();
  });

  it('Ctrl+G, Cmd+G e Alt+G ficam com o navegador; com diálogo modal aberto G não abre o glossário', () => {
    const panel = openGlossaryPanel(URL_SHORTENER_ID, container);
    panel.close();
    const cleanup = bindGlossaryShortcut(panel);
    for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      const ev = new KeyboardEvent('keydown', { key: 'g', [mod]: true, bubbles: true, cancelable: true });
      window.dispatchEvent(ev);
      expect(panel.isOpen()).toBe(false);
      expect(ev.defaultPrevented).toBe(false);
    }
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    document.body.append(modal);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true }));
    expect(panel.isOpen()).toBe(false);
    modal.remove();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true }));
    expect(panel.isOpen()).toBe(true);
    cleanup();
    panel.destroy();
  });
});
