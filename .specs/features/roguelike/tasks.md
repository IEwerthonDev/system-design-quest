# Ultimato (modo roguelike) — Tasks

## Protocolo de execução (obrigatório)

Execute com a skill `tlc-spec-driven` (fluxo Execute + Critical Rules). Uma task = um commit atômico, com o gate verde antes do commit. Testes derivam dos critérios de aceite (RG-xx da spec), nunca da implementação.

**Spec:** `.specs/features/roguelike/spec.md` · **Design:** `.specs/features/roguelike/design.md`
**Branch:** `feature/roguelike` (domínio e servidor, T1–T14 e T24–T28, já na `main`) e `feature/ultimato-ui` (cliente) · **Status:** cliente T12, T15–T23, T29 e T30 feitos; falta o Verify independente do T23

## Matriz de testes

| Camada | Tipo | Expectativa | Onde | Comando |
| ------ | ---- | ----------- | ---- | ------- |
| Motor (compose, effects, costByNode) | unit | regressão byte-igual dos modos atuais + casos novos | `libs/shared/src/{resilience,simulation}/*.test.ts` | `npx nx test shared` |
| Domínio rogue | unit + propriedade | 1:1 com RG-03..RG-08; propriedade com sementes fixas | `libs/shared/src/rogue/*.test.ts` | `npx nx test shared` |
| Servidor | unit | RG-09 com KV mockado | `server/src/rogue/*.test.ts`, `server/src/vercel/api-rogue.test.ts` | `npx nx test server` |
| Cliente | unit (jsdom) | `__GAME_STATE__.rogue`, testids, i18n | `client/src/{rogue,ui}/*.test.ts` | `npx nx test client` |
| e2e (opcional) | Playwright | corrida curta com `__SDQ_E2E__` | `e2e/rogue.spec.ts` | `npx playwright test e2e/rogue.spec.ts` |

## Gates

| Nível | Quando | Comando |
| ----- | ------ | ------- |
| Rápido | depois de cada task de shared | `npx nx test shared --skip-nx-cache` |
| Rápido | depois de cada task de client/server | `npx nx test client --skip-nx-cache` / `npx nx test server --skip-nx-cache` |
| Completo | fim de fase e Verify | `nx run-many -t lint test --skip-nx-cache` |

---

## Plano

```
Fase 1 · Motor         T1 → T2 → T3
Fase 2 · Domínio       T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11
Fase 3 · Balanceamento T12
Fase 4 · Servidor      T13 → T14
Fase 5 · Cliente       T15 → T16 → T17 → T18 → T19 → T20 → T21
Fase 6 · Fechamento    T22 → T23
Fase 7 · Bênçãos       T24 → T25 → T26 → T27 → T28 → T29 → T30
```

T12 bloqueia a Fase 5 só no que é número (o ruleset pode mudar de valor sem mudar código).
A Fase 7 depende de T7–T10 (efeitos, onda, gerador, reducer) e de T18–T19 (HUD e tela 1 de 3). Pode entrar antes da publicação do ruleset v1; T27 roda junto com T12 se T12 ainda não fechou.

---

## Fase 1 · Motor (aditivo)

### T1 · `composeChaosEffects` e `scaleChaosEffects`
**Arquivos:** `libs/shared/src/resilience/chaos-modifiers.ts` (+test)
**Aceite:**
- [ ] compor `[]` devolve efeitos neutros; compor `[a]` devolve `a`.
- [ ] capacidade 0,5 × 0,5 = 0,25 no mesmo nó; erro 0,2 e 0,2 → 0,36; RTT soma; perda `1 − Π(1 − p)`; `hitRateOverride` = mínimo; `regionOutage` = OU.
- [ ] `scaleChaosEffects(fx, 1)` é identidade; `k = 0,5` em cap 0 → 0,5; capacidade nunca < 0.
- [ ] Composição é comutativa nos campos numéricos (teste com pares do catálogo).

### T2 · `evaluateSimulation` aceita efeitos resolvidos
**Arquivos:** `libs/shared/src/simulation/evaluate-simulation.ts` (+test)
**Aceite:**
- [ ] `evaluateSimulation(g, ctx)` e `evaluateSimulation(g, resolveChaosEffects(g, ctx))` dão o mesmo resultado para os 18 eventos em 3 fixtures.
- [ ] Todos os testes de `realistic-simulation`, `chaos-realism` e `incident` passam sem mudar snapshot.

### T3 · `costByNode`
**Arquivos:** `evaluate-simulation.ts` (+test)
**Aceite:**
- [ ] `Σ costByNode` arredondado = `monthlyCostUsd` (tolerância de $1 pelo arredondamento) em 5 fixtures.
- [ ] O campo é novo e opcional para leitores antigos (compare-designs, budget) sem mudança de resultado.

## Fase 2 · Domínio (`libs/shared/src/rogue`)

### T4 · Ruleset, RNG e semente diária
**Arquivos:** `rogue/rules.ts`, `rogue/rng.ts`, `rogue/daily.ts` (+tests)
**Aceite:**
- [ ] `rps(r)` = 1.000, 1.450, 2.100, 3.050 … arredondado a 50; `capUsd(r, bônus)` conforme spec §5.1.
- [ ] `stream(seed, 'offer', 3)` gera a mesma sequência em duas chamadas e sequências diferentes para nomes diferentes.
- [ ] `dailySeed('2026-12-05')` é estável (snapshot) e muda no dia seguinte (RG-01.4).
- [ ] Semente fora de uint32 é rejeitada por `parseSeed` (RG-01.3).

### T5 · DSL de pré-requisito
**Arquivos:** `rogue/prereq.ts` (+test)
**Aceite:**
- [ ] `matches` cobre `has`, `onPath` (leitura/escrita), `downstreamOf`, `config`, `workload`, `round`, `purseUseMin`, `all/any/not` com fixtures pequenas.
- [ ] `onPath({type:'cache_redis'}, 'read')` é falso para um cache sem aresta vinda do caminho de leitura.
- [ ] `describePrereq` gera PT e EN para todo o catálogo (snapshot) — base do RG-07.3.

### T6 · Catálogos de maldições e relíquias
**Arquivos:** `rogue/curses.ts`, `rogue/relics.ts` (+test)
**Aceite:**
- [ ] 32 maldições e 16 relíquias com ids únicos, família, raridade, perigo 1–5, `maxTier`, textos PT/EN não vazios.
- [ ] Toda maldição com `scope: 'targeted'` tem `targetSel` contido na âncora (teste sobre fixtures).
- [ ] Toda lacuna (`gap`) tem `mitigation` definida.

### T7 · Efeitos (camada anticorrupção)
**Arquivos:** `rogue/effects.ts` (+test)
**Aceite (uma linha por grupo, fixture medida no motor):**
- [ ] `cache_stampede` zera o hit rate **só** do cache alvo; um CDN no mesmo desenho mantém o dele.
- [ ] `healthcheck_off` + `crash_compute` com 3 réplicas dá erro `1/3` no alvo (sinergia).
- [ ] `poison_message` com `dlq: true` usa a mitigação (erro 0,5 %).
- [ ] `replica_lag` reduz a capacidade de leitura do SQL com fator 3 para 1/3.
- [ ] Transforms nunca mudam o grafo de entrada (deep-equal antes/depois).
- [ ] Cada relíquia tem um teste do efeito descrito no catálogo (RG-08.3).

### T8 · `runWave`
**Arquivos:** `rogue/wave.ts`, `rogue/score.ts` (+tests)
**Aceite (RG-03):**
- [ ] Mesma entrada → resultado igual (snapshot).
- [ ] Persistente afeta todos os segmentos; golpe só [início, início + 20).
- [ ] Desenho inicial, rodada 1, sem maldição → `clean`.
- [ ] Desenho inicial, rodada 4 → `wounded`, gargalo SQL, `p99BreachS = 60`.
- [ ] Dano e pontos batem com as fórmulas da spec §5.5/5.6 numa tabela de casos.
- [ ] Custo acima do teto fere e tira o bônus `E`.
- [ ] Arquivo de teste < 1 s.

### T9 · `generateOffer`
**Arquivos:** `rogue/offer.ts` (+test)
**Aceite (RG-04, RG-08.1):**
- [ ] Propriedade: 500 grafos sorteados (semente fixa) → nenhuma carta com âncora falsa.
- [ ] Sem Cache (Redis) e sem CDN → sem família Cache e borda; sem SQL com fator ≥ 2 → sem `replica_lag`/`primary_failover`.
- [ ] Famílias distintas, ≥ 1 perigo ≤ 2, ≤ 1 perigo ≥ 4 (propriedade).
- [ ] Mesma semente + mesmo grafo → mesma mão; recusada 2× → peso 25 % (teste com pesos expostos).
- [ ] Ativa reaparece como grau seguinte; grau III some.
- [ ] Sempre 3 cartas (grafo mínimo usa universais).
- [ ] Runa só com tipo bloqueado; Restauração não aparece com integridade cheia.
- [ ] `preview` igual ao `runWave` da próxima rodada com a candidata.

### T10 · Agregado e reducer
**Arquivos:** `rogue/run.ts` (+test)
**Aceite (RG-01.2, RG-05, RG-06, invariantes I1–I7):**
- [ ] `initialRun` com desenho inicial e 6 tipos.
- [ ] `seal` com tipo bloqueado → `LOCKED_COMPONENT`; quebrando âncora → `BOUND_ANCHOR_BROKEN`.
- [ ] `choose` com `offered` diferente da mão → `OFFER_MISMATCH`.
- [ ] `cashout` no Selo → `result: 'cashout'`, `finalScore = spoils`.
- [ ] Integridade 0 → `broken`, `floor(spoils × 0,25)`; rodada 10 → `victory`, `floor(spoils × 1,5)`.
- [ ] Depois de `ended`, qualquer comando → `RUN_ENDED`.
- [ ] Eventos de domínio emitidos na ordem do design §2.5.

### T11 · Replay
**Arquivos:** `rogue/replay.ts` (+test), `libs/shared/src/index.ts`
**Aceite:**
- [ ] Log gravado de uma corrida de fixture → mesma pontuação do reducer no cliente.
- [ ] Log com > 10 `seal`, > 40 comandos ou grafo fora do limite → rejeição com código.
- [ ] `RUN_NOT_ENDED` para log incompleto.

## Fase 3 · Balanceamento

### T12 · Bots e relatório de balanceamento
**Arquivos:** `scripts/rogue-sim.ts`, `docs/design/ROGUE-BALANCE.md` (gerado)
**Aceite:**
- [x] Bots `idle`, `greedy`, `cache-first`, `textbook` rodam 200 sementes cada em < 60 s localmente.
- [x] Relatório com rodada da quebra, rodada do saque, pick rate e dano médio por maldição.
- [ ] Metas do design §7.2 verificadas; o que falhar vira ajuste no ruleset (`v1` ainda não publicado) com o número antigo e o novo no relatório. *Verificadas: as 4 metas falham (o `idle` chega à R6 em 65 de 200 sementes, o `greedy` vence 65 %, o `textbook` 56 %, e um caso isolado de 48 de dano no grau I); o relatório trouxe o teto atual e dois candidatos. Sessão 11: o usuário escolheu `300 + 0,35 × rps` e o `v2` mudou no lugar (o modo nunca foi jogado no ar); agora o `greedy` vence 29 %, o `textbook` 24 % (cumpre), o `idle` ainda chega à R6 em 65 sementes e o pior caso de grau I subiu para 60.*

## Fase 4 · Servidor

### T13 · Serviço e store do Ultimato
**Arquivos:** `server/src/rogue/{service,store,kv-store}.ts` (+tests)
**Aceite (RG-09):**
- [ ] Log válido → grava a pontuação do replay, ignora `clientScore`.
- [ ] Diária: primeira corrida terminada do usuário é oficial; a segunda volta `official: false`.
- [ ] Ordenação: pontuação ↓, rodadas Feridas ↑, `createdAt` ↑; até 50.
- [ ] Contadores `stats:rogue:*` incrementados.

### T14 · Rota serverless `api/rogue.js`
**Arquivos:** `server/src/vercel/api-rogue.ts` (+test), `server/src/routes/rogue.ts` (Fastify), `scripts/vercel-build.sh`, `api/rogue.js` (placeholder), `vercel.json` (rewrite `/api/rogue/:board` se necessário)
**Aceite:**
- [ ] 401 sem cookie; 413 > 256 KB; 422 com `code`; 429 no rate limit; 503 + uma linha AD-044 em falha de KV.
- [ ] `GET` diário e por semente.
- [ ] Data diária fora de hoje UTC (+1 h) → 422 `DAILY_EXPIRED`.

## Fase 5 · Cliente

### T15 · `GameMode 'rogue'` e controller
**Arquivos:** `client/src/rogue/rogue-controller.ts`, `rogue-storage.ts` (+tests), `client/src/test-hook.ts`
**Aceite:**
- [x] Corrida em andamento sobrevive a recarregar a página (log em `sdq-rogue-run`).
- [x] `__GAME_STATE__.rogue` reflete o reducer (round, status, integrity, spoils, curses, offer, result).
- [x] Speedrun não tem entrada nem caminho de código para `rogue` (guarda).

### T16 · Entrada no Quadro e link de semente
**Arquivos:** `client/src/ui/problem-library.ts`, roteamento de `?ultimato=` (+tests)
**Aceite (RG-01):**
- [x] Cartão "Ultimato" com "Jogar o do dia" e "Semente livre".
- [x] `?ultimato=123` inicia corrida livre; inválido mostra erro.

### T17 · Grimório restrito e Juramento no canvas
**Arquivos:** `client/src/ui/palette.ts`, `client/src/blueprint/*` (delete guard) (+tests)
**Aceite (RG-02, RG-05.1–2):**
- [x] Tipos bloqueados com cadeado e texto; arrastar, tocar e teclado recusam.
- [x] Apagar a última âncora é recusado com a mensagem da maldição; `rogue_blocked_delete` emitido.

### T18 · HUD e aba Ultimato
**Arquivos:** `client/src/ui/rogue-hud.ts`, `rogue-panel.ts`, `session-header.ts`, `canvas-layout.ts` (+tests)
**Aceite:**
- [x] HUD com rodada, Integridade (`role="meter"`), custo/teto (budget-purse), Espólio, próxima carga, chips das maldições.
- [x] "Iniciar onda" é a ação principal; Submeter e Mentor não aparecem.
- [x] Aba Ultimato mostra a previsão "sem mudanças, esta onda: …" atualizada com debounce.
- [x] Layout ≤ 900 px usa a barra inferior do AD-048 (Iniciar onda no lugar de Submeter).

### T19 · Onda e Encruzilhada
**Arquivos:** `client/src/ui/rogue-wave.ts`, `rogue-crossroads.ts` (+tests)
**Aceite (RG-12):**
- [x] Faixa da onda com segmentos e resultado; movimento reduzido mostra o resultado direto.
- [x] 3 cartas num `radiogroup` (nome = maldição, descrição = impacto + recompensa); setas navegam; "Sacar e encerrar" sempre alcançável.
- [x] Mobile 390 px: lista vertical, ação fixa embaixo, alvos ≥ 44 px.
- [x] Raridade e perigo com palavra + ícone, não só cor.

### T20 · Catálogo (Códex)
**Arquivos:** `client/src/ui/rogue-codex.ts` (+test)
**Aceite (RG-07):**
- [x] Lista completa com filtro por família e por estado ("Pode aparecer", "Bloqueada", "Ativa").
- [x] Estados recalculados quando o grafo muda; texto do pré-requisito vem de `describePrereq`.

### T21 · Fim de corrida, ranking e XP
**Arquivos:** `client/src/ui/rogue-end.ts`, `client/src/rogue/rogue-api.ts`, `libs/shared/src/progress/*`, `client/src/ui/xp-box.ts` (+tests)
**Aceite (RG-06.4, RG-09 no cliente, RG-10):**
- [x] Tela final com pontuação provisória e depois a do servidor; erro de rede mantém a provisória com "não verificada".
- [x] `ProgressEvent { kind: 'rogue' }` uma vez; XP pela fórmula; conquistas novas.
- [x] `mergeProgress` e `sanitizeProgress` com o bloco `rogue` (propriedade comutativa/idempotente mantida).

## Fase 6 · Fechamento

### T22 · i18n, telemetria e acessibilidade
**Aceite (RG-11):**
- [x] Paridade de chaves EN/PT no teste de i18n.
- [x] Eventos `rogue_*` com as propriedades do design §8, sem semente de corrida livre.
- [x] Revisão de teclado: corrida inteira jogável sem mouse.

### T23 · STATE.md e documentação
**Aceite:**
- [x] AD-057 e AD-058 adicionadas ao `.specs/STATE.md`.
- [x] README ("O que diferencia o SDQ") cita o Ultimato.
- [ ] Gate completo verde e Verify por sub-agente independente. *Gate verde; Verify pendente.*

## Fase 7 · Bênçãos (design.md §13, spec §5.8, RG-13 a RG-15)

### T24 · Catálogo de Bênçãos e predicados de estado
**Arquivos:** `rogue/boons.ts`, `rogue/prereq.ts` (+tests)
**Aceite:**
- [ ] 21 Bênçãos com ids únicos, família (7), raridade, duração, `useful`, textos e lições PT/EN não vazios.
- [ ] Predicados `curseActive`, `curseNot`, `relicNot`, `integrityBelow`, `lockedTypeForFinding`, `nextOfferHasDangerMin` com fixtures pequenas.
- [ ] `describePrereq` cobre o catálogo de Bênçãos nos dois idiomas (snapshot).
- [ ] Relíquia `edge_blessing` renomeada para `edge_amulet` ("Amuleto da borda"), sem outra mudança.

### T25 · Efeitos das Bênçãos
**Arquivos:** `rogue/effects.ts` (+test)
**Aceite (RG-15.1):**
- [ ] Um teste por Bênção com efeito na onda (Café, Pré-escala, Autoscaling, Contrapressão, Índice certeiro, Cache quente, Feature flag, Canary, Circuit breaker, Runbook, Post-mortem, Pair programming, Staff de plantão), medido no motor.
- [ ] `capacityMultiplierByNode > 1` funciona no `evaluateSimulation` (a relíquia Anel de autoscaling já depende disso); teste explícito.
- [ ] Teto ×1,45 por nó só das Bênçãos e piso ×0,80 na carga.
- [ ] Rollback, Dark mode, Créditos de nuvem e Sexta sem deploy aplicados no `wave.ts`/gerador, com teste.
- [ ] Transforms nunca mudam o grafo de entrada (deep-equal).

### T26 · `rollBoon` e `generateBoonOffer`
**Arquivos:** `rogue/boon-offer.ts` (+test)
**Aceite (RG-13, RG-14):**
- [ ] Rodadas elegíveis, chance 35/55 %, garantia na rodada 5, máximo 3 (propriedade com 200 sementes).
- [ ] Propriedade com 500 grafos: pré-requisito verdadeiro, nenhuma carta inútil, famílias distintas, ≤ 1 lendária, nenhuma lendária antes da rodada 5.
- [ ] Fixture do design.md §13.8: Feature flag vira Limpa, Staff mira o Postgres, Cache quente fica fora.
- [ ] Governador: `picoBase / picoCom ≤ 1,45` e intensidade 100/75/50 correta.
- [ ] Mesma semente + mesmo grafo + mesmo estado → mesma mão.

### T27 · Reducer, replay e balanceamento das Bênçãos
**Arquivos:** `rogue/run.ts`, `rogue/replay.ts`, `rogue/rules.ts`, `scripts/rogue-sim.ts` (+tests)
**Aceite (RG-15.2–15.5, I8–I11):**
- [ ] Status `blessing`, comando `bless` (escolha e `null`), expiração por onda, carga do Rollback.
- [ ] `BOON_MISMATCH`, `NOT_AT_BLESSING`, `INVALID_INDEX`.
- [ ] Replay de um log com Bênçãos dá a mesma pontuação do cliente.
- [x] Bots do T12 escolhem a Bênção de maior dano evitado (ou pulam se nenhuma evita dano); relatório com pick rate por Bênção e diferença de rodada de quebra com e sem Bênçãos. Números provisórios ajustados conforme `docs/design/BALANCEAMENTO.md`.

### T28 · Servidor: contadores das Bênçãos
**Arquivos:** `server/src/rogue/service.ts` (+test)
**Aceite:**
- [ ] `stats:rogue:<data>:boon:<id>`, `boon_offered:<id>` e `boon:skip` incrementados na verificação.
- [ ] Log com `bless` inválido → 422 com o código.

### T29 · Tela da Bênção, HUD e Códex
**Arquivos:** `client/src/ui/rogue-boon.ts`, `rogue-hud.ts`, `rogue-panel.ts`, `rogue-codex.ts`, `client/src/test-hook.ts` (+tests)
**Aceite (RG-15.6–15.7):**
- [x] Tela conforme `docs/design/mockups/roguelike/bencao.html`: `radiogroup`, impacto previsto, duração, "Seguir sem bênção" com o valor.
- [x] HUD conforme `bencao-hud.html`: chips de Bênção depois das maldições, com o que falta.
- [x] Pato de borracha marca o nó no canvas (`data-duck`) e some quando expira.
- [x] Códex com a seção Bênçãos e estados calculados no desenho atual.
- [x] `__GAME_STATE__.rogue.boons` e `boonOffer`.

### T30 · i18n, telemetria, conquista e AD-059
**Aceite (RG-15.8):**
- [x] Paridade de chaves PT/EN das Bênçãos.
- [x] Eventos `rogue_boon_*` com as propriedades do design.md §13.13.
- [x] Conquista `rogue_ascetic` (XP 50) no `ACHIEVEMENT_XP`.
- [x] AD-059 adicionada ao `.specs/STATE.md`.

