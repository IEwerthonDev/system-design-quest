import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

/** Igual ao `--loader:.wasm=binary --loader:.ttf=binary` do esbuild no scripts/vercel-build.sh. */
function binaryAssets(): Plugin {
  return {
    name: 'binary-assets',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0]!;
      if (!/\.(wasm|ttf)$/.test(file)) return null;
      const b64 = readFileSync(file).toString('base64');
      return `export default new Uint8Array(Buffer.from(${JSON.stringify(b64)}, 'base64'));`;
    },
  };
}

export default defineConfig({
  root: __dirname,
  plugins: [binaryAssets(), nxViteTsPaths()],
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    reporters: ['default'],
    server: { deps: { inline: ['@resvg/resvg-wasm'] } },
  },
});
