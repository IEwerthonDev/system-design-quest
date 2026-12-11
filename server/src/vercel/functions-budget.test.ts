import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { OG_IMAGE_VERSION } from '../share/page';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');
/** Plano Hobby da Vercel: no máximo 12 funções por deploy. */
const VERCEL_HOBBY_FUNCTIONS = 12;

describe('funções da Vercel', () => {
  it(`api/ has at most ${VERCEL_HOBBY_FUNCTIONS} functions and the build bundles each one`, () => {
    const functions = readdirSync(path.join(ROOT, 'api')).filter((f) => f.endsWith('.js') && !f.startsWith('_'));
    expect(functions.length).toBeLessThanOrEqual(VERCEL_HOBBY_FUNCTIONS);
    const script = readFileSync(path.join(ROOT, 'scripts/vercel-build.sh'), 'utf8');
    for (const fn of functions) expect(script).toContain(`api/${fn}`);
    expect(functions).toContain('share.js');
  });

  it('each server/src/vercel/api-<name>.ts has a versioned api/<name>.js placeholder, and the other way round', () => {
    const entries = readdirSync(path.join(ROOT, 'server/src/vercel'))
      .filter((f) => /^api-.+\.ts$/.test(f) && !f.endsWith('.test.ts'))
      .map((f) => f.slice('api-'.length, -'.ts'.length))
      .sort();
    const placeholders = readdirSync(path.join(ROOT, 'api'))
      .filter((f) => f.endsWith('.js') && !f.startsWith('_'))
      .map((f) => f.slice(0, -'.js'.length))
      .sort();
    expect(placeholders).toEqual(entries);
    const script = readFileSync(path.join(ROOT, 'scripts/vercel-build.sh'), 'utf8');
    for (const name of entries) {
      expect(script).toContain(`server/src/vercel/api-${name}.ts api/${name}.js`);
      // o git guarda o placeholder de 503; o bundle real só nasce no deploy (npm run vercel-build)
      const js = readFileSync(path.join(ROOT, 'api', `${name}.js`), 'utf8');
      expect(js.length, `api/${name}.js should be the placeholder, not a bundle`).toBeLessThan(2000);
      expect(js).toContain('statusCode = 503');
    }
  });

  it('routes /d/<slug> and its preview image to api/share', () => {
    const vercel = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as { rewrites: Array<{ source: string; destination: string }> };
    const index = (source: string) => vercel.rewrites.findIndex((r) => r.source === source);
    expect(vercel.rewrites[index('/d/:slug')]?.destination).toBe('/api/share?view=page&slug=:slug');
    expect(vercel.rewrites[index('/d/:slug/og.png')]?.destination).toBe('/api/share?view=image&slug=:slug');
    expect(index('/d/:slug/og.png')).toBeLessThan(index('/d/:slug'));
    /* a meta aponta para a URL versionada (AD-143); as duas chegam no mesmo handler */
    expect(vercel.rewrites[index(`/d/:slug/og-v${OG_IMAGE_VERSION}.png`)]?.destination).toBe('/api/share?view=image&slug=:slug');
    expect(index(`/d/:slug/og-v${OG_IMAGE_VERSION}.png`)).toBeLessThan(index('/d/:slug'));
  });
});
