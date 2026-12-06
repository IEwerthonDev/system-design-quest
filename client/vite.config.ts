/// <reference types='vitest' />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { extractCriticalCss, inlineCriticalCss } from './src/landing/critical-css';
import { LANDING_FILES, prerenderIndexHtml } from './src/landing/prerender';
import { PAGE_FILES } from './src/pages/copy';
import { applyPageTemplate, pageIdOfHtml } from './src/pages/render';

const root = fileURLToPath(new URL('.', import.meta.url));

/**
 * Landing no HTML antes do JS (LANDING-V2 §9): PT no index.html e, no build, a mesma página em EN
 * (`en/index.html`, servida em `/en`) e a cópia PT `index.pt.html` (o rewrite de tudo que não é arquivo).
 */
function prerenderLanding(ultimatumEnabled: boolean): Plugin {
  let outDir = '';
  return {
    name: 'prerender-landing',
    configResolved(config) {
      if (config.command === 'build') outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (!ctx.filename.endsWith(`${path.sep}index.html`) || !html.includes('<!--landing-->')) return html;
        return prerenderIndexHtml(html, { locale: 'pt-BR', ultimatumEnabled });
      },
    },
    async closeBundle() {
      if (!outDir) return;
      const pt = await readFile(path.join(outDir, 'index.html'), 'utf8').catch(() => '');
      if (!pt.includes('<!--landing:start-->')) return;
      await writeFile(path.join(outDir, LANDING_FILES['pt-BR']), pt);
      const en = path.join(outDir, LANDING_FILES.en);
      await mkdir(path.dirname(en), { recursive: true });
      await writeFile(en, prerenderIndexHtml(pt, { locale: 'en', ultimatumEnabled }));
    },
  };
}

/** Termos, Privacidade, Status e 404 saem prontos no HTML (sem JS para ler); o build grava também a versão EN. */
function prerenderPages(): Plugin {
  let outDir = '';
  return {
    name: 'prerender-pages',
    configResolved(config) {
      if (config.command === 'build') outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const id = pageIdOfHtml(html);
        return id ? applyPageTemplate(html, id, 'pt-BR') : html;
      },
    },
    async closeBundle() {
      if (!outDir) return;
      for (const [id, files] of Object.entries(PAGE_FILES) as Array<[keyof typeof PAGE_FILES, (typeof PAGE_FILES)[keyof typeof PAGE_FILES]]>) {
        const pt = await readFile(path.join(outDir, files['pt-BR']), 'utf8').catch(() => '');
        if (!pt) continue;
        const en = path.join(outDir, files.en);
        await mkdir(path.dirname(en), { recursive: true });
        await writeFile(en, applyPageTemplate(pt, id, 'en'));
      }
    },
  };
}

/** CSS crítico do topo e do hero inline; o resto do CSS deixa de bloquear o primeiro paint (LANDING-V2 §8). */
function criticalCss(): Plugin {
  return {
    name: 'critical-css',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      async handler(html, ctx) {
        if (!ctx.bundle || !html.includes('class="lp-hero"')) return html;
        const href = html.match(/<link rel="stylesheet"[^>]* href="(\/assets\/main-[^"]+\.css)"/)?.[1];
        const asset = href ? ctx.bundle[href.slice(1)] : undefined;
        if (!href || !asset || asset.type !== 'asset') return html;
        const { JSDOM } = await import('jsdom');
        const doc = new JSDOM(html).window.document;
        for (const el of doc.querySelectorAll('#landing main > :not(.lp-hero), #landing footer, #app')) el.remove();
        return inlineCriticalCss(html, href, extractCriticalCss(String(asset.source), doc));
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
  plugins: [nxViteTsPaths(), prerenderPages(), prerenderLanding(loadEnv(mode, root, 'VITE_').VITE_ULTIMATUM_ENABLED === 'true'), gamePreload(), criticalCss()],
  build: {
    outDir: '../dist/client',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.join(root, 'index.html'),
        componentLab: path.join(root, 'component-lab.html'),
        vault: path.join(root, 'vault.html'),
        terms: path.join(root, 'termos.html'),
        privacy: path.join(root, 'privacidade.html'),
        status: path.join(root, 'status.html'),
        notFound: path.join(root, '404.html'),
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
