# SDQ — Implementation plan (Grimório v2 + landing + 4 features)

Atualizado em 2026-12-04 depois da passada ui-humanizer: tokens v2 (DESIGN §A), landing nova (Track L), canvas reorganizado por frequência de uso (Track B refeita). Achados que motivam cada fase: `AUDIT.md`.

Each phase is **small, independent and mergeable on its own**, on `feature/<slug>`, with TLC spec → tasks → one atomic commit per task. Gate before merge: `npx nx run-many -t lint test --skip-nx-cache` green (current baseline: shared 193 · client 464 · server 153). Run `npx playwright test` (e2e) on phases marked **e2e** before the merge. Verify uses an independent sub-agent (AGENTS.md).
Commits: per the owner's standing preference, he is the commit author, so add no Co-Authored-By trailer in his repos.

Estimates are relative: **S** ≈ ½ day · **M** ≈ 1–2 days · **L** ≈ 3–4 days (agent pace including tests).

---

## Track A — Visual identity v2 (re-skin, no behaviour change)

| # | Phase (branch) | Content | Est. | Gate notes |
|---|---|---|---|---|
| A0 | `grimoire-tokens` | Tokens **v2** `--g-*` em `theme/global.css` (DESIGN §A.3: superfícies sem glow, ametista `#c493ea`, pergaminho `#ede8f1` como ação principal, `--g-hot-night`); `--sdq-*` como alias; `SDQ_COLORS` atualizado; link Google Fonts **Grenze Gotisch 600/700 + Alegreya Sans + JetBrains Mono** (sem Cinzel, sem Cormorant); **remove Fontshare** do `client/index.html` e da CSP do `vercel.json`; `color-scheme: dark`; regra global de `prefers-reduced-motion`; anel de foco | S | Testes que fixam cor: `svg-edges.test.ts` (`#f5c451`, `#ff5c7a`, `#a77ff0`), `blueprint-canvas.test.ts:772`, `blueprint-chrome.test.ts` (`color:\s*#060509`). Trocar literal por `SDQ_COLORS.*` no mesmo commit. Opcional: lint de CSS (DESIGN §A.7) |
| A1 | `rune-glyphs` | `theme/runes.ts` (sprite de `tools/runes.py`, `runeIcon()`), `CATEGORY_RARITY` no catálogo shared, `RARITY_COLORS`; paleta + nó com glifo + raridade; apagar os dois `CATEGORY_COLORS` divergentes | M | Novos testes: todo `ComponentType` tem símbolo; toda categoria tem raridade |
| A2 | `grimoire-chrome` | Botões (pergaminho / secundário / fantasma), chips, abas (Alegreya 15, caixa de frase), medidores sólidos, `.g-link` 44px, `.g-btn--sm` → 44 em `pointer: coarse` **ou** ≤900px. `theme/ornaments.ts` com `frame(el, {gold})` **só** pra veredito e briefing. Nenhum `text-transform: uppercase` com tracking | M | Só CSS/DOM. Manter todo `data-testid` e texto visível (testes leem `textContent`) |
| A3 | `node-card-runes` | Layout do nó (soquete, nome, tipo em caixa de frase, vigor `%·ms`, stepper só com ponteiro fino, bandeira "Gargalo", contorno de seleção) | M | Manter `ms-bar`, `load-label`, `load-reason`, `replicas-<id>` |
| A4 | `edge-labels-normal` | `tangentOnEdgeCurve`, `edgeLabelAnchors`; **uma pílula** intenção+RPS na normal; corda curta → só intenção; esconder pílula que intersecta caixa de nó; sem pacote com movimento reduzido | S | Testes puros: distância à curva ≥ 12px a 0°/45°/80°; pílula não intersecta nó no grafo do tutorial |

## Track L — Landing e entrada (nova)

| # | Phase (branch) | Content | Est. | Gate notes |
|---|---|---|---|---|
| L1 | `intro-gate` | Estado de entrada no client (sem roteador por path; o app só usa `location.hash` pro share): `storage/intro.ts` com `INTRO_SEEN_KEY = 'sdq-intro-seen'` e `shouldShowIntro({ search, storage, me, localSessions })`: mostra se `?intro=1`, **ou** se não tem a chave **e** não está logado **e** não tem sessão local; nunca mostra com `#` de share nem `?auth=`. Usuários antigos com `sdq-user-preferences.onboardingCompleted = true` contam como "já viu". Hook no `bootstrap.ts` antes de montar o Quadro | S | Unit puro da regra (tabela de casos: primeira visita, voltou, logado, sessão local, `?intro=1`, share, `?auth=ok`). e2e: limpar storage no `beforeEach` dos specs que esperam o Quadro direto, **ou** semear `sdq-intro-seen=1` no `storageState` do Playwright (um lugar só) |
| L2 | `landing-ui` **e2e** | `ui/landing.ts` (DESIGN §B.0, mockup `landing.html`): topo, hero 5/7, passos com conteúdo real do Encurtador de URL, fatos, fechamento, rodapé. "Jogar agora, sem login" grava a chave e monta o Quadro com o Encurtador em destaque; "Entrar com Google" grava a chave e chama `startGoogleLogin()` (já existe em `auth/auth-api.ts`); volta com `?auth=ok` cai no Quadro. Troca de idioma reaproveita `setLocale` + `sdq:localechange`. Chaves `landing.*` em `catalog-en.ts`/`catalog-pt-BR.ts` (DESIGN §D.1). Os números da seção de fatos vêm do código (`listProblems().length`, catálogo de componentes, `listChaosEvents().length`), não de string fixa | M | testids `landing`, `landing-play-guest`, `landing-signin`, `landing-traffic`, `landing-locale-*`. e2e novo: primeira visita → landing → jogar sem login → Quadro; segunda visita → Quadro direto; `/?intro=1` → landing. a11y: h1 único, `figure` rotulada, `aria-live` no resultado do slider, foco visível, alvos ≥44px, ordem de tab = ordem de leitura; axe sem violação séria |
| L3 | `landing-live-stage` | Palco vivo: grafo do tutorial em `blueprint/*` modo só-leitura (sem drag, sem portas clicáveis), números de `evaluateSimulation` + `findHeadroom` a cada mudança do slider (500 → 80.000, escala log, debounce 50ms), pacotes nas arestas como no canvas; layout vertical com nó compacto abaixo de 600px. Movimento reduzido → sem pacote, aresta tracejada. Lazy: o palco carrega depois do primeiro paint (o texto e os botões não esperam o Three/SVG) | M | Unit: em 500 RPS a Fila é gargalo (bate com produção); em 80k mais de um nó quente. Perf: LCP do hero é o h1 (texto), não o palco |
| L4 | `onboarding-retire` | As 3 telas do `ui/onboarding.ts` saem do fluxo: "o que é" e "fluxo do jogo" já estão na landing; a escolha iniciante/experiente vira o bloco "Continue de onde parou" do Quadro (primeira visita: Encurtador com tutorial + link "Já sei o básico: ver todas") | S | `onboarding.test.ts` e e2e `tutorial.spec.ts` (`onboarding-skip`/`onboarding-beginner`): migrar pra `library-next-study` / guided mode; manter `guidedModeRequested` na preferência |

## Track B — Layout e UX (vindas da auditoria)

| # | Phase | Content | Est. | Gate notes |
|---|---|---|---|---|
| B1 | `session-bar` **e2e** | Barra do topo nova (DESIGN §B.4): voltar, título com ellipsis, **Problema** (diálogo com enunciado + requisitos, substitui a aba "PROBLEM"), desfazer/refazer, `statusSlot` (custo/mês + cronômetro estático), Versões, ⋯ (Compartilhar, Configurações, Exportar, Ver apresentação = `/?intro=1`), **Submeter** no canto direito como botão principal | M | `timer-panel.test.ts`, `blueprint-chrome.test.ts`, `phase-navigation.test.ts`; e2e `settings-open` agora dentro do ⋯ → atualizar `e2e/tutorial.spec.ts` no mesmo task; `canvas-history` muda de host (testid mantido) |
| B1b | `sim-dock` | Faixa da simulação presa sob o canvas (`dockSlot`): Simular/Parar, velocidade como botão 1×/2×/5×, slider de tráfego, botão **Carga** (popover: leitura/escrita, usuários, SLO; sai do trilho), **leitura de capacidade** de `findHeadroom` ("Aguenta até N RPS; gargalo: X" / "Acima da capacidade") com `aria-live`, zoom − % + enquadrar | M | `sim-start` mantém id e o texto "Stop/Start" segue a regra de risco abaixo; testes de `sim-controls` mudam de host |
| B2 | `panel-tabs` | Coluna direita com abas: Caos/Incidente · **Achados** (contador; findings saem do `position:absolute` que cobria o canvas, P2) · Métricas · Mentor; aba **Componente** ao selecionar nó (stepper 44px, config, apagar); recolhível; ≤1100 trilho com rótulo e painel sobreposto com sombra | M | `findings-panel.test.ts`, `sandbox-panel-drawers.test.ts`, `chaos-lab-ui.test.ts`; **AD-049** "coluna de painéis com abas + faixa da simulação" (emenda AD-035/038/039) |
| B3 | `mobile-tabbar` **e2e** | ≤900px (inclui tablet retrato): barra de 5 abas rotuladas (Componentes · Painéis · Desfazer · Refazer · Submeter) + faixa da simulação acima + folhas sob demanda (70dvh, scrim, Esc/arrastar); **remove o trilho de FABs** e `--sdq-fab-stack-base` | M | `responsive.test.ts`, `palette.test.ts` (`palette-fab` vira a aba Componentes, testid mantido), e2e mobile. AD-049 também emenda AD-023 |
| B3b | `semantic-zoom` | `world.far` quando o enquadramento < 0,6: nó mostra runa, nome e carga em tipo grande; esconde tipo/stepper/tags. Medir antes de desenhar arestas (o tamanho do nó muda) | S | Unit: a classe liga/desliga no limiar e as âncoras das arestas são recalculadas |
| B4 | `verdict-screen` **e2e** | Veredito em tela cheia (DESIGN §B.5): próxima missão principal, voltar/tentar de novo, links; XP em `<details>`; feedback sem listra lateral; abas rolam; status inline "Salvo… Desfazer"; moldura dourada com `position: relative` no mobile. Modal de confirmação atrás de `RESULT_INLINE_SAVE=false` nesta fase | M | `result-panel.test.ts`, `phase-navigation.test.ts` (5 cliques em `session-confirm-confirm`), `sessions-dashboard.test.ts:342`. B4b (S) liga a flag e atualiza esses testes |
| B5 | `chronicles-empty-state` | Estado vazio do convidado + lista local; nunca mostrar mensagem crua da API (P9) | S | `sessions-dashboard.test.ts` |
| B6 | `quest-board` | Quadro de missões v2 (DESIGN §B.1): h1 "Quadro de missões", bloco "Continue de onde parou" com o único botão principal, Laboratório ao lado, filtros Todas/Não concluídas/Com teto, **dificuldade como seção** com progresso, linha-link (Praticar), Speedrun fantasma, Ranking só ícone com `aria-label`; "Ver apresentação" no rodapé e na marca | M | `problem-library.test.ts`: `problem-study-<id>` vai pro `<a>` da linha (clique continua funcionando); os chips de dificuldade saem → atualizar testes de filtro; `library.title` muda de texto ("Problemas" → "Quadro de missões") num task de i18n com os testes juntos |
| B7 | `copy-pass` | Passada de copy (DESIGN §D.1): `labelPt` sempre em PT, sem nome de campo de código no feedback, conquistas em caixa de frase, sem abreviação em rótulo, sem nome temático em botão/placeholder | S | Testes que leem texto: atualizar no mesmo commit; e2e `key-vault.spec.ts` (`Modo Estudo`, `Usar a minha IA`) |

## Track C — Features (each one stands alone; F3 consumes events from the others but works without them)

| # | Phase | Content | Est. |
|---|---|---|---|
| C1 | `cost-budget-engine` | `CostBudget` type, `evaluateCostBudget`, structural wire-in, dual-judge penalty, `JudgeResult.budget`, budgets + reference fixtures on 4 quests (AD-045) | M |
| C2 | `cost-budget-ui` | purse in `statusSlot`, briefing tile, library badge/filter, result budget line, mentor prompt field | S–M |
| C3 | `design-versions` | `compareDesigns` (shared), `storage/versions.ts`, versions drawer, compare overlay, mini-map, auto-seal on submit, restore through history (AD-046) | L |
| C4 | `progression-core` | shared `progress/*` (XP, levels, achievements, merge, migrateV1); local storage v2; result XP box; crest; profile panel (AD-047) | L |
| C5 | `progression-sync` | `/api/progress` (Fastify + Vercel `api-progress.ts`, KV store, AD-044 logging), `vercel-build.sh` entry + `api/progress.js` placeholder, client sync + merge prompt | M |
| C6 | `incident-engine` | shared `incident/*` (scenario, step, diff, grade, PRNG), postmortem rubric (AD-048) | M |
| C7 | `incident-ui` **e2e** | controller with injected clock, incident panel/banner, cursed node flag, Quick Chaos lock, entry points | L |
| C8 | `postmortem` | form, deterministic grade, `MentorAction 'postmortem'` (server parse + prompt + mock + BYOK), grade → progress event | M |

### Recommended order
1. **A0 → A1 → A2** (tokens, runas e componentes base: tudo depois depende disso)
2. **L1 → L2 → L4 → L3** (o pedido do dono: landing e regra de entrada; o palco vivo por último porque a página já funciona com ele estático)
3. **B1 → B1b → B2 → B3 → B3b** (canvas reorganizado; B1/B1b resolvem P1 e P2 de produção)
4. **B6 → B4 → B4b → B5 → B7** (Quadro, veredito, crônicas, copy)
5. **A3 → A4** (nó e arestas)
6. **C1 → C2** (teto de custo; o medidor precisa do `statusSlot` do B1)
7. **C4 → C5** (progressão; o XP do veredito precisa do B4)
8. **C3** (versões/comparar)
9. **C6 → C7 → C8** (incidente; reaproveita a coluna de abas do B2 e as folhas do B3)

Dependências: L2 precisa de A0/A2 (tokens e botões) e do L1; L3 precisa de A1 e A3 (runas e nó) pra não desenhar o palco duas vezes, então pode usar o nó antigo e trocar quando A3 entrar; C2 precisa do B1; C7 no mobile precisa do B3; C4 (caixa de XP) precisa do B4.

## Risks and mitigations

| Risk | Where | Mitigation |
|---|---|---|
| **Tests that depend on visible text** | ~20 client test files assert `textContent` (e.g. sim `Stop`/`Start` in `blueprint-chrome.test.ts`; `e2e/key-vault.spec.ts` uses `getByText('Modo Estudo')`, `getByText('Usar a minha IA')`, `toHaveText('Da sua IA')`) | Re-skin phases **do not change copy**. Copy changes happen in dedicated i18n tasks that update the tests in the same commit. Prefer `data-testid` in new tests. The theme renames ("Grimório", "Presságios") ship as *titles*, while the existing button labels stay until their own task |
| **Tests pinning colour literals / CSS regex** | `svg-edges.test.ts`, `blueprint-canvas.test.ts`, `blueprint-chrome.test.ts` | A0 changes them to reference `SDQ_COLORS`. Warn must stay a distinct token (now `#ff9f43`) |
| **Selectors moved by layout** | timer, settings, findings, palette-fab, undo/redo, session-confirm | Keep every `data-testid`. When an element moves into a menu/sheet, update the e2e/unit test in the same task. Flag-gate the confirm-modal removal (B4/B4b) |
| **AD conflicts** | AD-023 (mobile dock), AD-035/038/039 (drawers/FAB/Quick Chaos), AD-037 (chaos scope), AD-041 (chaos ≠ score) | Write AD amendments: B1b/B2/B3 → "AD-049 coluna de painéis com abas + faixa da simulação + barra de abas no mobile (emenda 023/035/038/039)". Incident = AD-048, explicitly design modes only, one event, ephemeral state, separate grade |
| **Fonts / CSP** | `vercel.json` CSP lists fontshare; Google Fonts already allowed | A0 removes fontshare from the CSP; verify fonts load on the preview deploy (no CSP console errors) |
| **Budget calibration feels arbitrary** | C1 | Reference graph fixtures per quest; cap = 1.2–1.3 × reference cost. The briefing shows the evaluated workload. Start with `soft` on 3 quests and `hard` on 1 |
| **Progress forgery / sync conflicts** | C5 | Server recomputes totals; merge is max/union (property-tested); leaderboard rules untouched |
| **Incident loop performance** | C7 | `evaluateSimulation` per tick (≤ 5 Hz at speed 5) is the same cost as today's canvas tick. Debounce graph diffs. No `findHeadroom` per tick (only at the end) |
| **Vercel Hobby function limit** | C5 adds `api/progress.js` (7 of 12) | Postmortem reuses `/api/mentor` (no new lambda) |
| **Bundle size** | Glyph sprite (~6 KB), 3 font families (Grenze 2 pesos) | Sprite inline once; fonts `display=swap`, only the listed weights |
| **Reduced motion regressions** | packets, level-up glow, drawers | One global rule + explicit check in `svg-edges` (`matchMedia('(prefers-reduced-motion: reduce)')`), with a unit test that stubs `matchMedia` |
| **Landing atrasa quem já joga** | L1 | A regra só mostra a landing pra quem não tem chave, login nem sessão local; `onboardingCompleted=true` conta como "já viu". e2e cobre a segunda visita |
| **e2e existentes esperam o Quadro na raiz** | L1/L2 | Semear `sdq-intro-seen=1` no `storageState` global do Playwright; o spec da landing limpa explicitamente |
| **Palco da landing pesa no primeiro paint** | L3 | Hero de texto primeiro; palco lazy depois do `load`; mesmo motor do jogo, sem dependência nova |
| **Números da landing desatualizam** | L2 | Contagens vêm do código (`listProblems()`, catálogo, `listChaosEvents()`), nunca string fixa; teste que compara com o catálogo |
| **Mudança de posição quebra memória muscular de quem já joga** | B1–B3 | Mudança anunciada uma vez (toast "Os controles da simulação agora ficam embaixo do canvas", fecha e não volta); atalhos de teclado (Ctrl+Z, F pra enquadrar, Espaço pra Simular) documentados no tooltip |

## Definition of done per phase
- Spec in `.specs/features/<slug>/spec.md` with the AC from FEATURES.md copied verbatim
- Gate green; e2e green where marked
- Screens checked at 1280, 1440, 1568, 768 and 390 (Playwright, like `docs/design/tools/review.cjs`), sem rolagem horizontal e com alvos ≥44px no toque
- Detector da ui-humanizer (`python3 -I .../audit.py <arquivos tocados>`) sem tell A novo; B só com motivo escrito
- AA contrast for any new colour pair (`docs/design/tools/contrast.py`)
- STATE.md handoff + new/amended AD rows
