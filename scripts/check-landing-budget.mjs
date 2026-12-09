#!/usr/bin/env node
// AD-061: o JS da rota `/` cabe em 35 KB gzip. Mede, depois do build, o chunk de entrada que a
// landing carrega (<script type="module" src> do index.html em dist/client), gzip nível 9.
// "35 KB" = 35 × 1024 = 35 840 bytes (a AD não diz se é KB ou KiB; vale o limite mais folgado,
// registrado aqui). Os modulepreload e o route-guard.js aparecem só como informação.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const LIMIT_BYTES = 35 * 1024;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.resolve(ROOT, process.argv[2] ?? 'dist/client');
const html = path.join(DIST, existsSync(path.join(DIST, 'index.html')) ? 'index.html' : 'index.pt.html');

if (!existsSync(html)) {
  console.error(`check-landing-budget: ${path.relative(ROOT, html)} não existe; rode o build antes.`);
  process.exit(2);
}

const page = readFileSync(html, 'utf8');
const entry = page.match(/<script\b[^>]*type="module"[^>]*\bsrc="([^"]+)"/)?.[1];
if (!entry) {
  console.error(`check-landing-budget: nenhum <script type="module" src> em ${path.relative(ROOT, html)}.`);
  process.exit(2);
}
const preloads = [...page.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]);

const gz = (url) => gzipSync(readFileSync(path.join(DIST, url.replace(/^\//, ''))), { level: 9 }).length;
const entryBytes = gz(entry);
const preloadBytes = preloads.reduce((sum, url) => sum + gz(url), 0);
const slack = LIMIT_BYTES - entryBytes;

console.log(`landing (/): ${entry} = ${entryBytes} B gzip-9 · limite ${LIMIT_BYTES} B · folga ${slack} B`);
console.log(`  (informativo) + modulepreload ${preloads.length} arquivo(s) = ${preloadBytes} B · total ${entryBytes + preloadBytes} B`);

if (slack < 0) {
  console.error(`check-landing-budget: o chunk de entrada da landing passou de 35 KB gzip em ${-slack} B (AD-061).`);
  process.exit(1);
}
