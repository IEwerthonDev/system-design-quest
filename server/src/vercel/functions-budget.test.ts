import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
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

  it('routes /d/<slug> and its preview image to api/share', () => {
    const vercel = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as { rewrites: Array<{ source: string; destination: string }> };
    const index = (source: string) => vercel.rewrites.findIndex((r) => r.source === source);
    expect(vercel.rewrites[index('/d/:slug')]?.destination).toBe('/api/share?view=page&slug=:slug');
    expect(vercel.rewrites[index('/d/:slug/og.png')]?.destination).toBe('/api/share?view=image&slug=:slug');
    expect(index('/d/:slug/og.png')).toBeLessThan(index('/d/:slug'));
  });
});
