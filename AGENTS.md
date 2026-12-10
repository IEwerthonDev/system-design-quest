# AGENTS.md

Systems Grimoire: jogo de system design no browser (https://systems-grimoire.vercel.app). Nx: `client/` (Vite, DOM+SVG), `server/` (Fastify; `server/src/vercel/api-*.ts` viram as funções da Vercel), `libs/shared/` (regras puras e determinísticas). Visão técnica: `docs/TECNICO.md`.

## Comandos
- Gate (lint + typecheck + testes): `npm run gate`
- E2E: `VITE_ULTIMATUM_ENABLED=true CI=1 npx playwright test` (build + `vite preview`, paralelo, ~7 min); antes de push: `npm run e2e:smoke`
- Bundle de produção: `NX_DISABLE_DB=true npm run vercel-build`, depois `git checkout -- api`

## Deploy
Push em `main` = produção na Vercel. `api/*.js` no git são placeholders de 503; o build do deploy os substitui pelos bundles. Não commite os bundles.

## Regras que só o texto cobre
- Testes derivam do critério de aceite, não espelham a implementação.
- Asserte estado, não pixels: `window.__GAME_STATE__` e o `ArchitectureGraph` serializado.
- Todo texto de interface existe em PT e EN.
- ADs ativas são restrições. Índice em `.specs/ADS.md`; registre decisão nova lá.
- Commits atômicos, mensagem em português.
