import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountLanding, type Landing } from './landing-page';

describe('landing v2 (LANDING-V2 §3–§10)', () => {
  let host: HTMLElement;
  let landing: Landing | null;
  beforeEach(() => {
    host = document.createElement('div');
    host.id = 'landing';
    document.body.append(host);
    document.documentElement.removeAttribute('data-auth');
    landing = null;
  });
  afterEach(() => {
    landing?.destroy();
    host.remove();
  });

  const mount = async (extra: Partial<Parameters<typeof mountLanding>[1]> = {}): Promise<Landing> =>
    (landing = await mountLanding(host, { locale: 'pt-BR', onPlay: vi.fn(), still: true, ...extra }));

  it('one h1 with the 3-second sentence, the approved logo and both actions', async () => {
    await mount();
    const h1s = host.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0]!.textContent).toBe('Monte o sistema. Aguente a horda.');
    const img = host.querySelector<HTMLImageElement>('.lp-brand img')!;
    expect(img.alt).toBe('Systems Grimoire');
    expect(img.getAttribute('src')).toBe('/brand/logo-horizontal-compacto.svg');
    expect(host.querySelector('.lp-brand source')?.getAttribute('srcset')).toBe('/brand/selo.svg');
    const play = host.querySelector<HTMLAnchorElement>('[data-testid="landing-play-guest"]')!;
    expect(play.textContent).toBe('Jogar agora, sem login');
    expect(play.getAttribute('href')).toBe('/play');
    expect(host.querySelector('[data-testid="landing-signin"]')?.getAttribute('href')).toBe('/api/auth/google');
    expect(host.textContent).not.toContain('System Design Quest');
  });

  it('"Jogar agora" goes to /play through the app router', async () => {
    const onPlay = vi.fn();
    await mount({ onPlay });
    host.querySelector<HTMLElement>('[data-testid="landing-play-guest-bottom"]')!.click();
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('returning players see "Continuar jogando"; signed-in players lose the sign-in buttons', async () => {
    let resolveAuth: (v: boolean) => void = () => undefined;
    await mount({ returning: true, checkAuth: () => new Promise((r) => (resolveAuth = r)) });
    expect(host.querySelector('[data-testid="landing-play-guest"]')?.textContent).toBe('Continuar jogando');
    resolveAuth(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement.dataset.auth).toBe('in');
  });

  it('signed in on a first visit also turns the CTA into "Continuar jogando"', async () => {
    await mount({ checkAuth: async () => true });
    await new Promise((r) => setTimeout(r, 0));
    expect(host.querySelector('[data-testid="landing-play-guest"]')?.textContent).toBe('Continuar jogando');
  });

  it('EN switch rewrites the page, the title and the html lang, and reports the choice', async () => {
    const onLocaleChange = vi.fn();
    await mount({ onLocaleChange });
    host.querySelector<HTMLButtonElement>('[data-testid="landing-locale-en"]')!.click();
    expect(host.querySelector('h1')!.textContent).toBe('Build the system. Survive the horde.');
    expect(document.title).toBe('Systems Grimoire · build the system, survive the horde');
    expect(document.documentElement.lang).toBe('en');
    expect(host.querySelector('[data-testid="landing-locale-en"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(onLocaleChange).toHaveBeenCalledWith('en');
    expect(host.querySelector('[data-testid="landing-readout"]')!.textContent).toMatch(/bottleneck/);
  });

  it('Ultimatum is behind the flag: "Em breve", no button or link in the section', async () => {
    await mount();
    const section = host.querySelector('[data-testid="landing-ultimatum"]')!;
    expect(host.querySelector('[data-testid="landing-ultimatum-tag"]')?.textContent).toBe('Em breve');
    expect(section.querySelectorAll('a, button')).toHaveLength(0);
  });

  it('with the flag on the tag reads "Modo novo", still without a link', async () => {
    const { renderLandingMarkup } = await import('./markup');
    const html = renderLandingMarkup({ locale: 'pt-BR', ultimatumEnabled: true });
    expect(html).toContain('>Modo novo<');
    expect(html).not.toContain('>Em breve<');
  });

  it('incident panel and judges are labelled as examples', async () => {
    await mount();
    expect(host.querySelector('.lp-incp')?.getAttribute('aria-label')).toMatch(/^Exemplo/);
    expect(host.querySelector('.lp-court')?.getAttribute('aria-label')).toMatch(/^Exemplo/);
  });

  it('stage is decorative; the slider has a value text and the bottleneck sentence is live', async () => {
    await mount();
    expect(host.querySelector('.lp-field')?.getAttribute('aria-hidden')).toBe('true');
    const slider = host.querySelector<HTMLInputElement>('[data-testid="landing-traffic"]')!;
    expect(host.querySelector(`label[for="${slider.id}"]`)).not.toBeNull();
    expect(slider.getAttribute('aria-valuetext')).toBe('8.000 RPS');
    const readout = host.querySelector('[data-testid="landing-readout"]')!;
    expect(readout.getAttribute('aria-live')).toBe('polite');
    expect(readout.textContent).toContain('App Server é o gargalo');
  });

  it('the slider drives the real engine: at 80.000 RPS the load balancer is hot too', async () => {
    const l = await mount();
    l.stage().setRps(80_000);
    expect(host.querySelector('[data-testid="landing-readout"]')!.textContent).toContain('Load Balancer');
    expect(host.querySelector('[data-testid="landing-node-lb"]')!.getAttribute('data-state')).toBe('hot');
    expect(host.querySelector<HTMLInputElement>('[data-testid="landing-traffic"]')!.getAttribute('aria-valuetext')).toBe('80.000 RPS');
  });

  it('facts show counted numbers', async () => {
    await mount();
    const nums = [...host.querySelectorAll('[data-testid="landing-facts"] dt')].map((d) => d.textContent);
    expect(nums).toEqual(['27', '26', '18', '13', 'PT/EN', 'MIT']);
  });

  it('hydrates prerendered HTML instead of rendering it again', async () => {
    await mount();
    const h1 = host.querySelector('h1');
    landing!.destroy();
    landing = await mountLanding(host, { locale: 'pt-BR', onPlay: vi.fn(), still: true });
    expect(host.querySelector('h1')).toBe(h1);
  });
});
