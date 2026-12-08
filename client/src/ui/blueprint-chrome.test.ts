import { t } from '../i18n/t';
import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n/locale';
import { DEFAULT_SIMULATION, getChaosEvent } from '@sdq/shared';
import { mountSimControls } from './sim-controls';
import { mountProblemDrawer } from './problem-drawer';
import { mountSessionHeader } from './session-header';
import { URL_SHORTENER } from '@sdq/shared';

describe('sim controls', () => {
  it('updates simulation settings and shows read-heavy hint', () => {
    const host = document.createElement('div');
    document.body.append(host);
    let settings = { ...DEFAULT_SIMULATION, readRatio: 90 };
    const controls = mountSimControls(host, {
      getSettings: () => settings,
      onChange: (partial) => {
        settings = { ...settings, ...partial };
      },
    });

    expect(host.querySelector('[data-testid="sim-controls"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="sim-speed-5"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="sim-traffic"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="sim-read-ratio"]')).toBeTruthy();

    const traffic = host.querySelector('[data-testid="sim-traffic"]') as HTMLInputElement;
    expect(traffic.max).toBe('1000');

    traffic.value = '1000';
    traffic.dispatchEvent(new Event('input', { bubbles: true }));
    expect(settings.rps).toBe(1_000_000);

    (host.querySelector('[data-testid="sim-speed-5"]') as HTMLButtonElement).click();
    expect(settings.speed).toBe(5);
    expect(host.querySelector('[data-testid="sim-speed-5"]')?.getAttribute('aria-pressed')).toBe('true');

    const rw = host.querySelector('[data-testid="sim-read-ratio"]') as HTMLInputElement;
    rw.value = '90';
    rw.dispatchEvent(new Event('input', { bubbles: true }));
    expect(settings.readRatio).toBe(90);

    const start = host.querySelector('[data-testid="sim-start"]') as HTMLButtonElement;
    start.click();
    expect(settings.running).toBe(true);
    expect(start.textContent).toBe(t('sim.stop'));
    expect(start.dataset.running).toBe('true');
    const simStyles = document.getElementById('sdq-sim-controls-styles')?.textContent ?? '';
    expect(simStyles).toMatch(
      /\.sdq-sim-controls__start\[data-running="true"\][\s\S]*?color:\s*var\(--g-ink\)/,
    );

    const hint = host.querySelector('[data-testid="sim-rw-hint"]');
    expect(hint?.textContent).toMatch(/Leitura pesada|Read-heavy/i);
    controls.destroy();
  });
});

describe('i18n of design chrome', () => {
  afterEach(() => {
    setLocale('pt-BR');
  });

  it('labels sim controls in Portuguese and switches live to English', () => {
    setLocale('pt-BR');
    const host = document.createElement('div');
    document.body.append(host);
    const controls = mountSimControls(host, {
      getSettings: () => ({ ...DEFAULT_SIMULATION }),
      onChange: () => undefined,
    });
    expect(host.querySelector('[data-testid="sim-start"]')?.textContent).toBe('Soltar a horda');
    expect(host.textContent).toContain('Tráfego');
    expect(host.textContent).toContain('Leitura/escrita');
    expect(host.querySelector('[data-testid="sim-traffic"]')?.getAttribute('aria-label')).toBe('Tráfego');

    setLocale('en');
    expect(host.querySelector('[data-testid="sim-start"]')?.textContent).toBe('Release the horde');
    expect(host.querySelector('[data-testid="sim-read-ratio"]')?.getAttribute('aria-label')).toBe(
      'Read/write',
    );
    controls.destroy();
  });

  it('localizes the problem drawer headings and copy', () => {
    setLocale('pt-BR');
    const host = document.createElement('div');
    document.body.append(host);
    const drawer = mountProblemDrawer(host, URL_SHORTENER);
    expect(host.querySelector('[data-testid="problem-tab"]')?.textContent).toBe('PROBLEMA');
    expect(host.textContent).toContain('Restrições');
    expect(host.textContent).toContain(URL_SHORTENER.copy['pt-BR'].title);
    setLocale('en');
    expect(host.querySelector('[data-testid="problem-tab"]')?.textContent).toBe('PROBLEM');
    expect(host.textContent).toContain(URL_SHORTENER.copy.en.title);
    drawer.destroy();
  });

  it('translates chaos chrome and failure names to Portuguese', () => {
    expect(t('chaos.labTitle', 'pt-BR')).toBe('Desastre');
    expect(t('chaos.quickTitle', 'pt-BR')).toBe('Falhas rápidas');
    expect(t('chaos.reportTitle', 'pt-BR')).toBe('Relatório de resiliência');
    expect(t('metrics.title', 'pt-BR')).toBe('Métricas ao vivo');
    expect(getChaosEvent('cpu_spike')?.labelPt).toBe('Pico de CPU');
    expect(getChaosEvent('cpu_spike')?.labelEn).toBe('CPU Spike');
  });
});

describe('problem drawer', () => {
  it('opens and closes with problem title', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const drawer = mountProblemDrawer(host, URL_SHORTENER);
    expect(drawer.isOpen()).toBe(false);
    drawer.open();
    expect(drawer.isOpen()).toBe(true);
    expect(host.querySelector('[data-testid="problem-drawer"]')?.textContent).toContain(
      URL_SHORTENER.title,
    );
    drawer.close();
    expect(drawer.isOpen()).toBe(false);
    drawer.destroy();
  });
});

describe('session header', () => {
  it('shows design session title', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const header = mountSessionHeader(host, 'Design a URL Shortener');
    header.setVisible(true);
    expect(host.querySelector('[data-testid="session-title"]')?.textContent).toContain(
      'Design a URL Shortener',
    );
    expect(host.querySelector('[data-testid="session-header-leading"]')).toBeTruthy();
    expect(header.leadingSlot).toBeTruthy();
    const headerCss = document.getElementById('sdq-session-header-styles')?.textContent ?? '';
    expect(headerCss).toMatch(/\.sdq-session-header__trailing[\s\S]*?gap:\s*8px/);
    header.destroy();
  });
});
