import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n/locale';
import { mountSessionHeader } from './session-header';
import { mountSimControls } from './sim-controls';
import { DEFAULT_SIMULATION } from '@sdq/shared';
import { capacityText, mountCanvasLayout, CANVAS_LAYOUT_CLASS, CANVAS_PANEL_CLOSED_CLASS } from './canvas-layout';

function setup(ids: readonly string[] = ['findings', 'metrics', 'mentor', 'workload', 'chaos']) {
  const shell = document.createElement('div');
  document.body.append(shell);
  const header = mountSessionHeader(shell, 'Encurtador de URL');
  const opened: string[] = [];
  const mk = (id: string) => {
    const root = document.createElement('div');
    root.textContent = id;
    return root;
  };
  const tabs = ids.map((id) => ({
    id: id as 'findings',
    labelKey: `panel.${id}`,
    root: mk(id),
    open: () => opened.push(id),
    close: vi.fn(),
  }));
  const sim = document.createElement('div');
  sim.className = 'sdq-sim-controls';
  const layout = mountCanvasLayout(shell, {
    header,
    tabs,
    simControls: sim,
    menuItems: [{ element: document.createElement('button') }],
    onOpenPalette: vi.fn(),
    isPhone: () => false,
  });
  return { shell, header, layout, tabs, opened, sim };
}

describe('canvas layout v2 (DESIGN §B.4)', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.className = '';
  });

  it('right column has one labelled tab per panel: Achados, Métricas, Mentor, Carga, Desastre', () => {
    const { shell, layout } = setup();
    layout.setActive(true);
    const tabs = [...shell.querySelectorAll('[role="tab"]')].map((el) => el.textContent?.trim());
    expect(tabs).toEqual(['Achados', 'Métricas', 'Mentor', 'Carga', 'Desastre']);
    expect(document.documentElement.classList.contains(CANVAS_LAYOUT_CLASS)).toBe(true);
  });

  it('contextual tabs (Incidente, Componente) sit in their own row, so the fixed row never scrolls sideways', () => {
    const { shell, layout } = setup(['incident', 'component', 'findings', 'metrics', 'mentor', 'workload', 'chaos']);
    layout.setActive(true);
    const ctx = shell.querySelector<HTMLElement>('[data-testid="canvas-tabs-context"]')!;
    const main = shell.querySelector<HTMLElement>('[data-testid="canvas-tabs-main"]')!;
    const labels = (row: HTMLElement) => [...row.querySelectorAll('[role="tab"]:not([hidden])')].map((el) => el.textContent?.trim());
    expect(labels(main)).toEqual(['Achados', 'Métricas', 'Mentor', 'Carga', 'Desastre']);
    layout.setTabHidden('incident', true);
    layout.setTabHidden('component', true);
    expect(ctx.hidden).toBe(true);
    layout.setTabHidden('component', false);
    expect(ctx.hidden).toBe(false);
    expect(labels(ctx)).toEqual(['Componente']);
    const css = document.getElementById('sdq-canvas-layout-styles')?.textContent ?? '';
    const tabsRule = css.match(/\.sdq-cv-panel__tabs \{[^}]*\}/)?.[0] ?? '';
    expect(tabsRule).not.toMatch(/overflow-x/);
    expect(css).toMatch(/\.sdq-cv-panel__tabrow \{[^}]*flex-wrap:\s*wrap/);
  });

  it('selecting a tab shows only that panel and opens it', () => {
    const { shell, layout, opened, tabs } = setup();
    layout.setActive(true);
    (shell.querySelector('[data-testid="canvas-tab-mentor"]') as HTMLButtonElement).click();
    expect(opened.at(-1)).toBe('mentor');
    expect(tabs.find((t) => t.id === 'mentor')!.root.hasAttribute('data-cv-active')).toBe(true);
    expect(tabs.find((t) => t.id === 'findings')!.root.hasAttribute('data-cv-active')).toBe(false);
    expect(shell.querySelector('[data-testid="canvas-tab-mentor"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('the panel collapses into a labelled rail and reopens from it', () => {
    const { shell, layout } = setup();
    layout.setActive(true);
    (shell.querySelector('[data-testid="canvas-panel-close"]') as HTMLButtonElement).click();
    expect(document.documentElement.classList.contains(CANVAS_PANEL_CLOSED_CLASS)).toBe(true);
    (shell.querySelector('[data-testid="canvas-rail-chaos"]') as HTMLButtonElement).click();
    expect(document.documentElement.classList.contains(CANVAS_PANEL_CLOSED_CLASS)).toBe(false);
    expect(layout.getSelectedTab()).toBe('chaos');
  });

  it('the simulation dock sits under the canvas with a live capacity readout', () => {
    const { shell, layout, sim } = setup();
    const dock = shell.querySelector('[data-testid="sim-dock"]')!;
    expect(dock.contains(sim)).toBe(true);
    layout.setCapacity({ maxRps: 6000, currentRps: 8000, bottleneck: 'App Server' });
    const readout = shell.querySelector('[data-testid="canvas-capacity"]')!;
    expect(readout.getAttribute('aria-live')).toBe('polite');
    expect(readout.textContent).toBe('Acima da capacidade. Aguenta até 6.000 RPS; gargalo: App Server.');
  });

  it('header shows the engine cost/month in the status slot and the findings count as a badge', () => {
    const { shell, header, layout } = setup();
    layout.setCost(1240);
    expect(header.statusSlot.querySelector('[data-testid="canvas-cost"]')?.textContent).toContain('1.240');
    layout.setBadge('findings', 3);
    expect(shell.querySelector('[data-testid="canvas-tab-findings"] .sdq-cv-badge')?.textContent).toBe('3');
  });
  it('phone dock (≤900px) undoes the 110px slider basis of the narrow-dock container rule: full-width sliders, 44px touch', () => {
    setup();
    const css = document.getElementById('sdq-canvas-layout-styles')?.textContent ?? '';
    const containerRule = css.indexOf('@container cvdock (max-width: 820px)');
    const phone = css.indexOf('@media (max-width: 900px)');
    expect(containerRule).toBeGreaterThan(-1);
    // same specificity, so the phone block must come later to win the cascade
    expect(phone).toBeGreaterThan(containerRule);
    const phoneCss = css.slice(phone);
    expect(phoneCss).toMatch(
      /\.sdq-cv-dock \.sdq-sim-controls__field \{[^}]*min-width:\s*0;[^}]*flex-basis:\s*calc\(100% - 100px\)/,
    );
    expect(phoneCss).toMatch(/\.sdq-cv-dock \.sdq-sim-controls__field:last-of-type \{[^}]*flex-basis:\s*100%/);
    expect(phoneCss).toMatch(/\.sdq-cv-dock \.sdq-sim-controls input\[type="range"\] \{[^}]*min-height:\s*var\(--g-touch\)/);
    // no stray divider before "Aguenta até…" when the readout wraps to its own row
    expect(phoneCss).toMatch(/\.sdq-cv-capacity \{[^}]*border-left:\s*0/);
  });

  it('read/write value reads "80% leitura" (not "80/20") in the dock, PT and EN', () => {
    const { shell } = setup();
    const host = shell.querySelector<HTMLElement>('[data-testid="sim-dock"]')!;
    let settings = { ...DEFAULT_SIMULATION, readRatio: 80 };
    mountSimControls(host, { getSettings: () => settings, onChange: (p) => (settings = { ...settings, ...p }) });
    const rw = host.querySelector<HTMLInputElement>('[data-testid="sim-read-ratio"]')!;
    const value = () => rw.parentElement!.querySelector('label span:last-child')!.textContent;
    expect(value()).toBe('80% leitura');
    expect(rw.getAttribute('aria-valuetext')).toBe('80% leitura');
    setLocale('en');
    rw.value = '70';
    rw.dispatchEvent(new Event('input'));
    expect(value()).toBe('70% read');
    // desktop dock drops the redundant "Leitura/escrita" name; the phone column (390px) keeps it
    const css = document.getElementById('sdq-canvas-layout-styles')?.textContent ?? '';
    const phone = css.indexOf('@media (max-width: 900px)');
    const nameRule = /\.sdq-cv-dock \.sdq-sim-controls__field:last-of-type label span:first-child \{ display: (\w+); \}/;
    expect(css.slice(0, phone).match(nameRule)?.[1]).toBe('none');
    expect(css.slice(phone).match(nameRule)?.[1]).toBe('inline');
  });
});

describe('capacityText', () => {
  it('formats PT and EN with the bottleneck name', () => {
    setLocale('pt-BR');
    expect(capacityText({ maxRps: 6000, currentRps: 500, bottleneck: 'Fila' }, 'pt-BR')).toEqual({
      text: 'Aguenta até 6.000 RPS; gargalo: Fila.',
      over: false,
    });
    setLocale('en');
    expect(capacityText({ maxRps: 6000, currentRps: 500, bottleneck: 'Queue' }, 'en').text).toBe(
      'Holds up to 6,000 RPS; bottleneck: Queue.',
    );
    setLocale('pt-BR');
  });

  it('a design saturated at any load reads as over capacity, never "até 0 RPS"', () => {
    setLocale('pt-BR');
    const r = capacityText({ maxRps: 0, currentRps: 500, bottleneck: 'Fila' }, 'pt-BR');
    expect(r.over).toBe(true);
    expect(r.text).not.toContain('0 RPS');
  });
});
