import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SIMULATION, resolveIngressRps, type SimulationSettings, applySimulationChange } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { formatRps, formatSimClock, mountSimControls, parseRpsInput, stepRpsTier, type SimTicker } from './sim-controls';

function setup(initial: Partial<SimulationSettings> = {}) {
  let settings: SimulationSettings = { ...DEFAULT_SIMULATION, ...initial };
  let tick: (() => void) | null = null;
  const ticker: SimTicker = (fn) => {
    tick = fn;
    return () => {
      tick = null;
    };
  };
  const host = document.createElement('div');
  document.body.append(host);
  const controls = mountSimControls(host, {
    getSettings: () => settings,
    onChange: (partial) => {
      settings = applySimulationChange(settings, partial);
    },
    ticker,
  });
  return { host, controls, get: () => settings, tick: () => tick?.(), ticking: () => tick !== null };
}

describe('HUD da simulação (CANVAS-V2 §1.4)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    setLocale('pt-BR');
  });

  it('o campo de RPS aceita o valor exato digitado (1.000 da carga da missão)', () => {
    const { host, get } = setup();
    const input = host.querySelector<HTMLInputElement>('[data-testid="sim-rps"]')!;
    input.value = '1.000';
    input.dispatchEvent(new Event('change'));
    expect(resolveIngressRps(get())).toBe(1000);
    expect(input.value).toBe('1.000');
    input.value = '306000';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(resolveIngressRps(get())).toBe(306000);
  });

  it('↑/↓ no campo pulam entre as marcas 1k · 10k · 100k · 1M', () => {
    const { host, get } = setup({ rps: 1000 });
    const input = host.querySelector<HTMLInputElement>('[data-testid="sim-rps"]')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(resolveIngressRps(get())).toBe(10_000);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(resolveIngressRps(get())).toBe(100);
  });

  it('texto sem número não muda o tráfego', () => {
    expect(parseRpsInput('abc')).toBeNull();
    expect(parseRpsInput('4,000')).toBe(4000);
    expect(stepRpsTier(1_000_000, 1)).toBe(1_000_000);
    expect(stepRpsTier(306_000, 1)).toBe(1_000_000);
    expect(stepRpsTier(306_000, -1)).toBe(100_000);
  });

  it('slider logarítmico vai de 100 a 1.000.000 RPS com marcas e mostra "1 mi RPS"', () => {
    const { host, get } = setup({ rps: 1000 });
    const slider = host.querySelector<HTMLInputElement>('[data-testid="sim-traffic"]')!;
    expect(slider.value).toBe('250');
    const marks = [...document.getElementById(slider.getAttribute('list')!)!.querySelectorAll('option')];
    expect(marks.map((o) => o.label)).toEqual(['1k', '10k', '100k', '1 mi']);
    slider.value = '1000';
    slider.dispatchEvent(new Event('input'));
    expect(resolveIngressRps(get())).toBe(1_000_000);
    expect(host.textContent).toContain('1 mi RPS');
    expect(slider.getAttribute('aria-valuetext')).toBe('1 mi RPS');
    slider.value = '0';
    slider.dispatchEvent(new Event('input'));
    expect(resolveIngressRps(get())).toBe(100);
  });

  it('em inglês 1.000.000 vira "1M RPS"', () => {
    setLocale('en');
    expect(formatRps(1_000_000)).toBe('1M RPS');
    expect(formatRps(6_000_000, 'pt-BR')).toBe('6 mi RPS');
    expect(formatRps(80_000)).toBe('80k RPS');
  });

  it('velocidade é um segmentado 1× 2× 5× ligado ao tempo simulado', () => {
    const { host, get, tick } = setup();
    const clock = host.querySelector<HTMLElement>('[data-testid="sim-clock"]')!;
    expect(clock.textContent).toContain('parado');
    host.querySelector<HTMLButtonElement>('[data-testid="sim-start"]')!.click();
    expect(get().running).toBe(true);
    tick();
    tick();
    expect(clock.textContent).toContain('T+00:02');
    host.querySelector<HTMLButtonElement>('[data-testid="sim-speed-5"]')!.click();
    expect(get().speed).toBe(5);
    expect(host.querySelector('[data-testid="sim-speed-5"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('[data-testid="sim-speed-1"]')!.getAttribute('aria-pressed')).toBe('false');
    tick();
    expect(clock.textContent).toContain('T+00:07');
  });

  it('Parar zera o relógio e para de contar', () => {
    const { host, tick, ticking } = setup();
    const start = host.querySelector<HTMLButtonElement>('[data-testid="sim-start"]')!;
    start.click();
    tick();
    start.click();
    expect(ticking()).toBe(false);
    expect(host.querySelector('[data-testid="sim-clock"]')!.textContent).toContain('parado');
    expect(start.textContent).toBe('Soltar a horda');
  });

  it('formata o relógio em minutos e segundos', () => {
    expect(formatSimClock(252)).toBe('T+04:12');
    expect(formatSimClock(0)).toBe('T+00:00');
  });

  it('rótulos em PT e EN', () => {
    const { host } = setup();
    expect(host.textContent).toContain('Tráfego de entrada');
    expect(host.textContent).toContain('Tempo simulado');
    setLocale('en');
    expect(host.textContent).toContain('Incoming traffic');
    expect(host.textContent).toContain('Simulated time');
  });
});
