# Systems Grimoire — decisões ativas (ADs)

Cada AD ativa é uma restrição. Uma linha por AD: a regra e onde ela é imposta. O texto completo de cada uma (e o porquê) está em [`history/STATE-ate-AD-127.md`](history/STATE-ate-AD-127.md); comentários de código que citam "STATE" apontam para lá.
Próxima AD: AD-142. Registre aqui (uma linha) e, se precisar de prosa, numa seção `### AD-NNN` em [`STATE.md`](STATE.md).

## Arquitetura e processo

- AD-001 — Monorepo Nx: `client/` e `server/` dependem só de `libs/shared/`; shared não depende de ninguém (`eslint.config.mjs` `@nx/enforce-module-boundaries` + tags `scope:*`; `libs/shared/src/lint/boundaries.lint.test.ts`).
- AD-003 — UI em DOM vanilla, sem framework (`client/src`).
- AD-004 — O desenho é o `ArchitectureGraph` serializável em JSON; salvar, juiz, replay e link usam ele (`libs/shared/src/schema/architecture-graph.ts`).
- AD-010 — Testes: lógica em Vitest; canvas e telas assertam estado via `window.__GAME_STATE__` (`client/src/test-hook.ts`, `e2e/`).
- AD-012 — `main` = produção; não há branches de feature, os commits vão direto em `main` (Vercel Git integration).
- AD-013 — Newbie-friendly é pilar de produto, não polish (julgamento; `docs/NEWBIE-FRIENDLY.md`).
- AD-018 — Canvas = cartões DOM + arestas SVG sobre grade blueprint, pan/zoom no mundo (`client/src/blueprint/`). Sem 3D/WebGL.
- AD-020 — Simulação determinística no cliente; `libs/shared` sem relógio, sorteio, browser nem node (`eslint.config.mjs` regra de pureza; `libs/shared/src/lint/purity.lint.test.ts`).
- AD-024 — Bilíngue PT-BR/EN em UI, missões e juiz; padrão `pt-BR` em `sdq-locale`; jargão fica em inglês (`client/src/i18n/locale.ts`; paridade em `client/src/i18n/t.test.ts`).
- AD-025 — Hobby: Vite estático + funções finas `api/*.js` (auth, cron, judge, mentor, progress, rogue, sessions, share), no máximo 12; KV com fallback `localStorage` (`server/src/vercel/functions-budget.test.ts`).
- AD-026 — Jogar como convidado é livre; gravar no servidor exige sessão Google + apelido único (`server/src/auth`).
- AD-042 — A chave de IA do jogador fica no browser e vai direto ao provedor; o prompt do mentor mora em `libs/shared` (`libs/shared/src/mentor`).
- AD-044 — Rota que responde 500/503 por falha de KV/auth loga uma linha JSON (`route`, `errorName`, `errorMessage`) e nada mais; 4xx não loga (`server/src/observability/route-error-log.test.ts`).
- AD-061 — `/` é a landing pré-renderizada; JS de entrada ≤ 35 KB gzip; o jogo entra por `import()` em `/play` (`scripts/check-landing-budget.mjs` no CI; rotas em `client/src/routing/routes.test.ts`; fatos em `client/src/landing/facts.test.ts`).
- AD-090 — Telemetria custom desligada (`VITE_ANALYTICS_CUSTOM_EVENTS`) até decisão do autor; `track()` tira dados pessoais.

## Motor de simulação

- AD-040 — Simulação por fluxo de requisição (tempo de serviço, filas M/M/c, cache-aside, percentis de latência e disponibilidade por caminho) (`libs/shared/src/simulation`).
- AD-041 — Caos muda o sistema, nunca a nota: o motor deriva a disponibilidade do que o evento faz (`libs/shared/src/resilience`).
- AD-043 — `findHeadroom` acha a carga em que o primeiro nó satura, ignorando caos (`simulation/headroom.test.ts`).
- AD-045 — Uma fonte de carga: `rps` + `readRatio`, toda mudança passa por `applySimulationChange`; slider log 100–1M (`schema/normalize-graph.ts`, `simulation/traffic-scale.ts`).
- AD-046 — `maxRpsPerReplica` é a capacidade literal de uma réplica (hoje derivada de vCPU, AD-080).
- AD-063 — Regras do motor fixadas pelas missões (cache fora = miss, excedente 429 fora do SLI, fan-out, fluxos, conexões WS, write-through × write-around) (`missions/fichas/reference-designs.test.ts`).
- AD-064 — Preços por requisição em `component-profiles.ts`; nenhum LB/Gateway/DNS/CDN acima de 50 % da conta do ótimo (`reference-designs.test.ts`).
- AD-080 — Realismo: retry conserva requisição, Lei de Little em todo nó, hit rate e RPS/réplica são resultado, nada cria capacidade de graça; `normalizeGraph` não migra desenho antigo (`simulation/{littles-law,retry-conservation,cache-hit-rate,capacity-laws}.test.ts`).
- AD-081 — Desastres e maldições com o mecanismo real (zona = ⌈n/3⌉, OOM em serra, corrupção só com backup/PITR, leitura velha como dano próprio) (`libs/shared/src/rogue/effects.ts`).
- AD-082 — Bênçãos com o mecanismo real (contrapressão = 429, disjuntor só serve leitura do cache, autoscaling atrasa uma onda) (`rogue/boon-effects.ts`).
- AD-085 — Disponibilidade de regime vem da redundância: sem réplica nunca chega a 99,9 % (`simulation/steady-state-availability.test.ts`).

## Missões, juiz e progresso

- AD-006 — Dois juízes de IA (rigor × pragmatismo); a nota usa o menor dos dois, combinado com a rubrica (AD-070) (`server/src/judge/dual-judge.test.ts`).
- AD-007 — Requisitos são escolhidos pelo jogador (chips + texto livre), agora como contrato opcional depois do desenho (AD-068, AD-114).
- AD-014 — Trilha linear F1 Encurtador → F2 API que aguenta picos → M1 Chat → M2 Feed → D1 Entregas; F1 é o tutorial guiado.
- AD-015 — Dificuldades `easy`/`medium`/`hard`; catálogo de 5 missões (AD-062).
- AD-016 — Veredito: PASS = nota ≥ 80 e nenhum bloqueador crítico; PARTIAL = ≥ 70 sem bloqueador; senão FAIL; canvas vazio = FAIL sem IA (`libs/shared/src/judge/apply-verdict.ts`).
- AD-017 — Tiers de componentes 1–2 em código (15/27 tipos; o tier 3 de 36 nunca saiu do papel); não há tier GLB (`libs/shared/src/catalog/component-catalog.ts`).
- AD-019 — O grafo julgado inclui réplicas, config tipado, notas de implementação e simulação (AD-028/029/030 ampliam os configs).
- AD-027 — Juiz estrutural primeiro: a rubrica determinística roda antes da IA e a IA não limpa bloqueador estrutural (`server/src/judge/mission-score-regression.test.ts`).
- AD-028 — Configs que importam para escala (cache, CDN/TTL, SQL, MQ, WS, LB) mexem na simulação e na rubrica.
- AD-029 — `accessPattern` e `topologyRole` em SQL/NoSQL; trocar idioma atualiza o canvas.
- AD-030 — Configs profundos por tipo; não dão ponto por existir (sem `detailBonus`, AD-070).
- AD-031 — Carga absoluta em `SimulationSettings`; achados de topologia via `analyzeTopology` (`simulation/analyze-topology.test.ts`).
- AD-032 — Modo Laboratório (`sandbox`, problema `__sandbox__`) sem briefing nem requisitos.
- AD-033 — Mentor sob pedido via `POST /api/mentor` (avaliar, dica, gargalos, melhorar, faltando), mock a partir dos achados; não existe na Entrevista.
- AD-034 — Validade de ligação (`assessConnectionPair` ok/warn/invalid; inválida é bloqueada) e achados sempre ligados.
- AD-036 — Cobertura de requisitos vem do grafo e do motor; a IA só rebaixa, nunca inventa `covered` (`libs/shared/src/judge/requirement-coverage.test.ts`).
- AD-037 — Caos nos modos de design: uma falha por vez, estado só em `__GAME_STATE__`; caos empilhado só no Ultimato (AD-057).
- AD-051 — Teto de custo por missão (`costBudget`): hard = bloqueador, soft = penalidade; a IA não limpa nenhum dos dois (`judge/evaluate-cost-budget.test.ts`).
- AD-052 — Versões do desenho em `localStorage` (≤ 12 por missão) e comparação na mesma carga (`compare/compare-designs.test.ts`).
- AD-053 — XP e conquistas derivam dos melhores registros por funções puras; o servidor funde com max/união e nunca confia em total do cliente (`libs/shared/src/progress`).
- AD-054 — Incidente em relógio de jogo injetado, nota S–D e postmortem por rubrica determinística; o mentor nunca muda a nota (`incident/incident.test.ts`).
- AD-062 — 5 missões v2 com metas por predicado sobre grafo e motor (nunca IA); referências ótimo/ok/ruim fixadas (`missions/fichas/reference-designs.test.ts`).
- AD-066 — Sem Speedrun: modo `interview` de 45 min sem ranking; `GameMode = study | interview | sandbox` (+ `rogue`); `/api/leaderboard*` responde 410.
- AD-067 — Selo único `isSealed` (PASS, nota ≥ 80, objetivo + todas as metas no mesmo envio) para resultado, Quadro, trilha e conquistas (`progress/seal.test.ts`). Ultimato aberto desde o início.
- AD-068 — Requisitos viram contrato com prova determinística e pegadinhas fora de escopo (`contract/requirement-contract.test.ts`).
- AD-069 — Na missão a carga é a da ficha (`lockSimulationToMission`); só no Laboratório ela é livre (`contract/mission-load-facts.test.ts`).
- AD-070 — Juiz com um critério só (`combineJudgeScore`); o que o jogador digita vai em bloco `PLAYER_DATA` que não dá ordens (`judge/combine-score.test.ts`, `server/src/judge/dual-judge.test.ts`).
- AD-084 — Referências e tetos re-medidos depois do passe de realismo (`reference-designs.test.ts`).
- AD-090 — Diagnóstico do dia confere o conserto; armadilhas das fichas têm predicado; o Arquivo saiu do Quadro.
- AD-114 — Prática abre no canvas; planejar é bônus que só soma (`max(design, 75 % design + 25 % contrato)`); Entrevista mantém a ordem clássica.
- AD-116 — Runas se desbloqueiam pela trilha (`missions/rune-unlocks.test.ts`); vida nos nós (`nodeHealth`); dano flutuante só com movimento.
- AD-117 — D1 tem o chefe Black Friday, apresentação sobre o mesmo motor; nota, metas e selo não mudam (`missions/boss.test.ts`).
- AD-119 — Selar abre a tela de vitória com espólio derivado do progresso, sem economia nova (`progress/victory-loot.test.ts`).
- AD-120 — A home `/play` mostra a horda contra um desenho real; motor fora do quadro de animação (`missions/horde-showcase.test.ts`).
- AD-124 — Veredito e vitória mostram o mesmo XP (`progress/submission-xp.test.ts`).
- AD-129 — Juiz v2: nas 5 missões a nota estrutural é 75 % metas (passo 1, passo-chave 2, objetivo 2) + 25 % checklist de tipos; meta-chave aberta e BOTTLENECK na carga da missão são bloqueadores, meta aberta limita a 79 e objetivo aberto a 75; tipo de cartão faltando vira major. Resultado leva `judgeVersion: 2` (mostrado no veredito); notas antigas ficam como estão. Resumo nunca diz "atende" com meta aberta (`judge/mission-goals.test.ts`, `server/src/judge/judge-v2.test.ts`).
- AD-130 — Regras novas no juiz e no motor: `UNREACHABLE` (major), `NO_SINK` e `WRITE_TO_READ_REPLICA` (bloqueadores); escrita só em réplica falha no motor e cliente sem saída dá disponibilidade 0 e folga 0; SPOF conta fator de replicação; `MISSING_MQ` só com banco pressionado; antipadrões por caminho (`requiredPath`/`forbiddenPath`, via `reach`/`via`/`edge`); durabilidade do D1 vale para `kafka`; F1 ganha teto soft de $4.500 com até 30 pontos de penalidade (`judge/judge-rules-v2.test.ts`).
- AD-131 — Golden set do juiz: 46 desenhos rotulados (8–11 por missão: referências, os 21 adversariais da auditoria e variações quase ótimas) com veredito, faixa, selo e achados obrigatórios; `npm run eval:judge` imprime a matriz e falha abaixo de `golden/baseline.json` (catraca, entra no gate pelo teste); `--llm --runs N` e o workflow manual `eval-judge-llm.yml` medem a IA real com o secret `LLM_API_KEY` (`judge/golden/golden.test.ts`).
- AD-132 — IA calibrada: uma chamada só (regras em `system`, dados em `user`), temperatura 0 e seed (provedor que recusa recebe de novo sem eles), rubrica ancorada no custo do ótimo e no teto da missão, 1 exemplo ótimo + 1 ruim; resposta validada (cada item cita id de nó/aresta e evidência, senão é descartado), fora do schema cai no determinístico; a IA não cria bloqueador e só mexe na nota −15..+5, sem passar do teto das metas (`server/src/judge/ai-calibrated.test.ts`).
- AD-133 — Todo achado do motor e toda regra das fichas têm título, porquê com número e conserto em PT e EN (`judge/finding-texts.ts`); peça faltante diz para que serve; nenhum item mostra id de regra nem jargão interno (`judge/finding-texts.test.ts`).
- AD-134 — D1 justo: "Cobrar uma vez só" (`pay-once`) é meta-chave; bloqueador de meta (meta-chave aberta ou BOTTLENECK na carga) limita a nota a 69, então FAIL nunca parece quase Parcial; caso 21 do golden sai FAIL (`judge/mission-goals.test.ts`).
- AD-138 — Runa Outbox Relay (CDC) (`outbox_relay`, mensageria rara, tier 2, desbloqueia na D1): lê o banco fora do caminho síncrono, então broker parado vira atraso no relay e não erro; cada evento soma 50 % de escrita no banco de origem (linha de saída), polling soma 1 leitura por evento, move 60 % e atrasa meio intervalo (500 ms de fábrica, 50 ms–60 s), log ~0,1 s; US$ 45 por réplica, 5.000 eventos/s. Ligações: só SQL/NoSQL → relay → fila/Event Log/Pub/Sub (e observabilidade); banco → fila direto avisa. Achado `DUAL_WRITE` (minor): serviço ou worker com escrita que grava num banco e publica numa fila ele mesmo; entra nos códigos do juiz sem tirar ponto, e só onde a runa já está aberta (`runeAvailableIn`: D1, Laboratório ou sem problema; nunca antes da D1 nem nos arquivados). A D1 ótima publica pelo relay (2 réplicas, US$ 16.372 de US$ 20.000, PASS 100 com selo) e a armadilha de dual write da D1 dispara com `DUAL_WRITE`; quem joga as ~25 mil posições/s no banco lido pelo relay paga outbox e relay (golden `d1/posicoes-no-sql` 59 → 58 com `COST_OVER_BUDGET`, deliberado). Consumidor fora do ar drena 0 (antes saía NaN) (`simulation/outbox-relay.test.ts`, `simulation/dual-write.test.ts`, `validation/connection-pair.test.ts`, `missions/pitfalls.test.ts`, golden `d1/dual-write-sem-relay` e `d1/dual-write-relay-de-enfeite`).
- AD-139 — Circuit breaker é opção do API Gateway (`circuitBreaker`, ausente = desligado, sem migração; `normalizeGraph` só guarda `true`): ligado, o motor usa no máximo 1 retry dentro de 10 % de orçamento (`withBreakerRetryLimits`, a mesma função da relíquia Disjuntor), então um serviço lento recebe até 1,1× a carga em vez de 3–4×. O Ultimato ignora a opção com `withoutGatewayBreaker` na onda (`waveGraph`) e na prévia ao vivo (canvas, métricas, achados e Inspetor em `phase-navigation`): ondas, bênçãos e recompensas do ruleset `v3` ficam iguais (AD-083), lá só a relíquia e a bênção fazem isso, e o campo aparece desabilitado com a dica da relíquia. Na F2 a armadilha de retentativa não dispara com o breaker em todos os gateways; metas, bônus, referências e notas não mudam (golden `f2/retry-alto-com-breaker`) (`simulation/circuit-breaker.test.ts`, `rogue/wave.test.ts`, `missions/pitfalls.test.ts`, `client/src/blueprint/config-popover.test.ts`, `client/src/blueprint/blueprint-canvas.test.ts`, `client/src/rogue/rogue-session.test.ts`).
- AD-140 — Na F2, o bônus "Sem tempestade de retentativas" (`no-storm`) e a armadilha de retentativa usam o mesmo predicado `retryStormGuarded` (todo Gateway com até 2 retries ou todo Gateway com o Circuit breaker ligado): retry alto com breaker em todos os gateways ganha o bônus, e o bônus vale exatamente quando a armadilha não dispara; sem Gateway não há bônus nem armadilha. O predicado fica em `fichas/kit.ts` e a D1 usa o mesmo no bônus "Gateway na borda sem tempestade" (`edge-gateway`, `missions/d1-edge-gateway-bonus.test.ts`), sem mudança no golden. Revoga o "bônus não muda" da AD-139; só o golden `f2/retry-alto-com-breaker` ganha o bônus, notas, vereditos e selos iguais (`missions/f2-no-storm-bonus.test.ts`, `missions/pitfalls.test.ts`).
- AD-141 — Fila que acumula não é gargalo: fila (papel `queue`, inclui o Outbox Relay) abaixo da própria capacidade cujo lag cresce porque uma peça que ela alimenta está acima da capacidade ou fora do ar fica `warn` e entra em `SimulationEvaluation.backingUp`; o cartão mostra "Acumulando · lag Xs" / "Backing up · lag Xs" (sem borda vermelha) e o selo "Gargalo" fica no consumidor. Ela não gera `BOTTLENECK` nem `QUEUE_BACKLOG`; fila acima da própria capacidade continua `hot`/Gargalo. O Ultimato (`rogue/offer.ts` `assess`, que alimenta maldições e bênçãos) lê os achados por `legacyFindings`, que trata a fila de `backingUp` como antes (BOTTLENECK), para o ruleset `v3` dar as mesmas mãos (AD-083; `rogue/offer-legacy-bottleneck.test.ts`). Golden sem mudança (`simulation/queue-backing-up.test.ts`, `client/src/blueprint/blueprint-canvas.test.ts`).
- AD-142 — Idempotência é opção de App Server, Microservice e Worker (`idempotency`, ausente = desligado, sem migração; `normalizeGraph` só guarda `true`; o API Gateway não tem a opção porque a chave é conferida onde a escrita acontece). O motor conta cópias de cada escrita até o banco (`simulation/idempotency.ts`, `SimulationEvaluation.duplicateWritePct`/`duplicateWrites`): Gateway com retry manda `attemptsPerRequest` cópias da escrita (sem a tolerância de 0,1 % da capacidade), fila at-least-once ou exactly-once reentrega ao consumidor 1 − disponibilidade da instância (0,5 % no Worker) mais o erro do caos, at-most-once não reentrega; quem tem a opção junta as cópias numa escrita e paga 1 leitura da chave por escrita no banco (carga e latência de escrita). Achado `DUPLICATE_WRITES` (minor, sem tirar ponto) só onde o problema pede exatamente uma vez (tag `idempotency`: D1 e `stripe-payments`) e no Laboratório; F1–M2, Ultimato (o cliente passa sem problema) e mentor sem contexto não veem. D1 `pay-once`: o Worker que grava o livro não pode repetir escrita (`metric duplicateWritePct on worker ≤ 0`); a DLQ deixou de ser prova e segue no follow-up de pagamento fora do ar; a armadilha de cobrar sem chave dispara com o achado. A D1 ótima liga a opção na atribuição e no Worker de pagamento (US$ 16.372 de US$ 20.000, PASS 100 com selo); golden ganha `d1/sem-idempotencia-com-retry` (FAIL 69) e `d1/idempotencia-so-no-pagamento` (PASS 100), os 46 antigos sem mudança. O Ultimato descarta a opção na onda e na prévia (`withoutIdempotency`), campo desabilitado; `rogue-sim` igual (`simulation/idempotency.test.ts`, `missions/d1-pay-once.test.ts`, `rogue/wave.test.ts`, `client/src/blueprint/config-popover.test.ts`, `client/src/rogue/rogue-session.test.ts`).

## Ultimato

- AD-057 — Caos empilhado só no Ultimato; domínio em `libs/shared/src/rogue`.
- AD-058 — Ranking por replay: o servidor reexecuta o log e ignora `score` do cliente; 401/413/422/429/503 (`server/src/rogue/http.test.ts`, `rogue/replay.test.ts`).
- AD-059 — Bênçãos: só no fim das rodadas 3/5/7/9, ganho medido na próxima onda (`rogue/boon-offer.ts`).
- AD-065 — Telas do Ultimato nunca tocam o reducer; só `client/src/rogue/rogue-controller.ts`; tudo atrás de `VITE_ULTIMATUM_ENABLED`.
- AD-083 — Ruleset `v3` é o único (o `v2` saiu na AD-110 sem compat); depois do lançamento, mudança que mexe em onda exige ruleset novo (`libs/shared/src/rogue/rules.ts`).
- AD-110 — Onda ao vivo: consertos no segundo de jogo entram no log; velocidade e pausa nunca entram (`libs/shared/src/rogue/live-wave.test.ts`).
- AD-111 — Botão único de tempo (Iniciar onda / Acelerar / Velocidade normal) e pausa separada; atalhos V e P.
- AD-112 — Editar durante a onda; posição, nome e notas não contam como conserto.
- AD-113 — Balanceamento da onda medido pelos bots (`scripts/rogue-sim.ts` → `docs/design/ROGUE-BALANCE.md`).

## Interface, efeitos e telas

- AD-047 — Tokens `--g-*` do Grimório, fontes Google, uma cor por categoria derivada de `CATEGORY_RARITY`.
- AD-048 — Canvas em slots: nada persistente flutua sobre o desenho (sem pilha de FABs); painéis em abas.
- AD-049 — Entrada: landing só sem `sdq-intro-seen`; números da landing vêm do motor, nunca digitados.
- AD-050 — Resultado é tela cheia com salvar embutido, não modal.
- AD-055 — Zoom semântico abaixo de 60 %; aba Componente só com seleção.
- AD-056 — Canvas v2 "mundo em cima, mão embaixo" (`docs/design/CANVAS-V2.md`).
- AD-060 — Celular: em pé mão embaixo, deitado mão nas laterais; 0 rolagem horizontal, 0 alvo < 44 px, 0 texto < 12 px; girar sem recarregar (`e2e/mobile.spec.ts`).
- AD-071 — Código de jogo nunca desenha efeito: publica no fx-bus e o `EffectsDirector` toca; mesma informação com movimento reduzido (`client/src/vfx/effects-director.test.ts`).
- AD-100 — Uma ficha de runa por tipo, PT e EN com a mesma estrutura, números vindos do motor; o glossário não é redefinido (`client/src/runes/sheets.test.ts`, `client/src/runes/terms.test.ts`).
- AD-115, AD-118, AD-121, AD-122, AD-123 — Acertos de celular/produção; os limites viram e2e (`e2e/canvas-overlays.mobile.spec.ts`, `boss.mobile`, `home-arena.mobile`, `victory.mobile`) e `percentText` junta número e % (`libs/shared/src/i18n/percent.test.ts`). AD-122 também criou `npm run gate` com typecheck.
- AD-125 — Link curto `/d/<slug>` com prévia PNG; `parseSharePublish` valida tudo; desenho ≤ 64 KB (`share/shared-design.test.ts`, `server/src/vercel/api-share.test.ts`).
- AD-126 — Notas no canvas nunca entram no grafo; simulação e juiz só veem o grafo (`share/canvas-notes.test.ts`).
- AD-127 — Convite "me segue no X" no máximo uma vez por dia, nunca depois de seguir, nunca por cima de outro diálogo (`client/src/follow-x/follow-x.test.ts`, `e2e/follow-x.spec.ts`).
- AD-128 — Nome da peça no cartão: até 2 linhas equilibradas (perto e longe), quebra só entre palavras (sem `overflow-wrap: anywhere` nem hifenização; palavra que não cabe sozinha desce a fonte por três degraus, o último `clip` com tamanho próprio — 13/16/12 px perto/longe/toque — e, se nem nele couber, vira uma linha com reticências e a dica, nunca quebra no meio; vale no canvas e no link), `(complemento)` no fim vira subtítulo só na apresentação, fonte desce um degrau antes de cortar (medida só quando texto/zoom/largura mudam; largura fracionária, sem folga de 1 px: `textOverflows`), nome inteiro na dica, no Inspetor e no leitor de tela; campo Nome no Inspetor avisa a partir de 32 caracteres sem bloquear (`client/src/blueprint/label-parts.test.ts`, `client/src/blueprint/node-card.test.ts`, `e2e/node-names.spec.ts`, inclusive 12 peças enquadradas em 1600×900 dpr 2 e o link de 12 peças do url-shortener).
- AD-135 — Veredito do link: `POST /api/share` calcula no servidor a parte determinística do juiz v2 (sem IA, sem contrato) e grava ao lado do desenho `verdict` (`judgeVersion`, `kind`, nota/selo/status só em missão, contagem de graves e avisos, 3 achados mais graves com `code` e `nodeIds`, `at`); o Laboratório não tem nota e soma os achados graves/avisos do motor na carga do próprio desenho; o cliente nunca manda nota (campo ignorado); link sem `verdict` calcula no GET, sem regravar; o veredito não entra na impressão digital nem no teto de 64 KB. Página `/play?d=`: bloco "Juiz v2" abaixo dos números com os textos da AD-133, recolhido numa linha no celular, tocar no achado destaca as peças; a UI do link segue o idioma de quem vê (`sdq-locale` → `navigator.language`, sem gravar), metas e og.png no do autor (`libs/shared/src/share/share-verdict.test.ts`, `server/src/vercel/api-share.test.ts`, `client/src/share/shared-verdict.test.ts`, `client/src/follow-x/follow-x-locale.test.ts`).
- AD-136 — Marcadores das notas são post-its (papel pergaminho-amarelo apagado, canto dobrado, inclinação ±3° fixa pelo id, sombra discreta, número pequeno da ordem do tour) no link, no cartão da nota e no leitor do tour; alvo de 46 px, foco visível, `prefers-reduced-motion` sem transição; enquadramento e oclusão da AD-126 iguais (`client/src/blueprint/canvas-notes.test.ts`).
- AD-137 — Marcador da nota se adapta ao zoom: post-it numerado (AD-136) quando o menor vão entre cartões na tela comporta (entra em ≥ 50 px, sai abaixo de 42 px: histerese); abaixo disso vira ponto de 11 px cor de post-it, sem número, fora do canto de cima à direita da peça (aresta: no ponto médio; solta: na posição dela), nunca sobre o nome. O botão segue com 46 px mas fica abaixo dos cartões (o toque no cartão é do cartão) e o toque no vão vai para o ponto mais perto; Tab na ordem do tour; troca com fade, sem transição em `prefers-reduced-motion`. Vale onde há marcador (canvas travado: link); o modelo de notas não muda (`client/src/blueprint/note-marker-mode.test.ts`, `client/src/blueprint/canvas-notes.test.ts`, `e2e/share-notes-frame.spec.ts`).

## Fora do índice (superseded)

AD-002, AD-008, AD-009 → AD-018 · AD-005 → AD-066 · AD-011 → AD-024 · AD-021 → AD-026 · AD-022 → AD-025 · AD-023, AD-035, AD-038, AD-039 → AD-048 e AD-060 (FABs, gaveta e Quick Chaos fixo saíram do canvas) · tiers de tráfego 1–5 da AD-040 → AD-045 · ruleset `v2` da AD-057/AD-083 → `v3` da AD-110. Números AD-072..079, AD-086..089, AD-091..099, AD-101..109 não foram usados.
