import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/** AD-001: client e server dependem só de shared; shared não depende de ninguém (eslint.config.mjs + tags scope:*). */
const ROOT = path.resolve(__dirname, '../../../..');
const eslint = new ESLint({ cwd: ROOT });
const RULE = '@nx/enforce-module-boundaries';

async function boundaryErrors(file: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  return (result?.messages ?? []).filter((m) => m.ruleId === RULE && m.severity === 2).length;
}

describe('fronteiras entre projetos (@nx/enforce-module-boundaries)', () => {
  it.each([
    ['client → server', 'client/src/__probe__.ts', "import { x } from '../../server/src/main';\nexport const y = x;\n"],
    ['server → client', 'server/src/__probe__.ts', "import { x } from '../../client/src/main';\nexport const y = x;\n"],
    ['shared → client', 'libs/shared/src/__probe__.ts', "import { x } from '../../../client/src/main';\nexport const y = x;\n"],
    ['shared → server', 'libs/shared/src/__probe__.ts', "import { x } from '../../../server/src/main';\nexport const y = x;\n"],
  ])('proíbe %s', async (_name, file, code) => {
    expect(await boundaryErrors(file, code)).toBeGreaterThan(0);
  });

  it('client e server importam shared pelo alias', async () => {
    const code = "import { validateGraph } from '@sdq/shared';\nexport const v = validateGraph;\n";
    expect(await boundaryErrors('client/src/__probe__.ts', code)).toBe(0);
    expect(await boundaryErrors('server/src/__probe__.ts', code)).toBe(0);
  });
});
