/// <reference types='vitest' />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderLandingMarkup } from './src/landing/markup';

const root = fileURLToPath(new URL('.', import.meta.url));

/** Landing no HTML antes do JS (h1, apoio, h2 e o resto da página em PT; LANDING-V2 §9). */
function prerenderLanding(ultimatumEnabled: boolean): Plugin {
  return {
    name: 'prerender-landing',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (!ctx.filename.endsWith(`${path.sep}index.html`) || !html.includes('<!--landing-->')) return html;
        return html.replace('<!--landing-->', renderLandingMarkup({ locale: 'pt-BR', ultimatumEnabled }));
      },
    },
  };
}

/** Escreve no chunk de entrada a lista de arquivos do jogo, pra o hover no CTA pôr `modulepreload` neles. */
function gamePreload(): Plugin {
  return {
    name: 'game-preload',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
      const game = chunks.find((c) => c.facadeModuleId?.endsWith(path.join('src', 'game', 'start-game.ts')));
      if (!game) return;
      const files = new Set<string>();
      const visit = (name: string): void => {
        const chunk = bundle[name];
        if (!chunk || chunk.type !== 'chunk' || files.has(name)) return;
        files.add(name);
        chunk.imports.forEach(visit);
      };
      visit(game.fileName);
      for (const c of chunks) {
        if (c.code.includes('__SG_GAME_PRELOAD__')) c.code = c.code.replaceAll('__SG_GAME_PRELOAD__', [...files].join(','));
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  root,
  cacheDir: '../node_modules/.vite/client',
  server: {
    port: 4200,
    host: 'localhost',
    cors: { origin: [/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, 'null'] },
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
    fs: {
      allow: ['..'],
    },
  },
  plugins: [nxViteTsPaths(), prerenderLanding(loadEnv(mode, root, 'VITE_').VITE_ULTIMATUM_ENABLED === 'true'), gamePreload()],
  build: {
    outDir: '../dist/client',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.join(root, 'index.html'),
        componentLab: path.join(root, 'component-lab.html'),
        vault: path.join(root, 'vault.html'),
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    reporters: ['default'],
  },
}));
