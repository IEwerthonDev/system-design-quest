import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/** E2E espera estado, não relógio: waitForTimeout é proibido em e2e/ (eslint.config.mjs). */
const ROOT = path.resolve(__dirname, '../../../..');
const eslint = new ESLint({ cwd: ROOT });

async function ruleIds(code: string, file = 'e2e/__probe__.spec.ts'): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  return (result?.messages ?? []).filter((m) => m.severity === 2).map((m) => m.ruleId ?? 'fatal');
}

describe('e2e sem sleep', () => {
  it('proíbe page.waitForTimeout', async () => {
    expect(await ruleIds('export const f = async (page: { waitForTimeout(ms: number): Promise<void> }) => page.waitForTimeout(500);\n')).toContain('no-restricted-properties');
  });

  it('proíbe waitForTimeout em qualquer objeto (frame, locator.page())', async () => {
    expect(await ruleIds('export const f = async (frame: { waitForTimeout(ms: number): Promise<void> }) => frame.waitForTimeout(500);\n', 'e2e/support.ts')).toContain('no-restricted-properties');
  });

  it('aceita esperar estado', async () => {
    expect(await ruleIds("export const f = async (page: { waitForFunction(fn: string): Promise<unknown> }) => page.waitForFunction('true');\n")).toEqual([]);
  });
});
