import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountLanding, type Landing } from '../landing/landing-page';
import { PREFERENCES_STORAGE_KEY } from '../storage/keys';
import { effectivePalette, setPalette } from '../theme/palette-preference';
import { PALETTE_IDS } from '../theme/palettes';
import { bindPaletteButton, createPaletteButton } from './palette-button';

/**
 * AD-148: botão da paleta no topo. Critérios: abre com as 18 paletas e a atual marcada; escolher aplica na hora
 * (`data-palette`) e grava no mesmo lugar das Configurações; Esc fecha sem gravar; o foco volta ao botão.
 */
const popover = (): HTMLElement | null => document.querySelector('[data-testid="palette-popover"]');
const waitOpen = async (): Promise<HTMLElement> => {
  await vi.waitFor(() => expect(popover()).not.toBeNull());
  return popover()!;
};
const stored = (): Record<string, unknown> => JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}');
const key = (el: Element, k: string): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

describe('seletor de paleta do topo (AD-148)', () => {
  let btn: HTMLButtonElement;
  let unbind: () => void;

  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.palette;
    btn = createPaletteButton('Trocar a paleta de cores');
    document.body.append(btn);
    unbind = bindPaletteButton(btn, { locale: () => 'pt-BR' });
  });
  afterEach(() => {
    if (popover()) key(popover()!, 'Escape');
    unbind();
    btn.remove();
    localStorage.clear();
    delete document.documentElement.dataset.palette;
  });

  it('abre uma lista com as 18 paletas, a atual marcada e com foco, e o botão diz que está aberto', async () => {
    setPalette('grove');
    btn.click();
    const pop = await waitOpen();
    const options = pop.querySelectorAll('[role="option"]');
    expect(options).toHaveLength(PALETTE_IDS.length);
    expect(pop.querySelector('[role="listbox"]')).not.toBeNull();
    const selected = pop.querySelectorAll('[aria-selected="true"]');
    expect(selected).toHaveLength(1);
    expect((selected[0] as HTMLElement).dataset.paletteChoice).toBe('grove');
    expect(document.activeElement).toBe(selected[0]);
    expect(pop.textContent).toContain('Bosque');
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(btn.getAttribute('aria-controls')).toBe(pop.querySelector('[role="listbox"]')!.id);
  });

  it('clicar numa paleta aplica na hora, grava nas preferências das Configurações, fecha e devolve o foco', async () => {
    btn.click();
    const pop = await waitOpen();
    pop.querySelector<HTMLElement>('[data-palette-choice="parchment"]')!.click();
    expect(document.documentElement.dataset.palette).toBe('parchment');
    expect(stored()).toMatchObject({ palette: 'parchment', paletteMode: 'fixed' });
    expect(effectivePalette()).toBe('parchment');
    expect(popover()).toBeNull();
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(btn);
  });

  it('pelo teclado: seta abre, setas andam com prévia, Enter escolhe', async () => {
    key(btn, 'ArrowDown');
    const pop = await waitOpen();
    expect((document.activeElement as HTMLElement).dataset.paletteChoice).toBe('amethyst');
    key(document.activeElement!, 'ArrowDown');
    expect((document.activeElement as HTMLElement).dataset.paletteChoice).toBe('ember');
    expect(document.documentElement.dataset.palette).toBe('ember');
    expect(stored().palette).toBeUndefined();
    key(document.activeElement!, 'End');
    expect((document.activeElement as HTMLElement).dataset.paletteChoice).toBe('ink');
    key(document.activeElement!, 'Enter');
    expect(pop.isConnected).toBe(false);
    expect(stored().palette).toBe('ink');
    expect(document.documentElement.dataset.palette).toBe('ink');
    expect(document.activeElement).toBe(btn);
  });

  it('Esc fecha sem gravar, desfaz a prévia e devolve o foco ao botão', async () => {
    setPalette('frost');
    btn.click();
    await waitOpen();
    key(document.activeElement!, 'ArrowDown');
    expect(document.documentElement.dataset.palette).not.toBe('frost');
    key(document.activeElement!, 'Escape');
    expect(popover()).toBeNull();
    expect(document.documentElement.dataset.palette).toBe('frost');
    expect(stored().palette).toBe('frost');
    expect(document.activeElement).toBe(btn);
  });

  it('Tab e clique fora também fecham; o segundo clique no botão fecha', async () => {
    btn.click();
    await waitOpen();
    key(document.activeElement!, 'Tab');
    expect(popover()).toBeNull();
    btn.click();
    await waitOpen();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(popover()).toBeNull();
    btn.click();
    await waitOpen();
    btn.click();
    await vi.waitFor(() => expect(popover()).toBeNull());
  });

  it('em inglês, título e nomes em inglês', async () => {
    unbind();
    unbind = bindPaletteButton(btn, { locale: () => 'en' });
    btn.click();
    const pop = await waitOpen();
    expect(pop.textContent).toContain('Color palette');
    expect(pop.textContent).toContain('Amethyst');
    expect(pop.textContent).not.toContain('Ametista');
  });
});

describe('landing: botão da paleta ao lado do idioma (AD-148)', () => {
  let host: HTMLElement;
  let landing: Landing | null = null;
  beforeEach(() => {
    localStorage.clear();
    host = document.createElement('div');
    host.id = 'landing';
    document.body.append(host);
  });
  afterEach(() => {
    if (popover()) key(popover()!, 'Escape');
    landing?.destroy();
    host.remove();
    localStorage.clear();
    delete document.documentElement.dataset.palette;
  });

  it('fica logo depois da troca de idioma, com rótulo PT/EN, e troca a paleta da página', async () => {
    landing = await mountLanding(host, { locale: 'pt-BR', onPlay: vi.fn(), still: true });
    const btn = host.querySelector<HTMLButtonElement>('[data-testid="landing-palette-open"]')!;
    expect(btn.previousElementSibling?.classList.contains('lp-locale')).toBe(true);
    expect(btn.getAttribute('aria-label')).toBe('Trocar a paleta de cores');
    host.querySelector<HTMLButtonElement>('[data-testid="landing-locale-en"]')!.click();
    expect(btn.getAttribute('aria-label')).toBe('Change the color palette');
    expect(btn.title).toBe('Change the color palette');
    btn.click();
    const pop = await waitOpen();
    expect(pop.textContent).toContain('Amethyst');
    pop.querySelector<HTMLElement>('[data-palette-choice="sepia"]')!.click();
    expect(document.documentElement.dataset.palette).toBe('sepia');
    expect(stored().palette).toBe('sepia');
  });
});
