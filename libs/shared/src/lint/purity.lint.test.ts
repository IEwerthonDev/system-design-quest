import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/** A regra de pureza de libs/shared mora em eslint.config.mjs; aqui ela prova que pega cada caso. */
const ROOT = path.resolve(__dirname, '../../../..');
const eslint = new ESLint({ cwd: ROOT });

async function ruleIds(code: string, file = 'libs/shared/src/__probe__.ts'): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  return (result?.messages ?? []).filter((m) => m.severity === 2).map((m) => m.ruleId ?? 'fatal');
}

describe('lint de pureza em libs/shared', () => {
  it.each([
    ['window', 'export const w = window.innerWidth;\n'],
    ['document', 'export const d = document.title;\n'],
    ['localStorage', "export const l = localStorage.getItem('k');\n"],
    ['sessionStorage', "export const s = sessionStorage.getItem('k');\n"],
    ['setTimeout', 'export const t = setTimeout(() => 0, 1);\n'],
    ['setInterval', 'export const i = setInterval(() => 0, 1);\n'],
    ['fetch', "export const f = fetch('/x');\n"],
  ])('proíbe o global %s', async (_name, code) => {
    expect(await ruleIds(code)).toContain('no-restricted-globals');
  });

  it.each([
    ['Date.now()', 'export const n = Date.now();\n'],
    ['new Date()', 'export const n = new Date();\n'],
    ['Math.random()', 'export const n = Math.random();\n'],
    ['performance.now()', 'export const n = performance.now();\n'],
  ])('proíbe %s', async (_name, code) => {
    expect(await ruleIds(code)).toContain('no-restricted-syntax');
  });

  it.each([
    ['node:fs', "import { readFileSync } from 'node:fs';\nexport const r = readFileSync;\n"],
    ['client/', "import { x } from '../../../client/src/main';\nexport const y = x;\n"],
    ['server/', "import { x } from '../../../server/src/main';\nexport const y = x;\n"],
  ])('proíbe importar %s', async (_name, code) => {
    expect(await ruleIds(code)).toContain('no-restricted-imports');
  });

  it('aceita o que é determinístico: data com argumento, relógio injetado', async () => {
    const code = "export const at = (now: number) => new Date(now).toISOString();\nexport const day = new Date('2026-01-01');\n";
    expect(await ruleIds(code)).toEqual([]);
  });

  it('não vale para testes nem fixtures', async () => {
    const code = 'export const n = Date.now() + Math.random();\n';
    expect(await ruleIds(code, 'libs/shared/src/x/a.test.ts')).toEqual([]);
    expect(await ruleIds(code, 'libs/shared/src/share/fixtures/a.ts')).toEqual([]);
  });

  it('não vale fora de libs/shared', async () => {
    expect(await ruleIds('export const n = Date.now();\n', 'client/src/__probe__.ts')).toEqual([]);
  });
});
