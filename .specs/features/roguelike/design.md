# Ultimato (modo roguelike) — Design

**Spec:** `.specs/features/roguelike/spec.md` · **Tasks:** `.specs/features/roguelike/tasks.md`
**Mockups:** `docs/design/mockups/roguelike/{escolha,hud,bencao,bencao-hud}.html`

Este documento descreve como o Ultimato encaixa no motor que já existe. Regra geral, igual ao resto do projeto: **toda regra do jogo é função pura em `libs/shared/src/rogue/`**, determinística, sem relógio e sem `Math.random`. O cliente só orquestra e desenha; o servidor reexecuta as mesmas funções para validar o ranking.

---

## 1. Visão geral

```
libs/shared/src/rogue/
  rules.ts        ROGUE_RULES_V1 (números do §5 da spec), versão do ruleset
  rng.ts          hash32 (xmur3) + stream(seed, nome, ...partes) → mulberry32
  prereq.ts       DSL de pré-requisito: tipos, matches(), describe() PT/EN
  curses.ts       catálogo de maldições (dados)  ── §6.1
  relics.ts       catálogo de relíquias (dados)  ── §6.2
  effects.ts      maldição/relíquia → GraphTransform + ChaosEffects
  wave.ts         runWave(): segmentos, error budget, dano, pontos
  offer.ts        generateOffer(): a Encruzilhada coerente
  score.ts        roundPoints(), finalScore(), damage()
  run.ts          agregado RunState + applyRunCommand() (reducer)
  replay.ts       replayRun(log) → RunState final ou RunRejection
  daily.ts        dailySeed(dateUtc)
  boons.ts        catálogo de Bênçãos (dados)  ── §13.3
  boon-offer.ts   rollBoon() + generateBoonOffer(): sorteio, mão coerente, governador  ── §13.4–13.6
  index.ts        exports públicos

libs/shared/src/resilience/chaos-modifiers.ts   + composeChaosEffects(), scaleChaosEffects()
libs/shared/src/simulation/evaluate-simulation.ts  aceita ChaosEffects pré-resolvidos; + costByNode

client/src/rogue/
  rogue-controller.ts   estado da corrida, log, persistência local, ponte com o canvas
  rogue-storage.ts      sdq-rogue-run (corrida em andamento) e sdq-rogue-history
  rogue-api.ts          POST/GET /api/rogue
client/src/ui/
  rogue-hud.ts          faixa do HUD na barra da sessão
  rogue-panel.ts        aba "Ultimato" (maldições ativas, relíquias, previsão da onda)
  rogue-codex.ts        aba "Catálogo" (Códex)
  rogue-crossroads.ts   tela 1-de-3 + Selo
  rogue-wave.ts         faixa da onda (reaproveita a linha do tempo do incidente)
  rogue-end.ts          tela final

server/src/rogue/{service,kv-store,store}.ts
server/src/vercel/api-rogue.ts   → api/rogue.js (8ª função do Hobby)
```

Fluxo de dados de uma rodada:

```
canvas (graph) ──Iniciar onda──▶ applyRunCommand(state, {kind:'seal', graph})
                                   ├─ valida Grimório + Juramento
                                   ├─ runWave(graph, state) ─▶ WaveResult
                                   ├─ dano, pontos, Espólio
                                   └─ se fim de ciclo: generateOffer(graph, state) ─▶ Offer
tela Encruzilhada ──Escolher i──▶ applyRunCommand(state, {kind:'choose', index:i, offered:[ids]})
                                   └─ ativa maldição (grau, alvo) + concede recompensa
Selo ──Sacar──▶ applyRunCommand(state, {kind:'cashout'})
```

O log de comandos é a fonte da verdade. O estado é sempre `log.reduce(applyRunCommand, initialRun(seed, rules))`.

---

## 2. Modelo de domínio (DDD)

### 2.1 Contexto e linguagem

Bounded context **Ultimato**, separado de **Missões** (Problem/Judge) e de **Laboratório** (Desastre/Incidente). Ele consome o contexto **Simulação** (ArchitectureGraph, evaluateSimulation, analyzeTopology, findHeadroom) por uma camada anticorrupção fina (`effects.ts`), e publica eventos para **Progressão** (AD-053) e **Ranking**.

| Termo | Significado | Rótulo na UI |
| ----- | ----------- | ------------ |
| Ultimato / corrida | uma partida de 10 rodadas | título "Ultimato" (EN "Ultimatum"); botões "Modo rodadas" |
| Rodada | construir + onda | "Rodada 4/10" |
| Onda | 60 s simulados contra a carga da rodada | "Iniciar onda" |
| Ciclo | X rodadas entre duas Encruzilhadas | — |
| Encruzilhada | escolha 1 de 3 | título "Encruzilhada"; botão "Escolher" |
| Maldição | modificador negativo | "Maldição" |
| Relíquia | modificador positivo | "Relíquia" |
| Selo | momento de sacar ou continuar | "Sacar e encerrar" / "Continuar" |
| Espólio | pontos acumulados ainda em risco | "Espólio" |
| Tesouro | teto de custo/mês | "Custo/mês" (medidor) |
| Integridade | vida do sistema | "Integridade" |
| Juramento | âncora que a maldição prende | mensagem no canvas |

### 2.2 Agregado `Run` (raiz)

```ts
export interface RunState {
  v: 1;
  rules: RulesetId;                    // 'v1'
  seed: Seed;                          // uint32
  mode: 'daily' | 'free';
  dailyDate: string | null;            // 'AAAA-MM-DD' quando daily
  status: 'building' | 'crossroads' | 'ended';
  round: number;                       // 1..10
  integrity: Integrity;                // { value, max }
  bonusCapUsd: number;                 // Tesouro ganho
  unlocked: ComponentType[];           // Grimório
  curses: ActiveCurse[];
  relics: OwnedRelic[];
  offer: Offer | null;                 // mão aberta na Encruzilhada
  offerHistory: CurseId[][];           // mãos anteriores (anti-repetição)
  rerollsUsedThisCycle: number;
  spoils: number;                      // Espólio
  rounds: RoundRecord[];
  lastGraph: ArchitectureGraph | null; // último desenho selado (normalizado)
  result: 'victory' | 'cashout' | 'broken' | null;
  finalScore: number | null;
}
```

**Invariantes do agregado** (testadas em `run.test.ts`):
- I1 `0 ≤ integrity.value ≤ integrity.max`; `value = 0 ⇒ status = 'ended' ∧ result = 'broken'`.
- I2 `status = 'crossroads' ⇔ offer ≠ null`.
- I3 cada `ActiveCurse.curseId` é único; `1 ≤ tier ≤ def.maxTier`.
- I4 todo nó de `lastGraph` tem tipo em `unlocked`.
- I5 para toda maldição ativa, `matches(def.prereq.anchor, lastGraph)` é verdadeiro (Juramento).
- I6 `rounds.length = round − (status = 'building' ? 1 : 0)`.
- I7 depois de `ended` nenhum comando muda o estado (devolve `RunRejection 'RUN_ENDED'`).

### 2.3 Entidades (identidade dentro da corrida)

```ts
export interface ActiveCurse { curseId: CurseId; tier: 1 | 2 | 3; targetNodeId: string | null; since: number /* rodada */ }
export interface OwnedRelic  { relicId: RelicId; since: number; charges: number | null /* consumíveis */ }
export interface RoundRecord { round: number; wave: WaveResult; points: number; damage: number; costUsd: number; capUsd: number }
```

### 2.4 Value objects

```ts
type Seed = number;                                   // uint32, validado
interface Integrity { value: number; max: number }
interface WorkloadSpec { rps: number; readRatio: number }
interface SloSpec { availability: number; p99Ms: number }
interface Offer { round: number; cards: [OfferCard, OfferCard, OfferCard]; rerolls: number }
interface OfferCard {
  curseId: CurseId; tier: 1 | 2 | 3; targetNodeId: string | null; targetLabel: string | null;
  reward: Reward; danger: number;                     // perigo × grau
  preview: { outcome: 'clean' | 'wounded'; damage: number; marginalDamage: number; hottest: { label: string; utilizationPct: number } | null }
  // impacto previsto no desenho selado, na carga da próxima rodada, com as maldições ativas + esta
}
type Reward =
  | { kind: 'treasure'; usd: number }
  | { kind: 'rune'; type: ComponentType }
  | { kind: 'relic'; relicId: RelicId }
  | { kind: 'restore'; amount: number };
interface WaveResult {
  segments: WaveSegment[];            // [t0,t1) com conjunto de efeitos constante
  availabilityMin: number; p99Max: number;
  budgetUsedPct: number; p99BreachS: number;
  costUsd: number; capUsd: number;
  outcome: 'clean' | 'wounded';
  bottleneckLabel: string | null;
}
interface WaveSegment { t0: number; t1: number; active: CurseId[]; availability: number; p99: number; ingressRps: number }
```

### 2.5 Comandos e eventos

Comandos (o log de replay é a lista deles):

```ts
type RunCommand =
  | { kind: 'seal'; graph: ArchitectureGraph }
  | { kind: 'choose'; index: 0 | 1 | 2; offered: [CurseId, CurseId, CurseId] }
  | { kind: 'reroll' }
  | { kind: 'cashout' }
  | { kind: 'useRelic'; relicId: RelicId; curseId?: CurseId };   // Selo do veto
```

Eventos de domínio (saída de `applyRunCommand`, consumidos pela UI, telemetria e progressão):

| Evento | Quando | Payload |
| ------ | ------ | ------- |
| `RunStarted` | `initialRun` | seed, mode, rules |
| `RoundSealed` | `seal` válido | round, nós, custo |
| `WaveResolved` | após `runWave` | round, outcome, damage, points, bottleneck |
| `IntegrityChanged` | dano ou cura | from, to |
| `OfferPresented` | fim de ciclo | round, cards (ids, graus, perigos) |
| `CurseBound` | `choose` | curseId, tier, target |
| `RewardGranted` | `choose` | reward |
| `RelicGained` / `RelicUsed` | recompensa / veto / reroll | relicId |
| `CashedOut` | `cashout` | round, score |
| `RunBroken` | integridade 0 | round, score |
| `RunCompleted` | vitória | score |

Rejeições (sem mudar estado): `RUN_ENDED`, `NOT_AT_CROSSROADS`, `NOT_BUILDING`, `LOCKED_COMPONENT`, `BOUND_ANCHOR_BROKEN`, `OFFER_MISMATCH`, `INVALID_INDEX`, `GRAPH_TOO_LARGE`, `NO_REROLL`.

### 2.6 Serviços de domínio
- `generateOffer(graph, state, rules)` — §5.
- `runWave(graph, state, rules)` — §4.
- `replayRun(log)` — §9.
- `describePrereq(prereq, locale)` — gera o texto do Catálogo do mesmo predicado.

---

## 3. Integração com o motor (AD-057)

### 3.1 O que muda no motor (aditivo, sem mudar resultado dos modos atuais)

1. **`composeChaosEffects(list: ChaosEffects[]): ChaosEffects`** em `chaos-modifiers.ts`:
   - capacidade e tempo de serviço: produto por nó;
   - taxa de erro por nó: `1 − Π(1 − e)`;
   - `ingressMultiplier`: produto; `extraRttMs`: soma; `hopLossRate`: `1 − Π(1 − p)`;
   - `hitRateOverride`: mínimo dos não nulos; `regionOutage`: OU;
   - `targetNodeId`: o do primeiro; `reasonPt/En`: junção com " + ".
2. **`scaleChaosEffects(fx, k)`** para os graus: capacidade `1 − (1 − c) × k`, serviço `1 + (s − 1) × k`, erro `min(1, e × k)`, ingress `1 + (m − 1) × k`, RTT `× k`, perda `× k`. Grau I usa `k` do catálogo (normalmente 0,5), II = 1, III = 1,5 (limitado a 0 de capacidade).
3. **`evaluateSimulation(graph, chaos?: ChaosContext | ChaosEffects | null)`**: se o objeto já tem `capacityMultiplierByNode`, usa direto em vez de `resolveChaosEffects`. Os chamadores atuais passam `ChaosContext` e não mudam (teste de regressão: fixtures do realistic-simulation byte-iguais).
4. **`SimulationEvaluation.costByNode: Record<string, number>`** — o `monthlyCost` já calcula por nó; só passa a expor. Necessário para relíquias de desconto.

### 3.2 Camada anticorrupção `effects.ts`

Cada maldição e relíquia vira, para um desenho e um instante, duas coisas:

```ts
interface GraphTransform { apply(g: ArchitectureGraph): ArchitectureGraph }   // muda config/workload numa CÓPIA
interface ResolvedModifier { transform: GraphTransform | null; chaos: ChaosEffects | null; slo?: Partial<SloSpec>; capMultiplier?: number; costMultiplierByType?: Partial<Record<ComponentType, number>> }
```

- **Transform** cobre o que o `ChaosEffects` não tem: hit rate de UM cache (multiplicar ou zerar), `keySkew`, `healthCheck`, `retryMax`, `ttlSeconds`, `readRatio`.
- **Chaos** cobre capacidade, serviço, erro, ingress, RTT, perda e AZ/região, reaproveitando os casos já escritos de `resolveChaosEffects` (`instance_crash`, `cpu_spike`, `instance_slow`, `storage_iops`, `disk_corruption`, `az_failure`, `dc_failure`, `connection_flap`, `high_latency`, `traffic_surge`): a maldição chama `resolveChaosEffects(g, { eventId, targetNodeId })` e depois `scaleChaosEffects` pelo grau. Assim um modelo de falha tem uma implementação só.
- **Economia** (teto, SLO, custo) fica fora do motor, aplicada pelo `wave.ts`.

O desenho do jogador **nunca** é alterado: transforms rodam numa cópia normalizada dentro da onda (o mesmo princípio do AD-041 e do AD-054: estado da maldição fora do grafo).

### 3.3 AD-057 (proposta)

> **AD-057 · Caos empilhado só no Ultimato.** O Ultimato aplica várias maldições ao mesmo tempo através de `composeChaosEffects` e de transforms em cópia do grafo. Nos modos de design continua valendo uma falha por vez (AD-037/039) e o Speedrun continua sem caos. Maldições mudam o sistema, nunca a nota (AD-041): a pontuação sai só do resultado das ondas. O estado da corrida vive em `__GAME_STATE__.rogue` e no log local `sdq-rogue-run`, nunca no `ArchitectureGraph`.

---

## 4. A onda (`runWave`)

Entrada: desenho selado, `RunState`, ruleset. Saída: `WaveResult`.

1. `g0 = normalizeGraph(graph)` com `simulation` substituída pela carga da rodada: `rps(r)`, `readRatio` 80, `growthFactor` 1, `targetAvailability` do SLO efetivo (as configurações do slider do jogador são descartadas, como no AD-051).
2. Resolver cada maldição ativa e relíquia em `ResolvedModifier` (alvo atual; se o alvo foi apagado e a âncora ainda vale, o alvo migra para o nó elegível de maior utilização, desempate por id).
3. Instantes de golpe: para cada maldição `timing: 'strike'`, `start = 10 + floor(stream(seed,'strike',round,curseId)() × 30)`, `end = start + 20`.
4. **Segmentos**: ordenar os pontos {0, 60, todos os start/end}; cada intervalo tem um conjunto constante de modificadores ativos. No máximo `2 × golpes + 1` segmentos (≤ 13 com 6 maldições). Maldições "progressivas" (`memory_leak`) dividem a onda em 3 terços com intensidade crescente.
5. Para cada segmento: `g = transforms(g0)`; `fx = composeChaosEffects(chaos dos ativos)`; `ev = evaluateSimulation(g, fx)`. Guardar `availability`, `p99LatencyMs`, `ingressRps`.
6. Métricas (mesma conta do incidente, AD-054):
   - `servedTotal = Σ ingress × dt`; `failed = Σ (1 − availability/100) × ingress × dt`;
   - `budget = (1 − SLO.availability/100) × servedTotal × relicBudgetMultiplier`;
   - `budgetUsedPct = failed / budget × 100` (arredondado a 0,1);
   - `p99BreachS = Σ dt onde p99 > SLO.p99Ms`.
7. Custo: `evaluateSimulation(g0, null)` sem caos, com descontos de relíquia por `costByNode`; teto = `300 + 0,35 × rps(r) + bonusCapUsd` (ruleset `v2`, sessão 11), multiplicado pelos `capMultiplier` das maldições.
8. `outcome = budgetUsedPct ≤ 100 ∧ p99BreachS ≤ 6 ∧ custo ≤ teto ? 'clean' : 'wounded'`.
9. Gargalo: `findHeadroom(g0).bottleneckLabel` (sem caos, como o AD-043).

Custo computacional: ≤ 13 avaliações + 1 headroom (28 avaliações) por onda. No servidor, uma corrida inteira ≈ 10 × 41 + ofertas (§5.6) — centenas de avaliações de um grafo pequeno, dentro do orçamento de uma função serverless.

---

## 5. Gerador coerente da Encruzilhada (`generateOffer`)

### 5.1 DSL de pré-requisito

Predicados são **dados** (serializáveis, exibíveis), não funções soltas, para que o Catálogo e o gerador usem a mesma fonte.

```ts
type NodeSel =
  | { type: ComponentType | ComponentType[] }
  | { category: ComponentCategory }
  | { role: FlowRole };                                   // compute, store, cache, queue...

type ConfigPred =
  | { kind: 'sql_db'; replicationFactorMin?: number; shardCountMin?: number; topologyRole?: DbTopologyRole }
  | { kind: 'nosql_db'; shardCountMin?: number }
  | { kind: 'lb'; healthCheck?: boolean; algorithmNot?: LbAlgorithm }
  | { kind: 'api_gateway'; retryMaxMax?: number }
  | { kind: 'worker'; dlq?: boolean }
  | { kind: 'mq' | 'kafka'; durability?: MqDurability }
  | { kind: 'cdn'; ttlMin?: number }
  | { kind: 'compute'; stateless?: boolean };

type Pred =
  | { all: Pred[] } | { any: Pred[] } | { not: Pred }
  | { has: NodeSel; min?: number; config?: ConfigPred; replicasMin?: number }
  | { onPath: NodeSel; path: 'read' | 'write' }         // alcançável de um cliente por arestas forward, no caminho do tipo dado
  | { downstreamOf: NodeSel; target: NodeSel }          // ex.: worker depois de uma fila
  | { workload: { writeShareMin?: number } }
  | { round: { min: number } }
  | { purseUseMin: number }                              // custo/teto da última onda
  | { always: true };

interface CursePrereq {
  anchor: Pred;          // presa pelo Juramento
  gap?: Pred;            // lacuna corrigível; quando deixa de valer, o efeito cai para `mitigation`
  targetSel?: NodeSel & { config?: ConfigPred };  // nós elegíveis a alvo (subconjunto da âncora)
}
```

`matches(pred, ctx)` avalia sobre `ctx = { graph (normalizado), adjacency, readPathNodes, writePathNodes, eval (quantizada), round, purseUse }`. Os caminhos de leitura e escrita vêm de uma BFS a partir das fontes, com a mesma regra de cache-aside de `traffic-flow.ts` (um nó só conta no caminho de leitura se recebe tráfego de leitura).

`describePrereq(pred, locale)` gera frases curtas: `{has:{type:'cache_redis'}}` → "Cache (Redis) no desenho"; `{has:{type:'sql_db'}, config:{kind:'sql_db', replicationFactorMin:2}}` → "SQL com réplicas (fator ≥ 2)"; `{not: ...}` → "sem …". Teste de snapshot cobre todo o catálogo nos dois idiomas.

### 5.2 Elegibilidade

```
eligible = CURSES.filter(c =>
  c.minRound ≤ round
  ∧ matches(c.prereq.anchor, ctx)
  ∧ (c.prereq.gap == null ∨ matches(c.prereq.gap, ctx))       // não oferece maldição já neutralizada
  ∧ tierAvailable(c, state) ≤ c.maxTier
  ∧ ¬immune(c, state.relics)                                    // ex.: Sentinela de saúde ⇒ sem lb_misconfig
  ∧ (c.targetSel == null ∨ targetsFor(c, ctx).length > 0))
```

### 5.3 Pesos

Todos os pesos são **inteiros** (ver §5.7).

```
w(c) = round( RARITY_W[rarity(c)][band(round)] × relevance(c) × repetition(c) × tierFactor(c) )

RARITY_W     rodada 1–3   4–6   7–10
  comum          100      90     70
  mágica          50      70     80
  rara            10      30     50
  única            0       0     15     (só rodada ≥ 8)

relevance(c) = 1
  × 1,5  se algum alvo possível é o gargalo do findHeadroom ou tem achado SPOF/BOTTLENECK
  × 1,25 se a família casa com um achado do analyzeTopology (tabela abaixo)
repetition(c) = 0,25 se esteve numa das 2 últimas mãos e não foi escolhida; senão 1
tierFactor(c) = 0,6 se já ativa (vai como grau seguinte); senão 1
```

| Achado (`FindingCode`) | Famílias que ganham ×1,25 |
| ---------------------- | ------------------------- |
| `SPOF`, `SINGLE_PRIMARY` | Computação, Dados |
| `MISSING_CACHE`, `BOTTLENECK` em store | Dados |
| `CACHE_OFF_PATH` | Cache e borda |
| `QUEUE_BACKLOG`, `MISSING_MQ` | Mensageria |
| `NO_LB` | Rede e tráfego |
| `HOT_PARTITION` | Dados |
| `OVERPROVISION` | Negócio |

A relevância faz a mão "conversar" com o desenho: o jogo cutuca exatamente onde o desenho é fraco, que é o que um entrevistador faz.

### 5.4 Sorteio com restrições

```
rng = stream(seed, 'offer', round, state.offer?.rerolls ?? 0)
for attempt in 0..19:
  hand = weightedSampleWithoutReplacement(eligible, w, 3, rng)
  if distinctFamilies(hand) ∧ some(danger ≤ 2) ∧ count(danger ≥ 4) ≤ 1: break
relaxar na ordem: (1) perigo máximo, (2) "mal menor", (3) famílias distintas
se |eligible| < 3: completar com UNIVERSAL = [traffic_surge, high_latency, latency_slo, cost_audit] (sempre elegíveis a partir da rodada 2)
```

`weightedSampleWithoutReplacement`: pesos inteiros acumulados, `pick = floor(rng() × total)`, busca linear na ordem estável do catálogo (ordem do array, não de `Object.keys`).

### 5.5 Alvo e recompensa

- **Alvo** (maldições `scope: 'targeted'`): candidatos = nós que satisfazem `targetSel`, ordenados por id; peso = `1 + round(utilização × 100)` (quantizada); sorteio com `stream(seed,'target',round,curseId)`. O nome do alvo vai na carta ("Atinge: Postgres").
- **Recompensa:** `budget = 1 + perigo × grau`. Tipo sorteado com `stream(seed,'reward',round,índiceDaCarta)` entre os elegíveis:

| Tipo | Elegível quando | Peso | Valor |
| ---- | --------------- | ---- | ----- |
| Tesouro | sempre | 40 | `50 × round((150 × budget × (1 + 0,1 × round)) / 50)` USD/mês permanentes |
| Runa | há tipo bloqueado | 30, +30 se um tipo bloqueado resolve um achado atual (MISSING_CACHE → `cache_redis`; MISSING_MQ/QUEUE_BACKLOG → `message_queue`, `worker`; BOTTLENECK em SQL → `cache_redis`, `nosql_db`; latência de cliente → `cdn`) | 1 tipo; com budget ≥ 4, escolhe entre os relevantes |
| Relíquia | budget ≥ 3 | 20 + 5 × budget | raridade da relíquia ≤ raridade da maldição |
| Restauração | integridade < máximo | `max − value` (até 30) | `10 × budget` (até 40) |

Cartas de uma mesma mão nunca repetem a mesma recompensa exata (dois "Runa: Cache" não).

### 5.6 Impacto previsto

O gerador roda `runWave` no desenho selado, com a carga da **próxima** rodada, uma vez só com as maldições ativas (a previsão base, que vai para a aba Ultimato) e uma vez para cada carta com as ativas + a candidata. Guarda `{outcome, damage}`, o dano a mais que a carta causa (`marginalDamage = damage − danoBase`) e o nó mais carregado no pior segmento. A carta mostra "No seu desenho atual: Limpa (SQL chega a 76 % no golpe)" ou "Ferida, −80 (App Server a 132 %)". É o que torna a escolha do "mal menor" uma decisão de arquitetura e não sorte: o jogador vê o custo e sabe que pode mudar o desenho antes da onda. A relíquia "Astrolábio" troca o texto qualitativo pelos números (disponibilidade mínima, p99 máximo).

Custo: 4 ondas extras por Encruzilhada (4 Encruzilhadas por corrida: fim das rodadas 2, 4, 6 e 8).

### 5.7 Determinismo entre motores JS

O cliente pode ser Safari (JavaScriptCore) e o servidor é Node (V8). Operações básicas de ponto flutuante são idênticas, mas `Math.exp/log/pow` podem diferir no último bit entre motores, e o motor de simulação usa essas funções. Defesas:
1. Tudo o que decide sorteio é **quantizado**: utilização em centésimos, pesos inteiros, comparações de preview em inteiros (dano em múltiplos de 5).
2. O RNG é inteiro (`Math.imul`, `>>>`), idêntico em qualquer motor.
3. O comando `choose` leva os ids oferecidos (`offered`). O servidor recalcula a mão e exige igualdade; divergência → `OFFER_MISMATCH` (rejeita e registra telemetria com a rodada, para corrigir a quantização se aparecer).
4. A pontuação oficial é sempre a do servidor; o cliente mostra "provisória" até a resposta.

### 5.8 Anti-repetição e ritmo, resumido
- Recusou duas vezes seguidas → peso 25 %.
- Mesma família nunca duas vezes na mão.
- Sempre um "mal menor" (perigo ≤ 2).
- No máximo uma catástrofe (perigo ≥ 4).
- Únicas só da rodada 8 em diante; a última Encruzilhada (fim da rodada 8) tem peso de única ×2.
- Grau III é o teto; maldição no teto sai do baralho.

---

## 6. Catálogo inicial

Notação: **P** = perigo base (1 leve … 5 catastrófico); **T** = `persistente` (onda toda), `golpe` (20 s) ou `progressiva` (terços crescentes); **Grau I** usa `k = 0,5` salvo indicação. Todas as maldições são dados em `curses.ts`; os efeitos citam os casos de `resolveChaosEffects` reaproveitados ou o transform novo.

### 6.1 Maldições (32)

#### Computação
| id | Nome | Raridade · P · T | Pré-requisito (âncora · lacuna) | Efeito no motor | Contramedida |
| -- | ---- | ---------------- | ------------------------------- | --------------- | ------------ |
| `crash_compute` | Queda de instância | comum · 1 · golpe | âncora: nó de computação (`app_server`, `microservice`, `auth_service`, `websocket_gateway`) | `instance_crash` no alvo; grau II derruba 2 instâncias (capacidade `(n−2)/n`) | ≥ 3 réplicas + LB com health check |
| `noisy_neighbor` | Vizinho barulhento | comum · 2 · persistente | âncora: computação | `cpu_spike` escalado: grau I cap 0,75 / serviço 1,5; II cap 0,5 / serviço 2 | folga de réplicas (headroom ≥ 1,5) |
| `zombie_instance` | Instância zumbi | mágica · 2 · persistente | âncora: computação com réplicas ≥ 2 **e** Load Balancer | `instance_slow` (já considera `least_conn`) | LB `least_conn` + mais réplicas |
| `memory_leak` | Vazamento de memória | mágica · 2 · progressiva | âncora: `app_server` ou `microservice` | capacidade 1,0 → 0,8 → 0,6 nos terços; com `stateless: true` a queda é metade (reinício sem perda) | `stateless: true` + réplicas |
| `cold_start` | Partida a frio | comum · 1 · golpe | âncora: `serverless` | serviço ×4 no alvo | fila ou cache na frente; relíquia Pool aquecido |
| `reconnect_storm` | Tempestade de reconexões | mágica · 2 · golpe | âncora: `websocket_gateway` | capacidade 0,4 no alvo (handshakes) | réplicas, `fanOutLimit` maior |

#### Dados
| id | Nome | Raridade · P · T | Pré-requisito | Efeito | Contramedida |
| -- | ---- | ---------------- | ------------- | ------ | ------------ |
| `replica_lag` | Réplica atrasada | mágica · 2 · persistente | âncora: `sql_db` com `replicationFactor ≥ 2` | réplicas param de servir leitura: transform `replicationFactor → 1` só para capacidade de leitura (implementado como cap `1/rf` no nó) + erro 0,2 % (leitura velha) | cache no caminho de leitura; `consistency: strong` só para o que precisa |
| `primary_failover` | Failover do primário | rara · 3 · golpe | âncora: `sql_db` com `replicationFactor ≥ 2` | eleição: erro 5 % + capacidade 0,5 no alvo por 20 s | fila no caminho de escrita; retries no gateway |
| `hot_key` | Chave quente | mágica · 2 · persistente | âncora: `sql_db` ou `nosql_db` com `shardCount ≥ 2` | transform `keySkew + 40` (grau I +20), gera `HOT_PARTITION` | cache na frente; chave de partição melhor (`partitionKey`) |
| `iops_ceiling` | Teto de IOPS | rara · 3 · persistente | âncora: store (`sql_db`, `nosql_db`, `object_storage`, `search_engine`) | `storage_iops` escalado (I: cap 0,68 / serviço 2) | mais shards ou réplicas; cache |
| `write_burst` | Rajada de escrita | mágica · 2 · persistente | âncora: store no caminho de escrita · `workload.writeShareMin 0,1` | transform `readRatio − 20 pp` (I −10) | fila + workers; shards |
| `missing_index` | Índice esquecido | comum · 2 · persistente | âncora: `sql_db` | serviço ×3 no SQL (I ×2) | cache; réplicas de leitura |
| `disk_corruption` | Corrupção silenciosa | mágica · 2 · persistente | âncora: store · lacuna: sem redundância (`replicationFactor < 2` para SQL) | `disk_corruption` (8 % de erro sem redundância; 0,1 % com) | replicação (fecha a lacuna) |

#### Cache e borda
| id | Nome | Raridade · P · T | Pré-requisito | Efeito | Contramedida |
| -- | ---- | ---------------- | ------------- | ------ | ------------ |
| `cache_stampede` | Avalanche no cache | rara · 3 · golpe | âncora: `cache_redis` no caminho de leitura | transform `hitRate = 0` **no cache alvo** (não global) por 20 s | folga no banco; relíquia Coalescência |
| `eviction_storm` | Tempestade de eviction | comum · 2 · persistente | âncora: `cache_redis` | transform `hitRate × 0,7` (I × 0,85; III × 0,5) | `maxMemoryGb` maior; folga no banco |
| `cdn_purge` | Purge global do CDN | mágica · 2 · golpe | âncora: `cdn` | transform `hitRate = 0` no CDN | origem com folga; cache na origem |
| `cache_node_loss` | Nó de cache perdido | rara · 3 · golpe | âncora: `cache_redis` | `instance_crash` no cache alvo (com 1 réplica, o cache some e as leituras vão ao banco) | cache com réplicas ≥ 2 |

#### Rede e tráfego
| id | Nome | Raridade · P · T | Pré-requisito | Efeito | Contramedida |
| -- | ---- | ---------------- | ------------- | ------ | ------------ |
| `traffic_surge` | Viralizou | comum · 2 · golpe | sempre (rodada ≥ 2) | ingress ×2 (II ×3, III ×5 = `traffic_surge` do catálogo) | headroom; rate limiter |
| `bot_swarm` | Enxame de bots | mágica · 2 · persistente | âncora: cliente · lacuna: sem `rate_limiter` e sem `waf` no caminho | ingress ×1,5; com a lacuna fechada ×1,1 | rate limiter ou WAF (fecha a lacuna) |
| `bad_peering` | Peering ruim | comum · 1 · persistente | sempre | +80 ms de RTT (II +200 = `high_latency`) | CDN na borda |
| `flaky_link` | Conexão instável | comum · 2 · golpe | âncora: nó não-cliente com aresta de entrada | `connection_flap` no alvo (20 % de erro) | `retryMax ≥ 1` no gateway |
| `healthcheck_off` | Health check desligado | comum · 1 · persistente | âncora: `load_balancer` com `healthCheck: true` | transform `healthCheck = false` (quedas passam a errar `1/n`) | combina mal com Queda de instância: mais réplicas |
| `retry_storm` | Tempestade de retries | mágica · 2 · persistente | âncora: `api_gateway` | transform `retryMax = max(retryMax, 3)` → amplificação quando algo abaixo descarta | folga abaixo do gateway; relíquia Disjuntor |
| `az_outage` | Zona fora do ar | rara · 4 · golpe | âncora: algum nó com réplicas ≥ 3 ou SQL com fator ≥ 3 · rodada ≥ 5 | `az_failure` | réplicas ≥ 3 em tudo que é stateful; serviços gerenciados |
| `region_outage` | Região inteira caiu | única · 5 · golpe (10 s) | âncora: `cdn` · rodada ≥ 8 | `dc_failure` | só o que está na borda responde; recompensa máxima |

#### Mensageria
| id | Nome | Raridade · P · T | Pré-requisito | Efeito | Contramedida |
| -- | ---- | ---------------- | ------------- | ------ | ------------ |
| `consumer_stall` | Consumidores travados | mágica · 2 · persistente | âncora: `worker` depois de `message_queue`, `kafka` ou `pub_sub` | capacidade 0,5 no worker | mais workers / `concurrency` |
| `poison_message` | Mensagem envenenada | comum · 1 · persistente | âncora: `worker` · lacuna: `dlq: false` | erro 10 % + capacidade 0,7 no worker; com DLQ, erro 0,5 % | ligar DLQ (fecha a lacuna) |
| `broker_amnesia` | Broker sem disco | rara · 3 · golpe (10 s) | âncora: `message_queue` ou `kafka` · lacuna: `durability: 'memory'` | capacidade 0 na fila + erro nas escritas que passavam por ela | `durability: 'disk'` (fecha a lacuna) |

#### Negócio (economia e regras)
| id | Nome | Raridade · P · T | Pré-requisito | Efeito | Contramedida |
| -- | ---- | ---------------- | ------------- | ------ | ------------ |
| `cfo_audit` | Auditoria de custos | comum · 2 · persistente | `purseUseMin 0,7` (custo ≥ 70 % do teto) | teto × 0,85 (I × 0,92) | cortar sobra (achado `OVERPROVISION`) |
| `sla_contract` | Contrato de SLA | rara · 3 · persistente | rodada ≥ 3 | SLO de disponibilidade 99,5 → 99,9 (II 99,95; III 99,99) | redundância em todo o caminho |
| `latency_slo` | SLO de latência | comum · 2 · persistente | sempre | p99 300 → 200 ms (II 150; III 100) | cache, CDN, menos saltos |
| `vendor_freeze` | Fornecedor exclusivo | mágica · 2 · persistente (1 ciclo) | Grimório com ≥ 8 tipos | não é possível adicionar **tipos** novos ao desenho no próximo ciclo (réplicas e configs liberadas) | planejar antes |

São 32 maldições: 6 de Computação, 7 de Dados, 4 de Cache e borda, 8 de Rede e tráfego, 3 de Mensageria e 4 de Negócio. Dez reaproveitam eventos do catálogo de falhas (`instance_crash`, `cpu_spike`, `instance_slow`, `storage_iops`, `disk_corruption`, `connection_flap`, `high_latency`, `traffic_surge`, `az_failure`, `dc_failure`); as outras usam transforms ou regras de economia. `network_partition`, `disk_failure`, `filesystem`, `vm_cpu`, `host_hardware`, `cross_region_loss` e `packet_loss` ficam para o ruleset v2.

### 6.2 Relíquias (16)

| id | Nome | Raridade | Efeito | Implementação |
| -- | ---- | -------- | ------ | ------------- |
| `health_ward` | Sentinela de saúde | comum | imune a `healthcheck_off`; quedas com LB erram metade | imunidade no gerador + erro × 0,5 |
| `autoscaler` | Anel de autoscaling | rara | computação com +20 % de capacidade | `capacityMultiplierByNode` 1,2 nos nós `compute` |
| `coalescing` | Coalescência de requests | mágica | stampede e purge deixam hit rate em 50 % em vez de 0 | piso no transform |
| `reserved` | Instâncias reservadas | mágica | custo fixo de computação × 0,7 | `costByNode` |
| `warm_pool` | Pool aquecido | comum | imune a `cold_start`; serverless serviço × 0,8 | imunidade + serviço |
| `circuit_breaker` | Disjuntor | rara | retries do gateway limitados a 1; `flaky_link` erra metade | transform `retryMax ≤ 1` + erro × 0,5 |
| `replica_scroll` | Pergaminho da réplica | mágica | primeira réplica extra de cada SQL não custa | `costByNode` do SQL ÷ (rf/(rf−1)) até fator 2 |
| `edge_amulet` | Amuleto da borda | mágica | CDN +5 pp de hit rate; RTT extra pela metade com CDN | transform + `extraRttMs × 0,5` |
| `dlq_talisman` | Talismã da DLQ | comum | workers se comportam como `dlq: true` | transform |
| `budget_flask` | Frasco de error budget | rara | error budget da onda × 1,5 | multiplicador no `wave.ts` |
| `stone_heart` | Coração de pedra | comum | Integridade máxima +25 (e cura 25) | agregado |
| `multi_az_sigil` | Selo multi-AZ | rara | em `az_outage`, nós com 2 réplicas perdem 1/3 como se tivessem 3 | `zoneLoss` com réplicas efetivas 3 |
| `astrolabe` | Astrolábio | mágica | cartas mostram números previstos (disp. mínima, p99 máximo) | só UI (preview já calculado) |
| `fate_die` | Dado do destino | mágica | 1 troca de mão por ciclo | comando `reroll` |
| `veto_seal` | Selo do veto | única | remove uma maldição ativa (uma vez) | comando `useRelic` |
| `merchant_purse` | Bolsa do mercador | comum | +10 % de Tesouro em toda recompensa de Tesouro | multiplicador |

---

## 7. Balanceamento inicial

### 7.1 Medições no motor atual (commit `ec93706`)

Rodadas medidas com um script avulso (esbuild do `libs/shared` + `evaluateSimulation`/`findHeadroom`), leitura 80 %, sem caos:

| RPS (rodada) | Inicial (LB → App×2 → SQL) | + Cache (App×3) |
| ------------ | -------------------------- | --------------- |
| 1.000 (1) | custo $857 · disp. 99,89 % · p99 71 ms · headroom 3,06 | $1.029 · 99,862 % · 64 ms · 5,47 |
| 2.100 (3) | $1.428 · 99,89 % · 119 ms · 1,46 | $1.600 · 99,862 % · 75 ms · 2,61 |
| 3.050 (4) | $1.920 · 99,89 % · **p99 1.264 ms** · 1,00 (SQL) | $2.092 · 99,862 % · 93 ms · 1,79 |
| 4.400 (5) | $2.620 · **69,5 %** | $2.792 · 99,862 % · 171 ms · 1,24 |
| 6.400 (6) | $3.657 · 47,8 % | $3.829 · **91,3 %** (SQL) |

Consequências usadas no ruleset v1:
- **SLO base 99,5 %**: o desenho inicial fica em 99,89 % (SQL e App com disponibilidade de instância 0,999); com 99,9 % ele já começaria ferido. 99,9 % virou a maldição "Contrato de SLA".
- **Crescimento ×1,45**: sem mexer, o desenho inicial quebra na rodada 4 (p99) e 5 (disponibilidade); com um cache, aguenta até a 5. O jogador precisa de uma melhoria relevante a cada 1–2 rodadas, o que bate com o ciclo de 2.
- **Teto `600 + 0,9 × RPS`** (rascunho; hoje `300 + 0,35 × rps`, BALANCEAMENTO §10 item 5 e `ROGUE-BALANCE.md`): o custo do motor cresce quase linear com o RPS (custo por milhão de requests domina acima de ~2k RPS). Na rodada 1 o teto era $1.500 contra $857 do inicial (sobra para o cache, +$172); na rodada 4, $3.345 contra $1.920. Com os preços da AD-064 e o teto decidido, rodada 1 = $650 e rodada 4 = $1.368.

### 7.1b Exemplo trabalhado (os números dos mockups)

Desenho do fim da rodada 4: Cliente → LB → App Server ×5 → Cache (Redis, hit 90 %) e SQL (2 shards, fator 3, skew 10). Próxima onda: 4.400 RPS. Medido no motor (`ec93706`) com o mesmo script:

| Situação | Disp. | p99 | Nó mais carregado | Dano pela fórmula |
| -------- | ----- | --- | ----------------- | ----------------- |
| Base, 4.400 RPS | 99,888 % | 61 ms | SQL 40 %, App 44 % | 0 (budget 22 %) |
| Viralizou I (6.600 RPS) | 99,888 % | 71 ms | App 66 %, SQL 60 % | 0 |
| Viralizou I + Avalanche juntos | 99,888 % | 75 ms | SQL 76 % | 0 |
| Viralizou II (13.200 RPS, 20 s) | 75,673 % | 578 ms | App 132 % | 60 (budget) + 20 (p99) = **80** |
| Custo/mês | $3.866 contra teto $4.560 (85 %) | | | |
| Headroom sem maldição | 9.999 RPS (2,27×), App Server satura primeiro | | | |

Dois números dos mockups são **estimativa**, não medição, porque dependem de código que ainda não existe (T2): "Réplica atrasada" grau I com o Viralizou deixaria o SQL perto de 90 % (60 % ÷ 0,667 de capacidade), e o efeito do erro de 0,2 % no budget não foi somado. Pontos previstos da rodada 5: `floor(100 × 5 × 1,75 × 1 × 1,1) = 962`.

### 7.2 O que ainda precisa de calibragem (T-BAL)

`scripts/rogue-sim.ts` roda **bots** com estratégias fixas em N sementes e imprime distribuições (rodada da quebra, rodada do saque, pick rate por maldição, dano médio por maldição). Estratégias: `idle` (não mexe), `greedy` (réplica no gargalo enquanto cabe no teto), `cache-first`, `textbook` (sequência LB → cache → réplicas SQL → fila → CDN → shards). Metas iniciais a validar, não medidas:
- `idle` quebra até a rodada 5 em todas as sementes.
- `greedy` passa da rodada 6 na maioria das sementes, mas raramente vence.
- `textbook` vence com Espólio limpo numa fração pequena, e só escolhendo "males menores".
- Nenhuma maldição isolada causa > 40 de dano em `textbook` no grau I.

Os números do §5 da spec mudam pelo ruleset (`v2`, `v3`…), nunca no lugar: o replay de corridas antigas usa o ruleset com que foram jogadas.

---

## 8. Telemetria

Cliente (`track()` de `client/src/analytics/track.ts`, sem dado pessoal, sem semente de corrida livre — só `seedKind`):

| Evento | Propriedades |
| ------ | ------------ |
| `rogue_start` | `seedKind` (daily/free), `rules` |
| `rogue_wave` | `round`, `outcome`, `damage`, `curses` (quantidade), `nodes` |
| `rogue_offer` | `round`, `ids` (3 ids separados por vírgula), `previewWounded` (0–3) |
| `rogue_choice` | `round`, `id`, `index`, `danger`, `reward` (tipo) |
| `rogue_reroll` | `round` |
| `rogue_cashout` | `round`, `score` |
| `rogue_end` | `result`, `round`, `score` |
| `rogue_blocked_delete` | `curseId` (Juramento acionado) |
| `rogue_submit` | `status` (ok, rejected, error), `code` |

Servidor: na verificação, `incr` em `stats:rogue:<data>:choice:<curseId>`, `stats:rogue:<data>:result:<result>`, `stats:rogue:<data>:reject:<code>`. O cron diário (AD-025) já agrega `stats:*`.

Perguntas que a telemetria responde: quais maldições ninguém escolhe (peso ou recompensa errados), em que rodada as corridas quebram, quanto se saca cedo, se `OFFER_MISMATCH` aparece (determinismo).

---

## 9. Anti-cheat do ranking (AD-058)

### 9.1 O que o cliente envia

```ts
interface RunLog {
  v: 1; rules: 'v1'; seed: number; mode: 'daily' | 'free'; dailyDate?: string;
  commands: RunCommand[];          // seal(graph) | choose(index, offered) | reroll | cashout | useRelic
  clientScore?: number;            // só para telemetria de divergência; ignorado
}
```

Limites: ≤ 10 `seal`, ≤ 40 comandos, cada grafo dentro dos limites do share codec (200 nós, 600 arestas), corpo ≤ 256 KB.

### 9.2 O que o servidor faz

```
replayRun(log):
  state = initialRun(log.seed, rules[log.rules], log.mode, log.dailyDate)
  for cmd in log.commands:
    r = applyRunCommand(state, cmd)       // mesmas funções do cliente
    if r.rejected: return reject(r.code, índice)
    state = r.state
  if state.status != 'ended': return reject('RUN_NOT_ENDED')
  return { score: state.finalScore, result, rounds, curses, relics }
```

Validações que caem de graça no reducer: tipos bloqueados (`LOCKED_COMPONENT`), Juramento (`BOUND_ANCHOR_BROKEN`), mão recalculada ≠ `offered` (`OFFER_MISMATCH`), índice inválido, reroll sem relíquia, comando fora de fase. Validações extras do serviço: data diária = hoje UTC (com 1 h de tolerância depois da meia-noite), semente diária = `dailySeed(data)`, usuário autenticado (AD-026), rate limit de 10 envios/hora por usuário.

O que o replay **não** impede: um jogador pode usar ferramentas externas para planejar (testar desenhos offline com a mesma semente). Isso é aceito para semente livre. No Ultimato do dia, a regra "vale a primeira corrida terminada" reduz a vantagem de reconhecer a semente.

### 9.3 API e armazenamento

- `POST /api/rogue` → `{ ok, score, result, rank?, official }`. Códigos: 401, 413, 422 (`code`), 429, 503 (AD-044).
- `GET /api/rogue?board=daily&date=AAAA-MM-DD` | `?board=seed&seed=N&rules=v1` → até 50 entradas `{ nickname, score, result, rounds, wounded, createdAt }`.
- KV: `rogue:daily:<data>` (lista ordenada, mesmo padrão do `lb:` atual: array lido-modificado-gravado, com a melhor por usuário); `rogue:first:<data>:<userId>` marca a tentativa oficial; `rogue:seed:<seed>:<rules>` melhor por usuário. Se o volume crescer, migrar para sorted set (`zadd`/`zrange` existem no cliente `@vercel/kv`; o `KvClient` mínimo do projeto ainda não os expõe).
- TTL: diário 30 dias; semente livre 90 dias (o cron já limpa por prefixo).

> **AD-058 · Ranking do Ultimato por replay.** O cliente envia só o log de comandos; o servidor reexecuta o reducer de `libs/shared/src/rogue` com o ruleset informado e grava a pontuação que ele calculou. A pontuação do cliente é ignorada. No Ultimato do dia vale a primeira corrida terminada de cada usuário. Rulesets antigos ficam congelados no código para reexecução.

---

## 10. Progressão (AD-053)

- `ProgressEvent += { kind: 'rogue'; runKey: string /* 'daily:2026-12-05' | 'seed:123:v1' */; result; cleanRounds; woundedRounds; at }`.
- `ProgressState += rogue: Record<string, { bestXp: number; bestResult; updatedAt }>` (merge por max, como `incidents`).
- XP conforme RG-10; conquistas novas com XP fixo (25–100) na tabela `ACHIEVEMENT_XP`.
- `sanitizeProgress`/`PROGRESS_LIMITS` ganham `rogue: 200`.
- Assinado, o fim da corrida dispara o PUT de progresso que já existe (sem rota nova para XP).

---

## 11. UI

### 11.1 Telas
1. **Entrada** (Quadro de missões): cartão "Ultimato" ao lado do Laboratório livre, com "Jogar o do dia" (principal só se ainda não jogou hoje) e "Semente livre".
2. **Canvas em modo rodadas** (`GameMode += 'rogue'`): mesma grade do AD-048. A barra da sessão troca título + "Submeter" por **HUD** + "Iniciar onda". Mockup `hud.html`.
   - HUD: Rodada 4/10 · Integridade (medidor + número) · Custo/mês $x / $teto (o `budget-purse` existente) · Espólio · próxima carga (RPS) · fileira de maldições ativas (chips com grau e ícone de família; Tab abre o detalhe).
   - Paleta: tipos bloqueados com cadeado e texto; os desbloqueados nesta corrida com marca "nova".
   - Painel direito: abas **Ultimato** (maldições ativas, relíquias, previsão da próxima onda: "Sem mudanças, esta onda: Ferida, −15"), **Catálogo**, **Achados**, **Métricas**. Mentor fica fora (AD-033 segue só em Prática e Sandbox).
3. **Onda**: faixa no lugar do banner de incidente com a linha do tempo de 60 s acelerada (6 s reais; movimento reduzido → resultado direto), segmentos coloridos por estado e o veredito da onda.
4. **Encruzilhada**: tela própria (não modal sobre o canvas). Três cartas lado a lado no desktop, lista no mobile; "Sacar e encerrar" como ação secundária sempre visível com o valor garantido. Mockup `escolha.html`.
5. **Fim**: selo com resultado, pontuação, semente, rodadas (barra por rodada Limpa/Ferida), maldições e relíquias, posição no ranking, XP (`xp-box`), "Compartilhar semente", "Nova corrida", "Quadro de missões".

### 11.2 Componentes reaproveitados
`budget-purse.ts` (medidor), `xp-box.ts`, linha do tempo do `incident-panel.ts`, `canvas-layout.ts` (`setTabHidden` para as abas novas), `node-card.ts` (`data-cursed` já existe para o alvo da maldição), `leaderboard-panel.ts` (lista).

### 11.3 Test hook
`__GAME_STATE__.rogue = { round, status, integrity, spoils, curses: [{id, tier, target}], offer: [ids] | null, result }`.

---

## 12. Riscos

| Risco | Mitigação |
| ----- | --------- |
| Divergência de ponto flutuante cliente × servidor muda a mão | quantização §5.7 + `offered` no log + telemetria de `OFFER_MISMATCH` |
| Ondas lentas no celular (preview de 3 cartas + headroom) | a Encruzilhada calcula em `requestIdleCallback`/Web Worker; ≤ ~150 avaliações por Encruzilhada |
| Corrida impossível (teto não comporta o SLO) | Tesouro escala com a carga; bot `textbook` no T-BAL precisa vencer em alguma semente para o ruleset ser aceito |
| Jogador se esquiva apagando a âncora | Juramento (§5.4 da spec) |
| Explosão combinatória do catálogo | maldições são dados; cada uma tem teste próprio de efeito isolado |
| Hobby: 8ª função | limite é 12; `api/rogue.js` entra no `vercel-build.sh` como as outras |

---

## 13. Bênçãos (AD-059)

**Mockups:** `docs/design/mockups/roguelike/bencao.html` (escolha 1 de 3) e `bencao-hud.html` (HUD com Bênçãos ativas). **Medições:** `docs/design/tools/bencaos/medir-bencaos.mjs`.

De vez em quando, no fim de uma rodada **sem** Encruzilhada, a semente oferece uma **Bênção**: o jogador escolhe 1 de até 3 ajudas temporárias com tema de dia a dia de dev (café, pato de borracha, rollback). Elas existem para dar respiro e variedade entre as Encruzilhadas, mas seguem a mesma regra das maldições: **saem do desenho selado**, nunca aparecem se não fariam diferença nele, e cada uma ensina um conceito.

### 13.1 Nome: "Bênção" (EN "Boon")

| Opção | Por que sim | Por que não |
| ----- | ----------- | ----------- |
| **Bênção / Boon** (escolhida) | É o oposto direto de "maldição" em português, e o Grimório já fala em maldição, relíquia, runa e juramento. Quem lê "Bênção" ao lado de "Maldição" entende sem tutorial que uma ajuda e a outra atrapalha. "Boon" é o termo de roguelike mais conhecido em inglês para ajuda escolhida entre opções. | A relíquia `edge_blessing` se chamava "Bênção da borda", o que misturaria os dois conceitos no Códex. Resolvido: a relíquia passa a se chamar **Amuleto da borda** (`edge_amulet`, §6.2). |
| Dádiva / Gift | Sem colisão de nome. | Soa como recompensa; confunde com Tesouro e Restauração da Encruzilhada. |
| Favor / Favor | Curto. | Não tem par com maldição; em EN "favor" é ambíguo. |
| Buff | É o que a comunidade fala. | Quebra o tom do Grimório e não tem tradução boa. |

Os três tipos de modificador ficam assim, e o Códex os separa em três seções:

| | Maldição | Relíquia | Bênção |
| - | -------- | -------- | ------ |
| Sinal | negativo | positivo | positivo |
| Como chega | escolhida na Encruzilhada (obrigatória) | recompensa de uma maldição | sorteada pela semente em rodada sem Encruzilhada, escolha opcional |
| Duração | até o fim da corrida | até o fim da corrida | instantânea, N ondas, ou a corrida inteira (só Economia) |
| Custo | é o custo | veio com uma maldição | nenhum; recusar dá um prêmio pequeno |

### 13.2 Regras da Bênção (normativas no ruleset v1)

1. **Quando pode aparecer:** fim das rodadas **3, 5, 7 e 9**, depois da onda. A rodada 1 é aquecimento (a carga é baixa e a primeira escolha 1 de 3 que o jogador vê deve ser a Encruzilhada, que é a regra principal). Com outro `crossroadsEvery`, a regra geral é "fim de rodada sem Encruzilhada, a partir da rodada 3".
2. **Nunca na mesma rodada da Encruzilhada.** Decisão: as duas não convivem. Duas telas de 1 de 3 seguidas cansam, e misturar presente com risco na mesma tela esconde a decisão de risco, que é o coração do modo. Com X = 2 elas se alternam naturalmente: Encruzilhada nas rodadas pares, Bênção (às vezes) nas ímpares.
3. **Chance:** `chance(r) = 35 % + 20 pp se a onda que acabou foi Ferida`. Sorteio: `floor(stream(seed, 'boon', r)() × 100) < chance`. Ajuda um pouco quem está apanhando, sem virar prêmio por perder (o dano da onda ferida é sempre maior que qualquer Bênção).
4. **Garantia:** se nenhuma Bênção foi oferecida até o fim da rodada 5, a rodada 5 oferece uma. Se a mão útil sair vazia (13.5), a garantia passa para a próxima rodada elegível.
5. **Máximo de 3 ofertas por corrida.** Esperado: entre 1 e 2.
6. **Mão:** até 3 cartas, de **famílias diferentes**, no máximo **1 lendária**, nenhuma inútil. Se só 1 ou 2 Bênçãos forem úteis, a mão tem 1 ou 2 cartas. A mão nunca é completada com carta inútil; com zero cartas úteis não há oferta (e ela não conta no máximo).
7. **Pular:** "Seguir sem bênção" soma `10 × r` pontos ao Espólio na hora (rodada 5: +50, uns 5 % dos pontos de uma rodada). Pequeno de propósito: dá motivo para recusar uma mão ruim sem virar estratégia dominante.
8. **Duração:** uma Bênção escolhida no fim da rodada r com "N ondas" vale nas ondas r+1 … r+N. "Instantânea" age no comando `bless`. "Corrida inteira" vale até o fim, e só existe na família Economia, com efeito pequeno.
9. **Empilhamento:** a mesma Bênção nunca fica ativa duas vezes (ativa = fora do baralho). No máximo **2 Bênçãos com duração** ativas ao mesmo tempo (ondas ou corrida; as de Visão, que só mostram informação, não contam); com 2 ativas, só instantâneas e de Visão entram na mão. Multiplicadores de capacidade de Bênçãos se multiplicam por nó com teto **×1,45**; o multiplicador de carga das Bênçãos tem piso **×0,80**.
10. **Juramento intocado:** nenhuma Bênção libera âncora, apaga maldição ou mexe no desenho do jogador. Tudo roda na cópia do grafo dentro da onda (§3.2).
11. **Teto de força:** segue as diretrizes de buffs de `docs/design/BALANCEAMENTO.md` §8 (branch `design/balanceamento`, unidade = uma rodada de crescimento = +45 % de carga): ≤ **+45 %** de capacidade efetiva no componente que a Bênção toca; ≤ **+20 %** quando ela vale para vários nós ao mesmo tempo (Café, Pré-escala, Autoscaling, Contrapressão, Feature flag); desconto de custo nunca abaixo de × 0,6; erro de maldição reduzido no máximo ao equivalente a × 1,5 no budget; Integridade curada ou dano evitado ≤ **25** por Bênção; nada que dê imunidade a maldição de perigo ≥ 3 (Zona fora do ar e Região inteira caiu ficam de fora de Canary, Runbook e Post-mortem). O governador (13.6) garante a primeira regra por medição. Chance, garantia e máximo de ofertas continuam provisórios até o T27 rodar os bots com e sem Bênçãos (regra 8 do §8: a rodada da quebra do greedy não pode avançar mais que 1).

### 13.3 Catálogo (21 Bênçãos, 7 famílias)

Notação de duração: **inst.** = instantânea; **2o** = duas ondas; **corrida** = até o fim. Raridade: **comum**, **rara**, **lendária** (lendária só da rodada 5 em diante). "Útil quando" é o filtro da regra 6: se o predicado não vale ou a medição não mostra ganho, a carta não entra. Pré-requisitos usam a DSL do §5.1 mais os predicados de estado do 13.4.

Ícones: um glifo por Bênção na grade 24 × 24 das runas (traço 1,6, `currentColor`), dentro de um círculo fino, para não confundir com a pedra de runa dos componentes nem com o escudo de família das maldições. A fonte da verdade é `BOON_ICONS` em `docs/design/tools/build_roguelike.py` (símbolos `boon-<id>`).

#### Capacidade
| id | Nome PT / EN | Raridade · duração | Ícone | Pré-requisito · útil quando | Efeito no motor | Texto ao jogador | Lição |
| -- | ------------ | ------------------ | ----- | --------------------------- | --------------- | ---------------- | ----- |
| `coffee` | Café / Coffee | comum · 2o | xícara com dois fios de vapor | `has {role: compute}` · ganho medido na onda | `capacityMultiplierByNode × 1,15` em todo nó de computação | "Computação rende 15 % mais por 2 ondas." | Capacidade extra ajuda até o gargalo mudar de lugar: depois dele, o resto do sistema decide. |
| `pre_scale` | Pré-escala / Pre-scale | rara · 1 onda | três barras em escada com seta para cima | `has {role: compute, replicasMin: 2}` + `has load_balancer` · ganho medido | todo nó que não é store (computação, LB, gateway, cache) × 1,20 **e** custo desses nós × 1,15 na onda | "Sobe a frota inteira antes do pico: +20 % em tudo que não é banco por 1 onda, custando 15 % mais." | Escalar antes de um pico conhecido custa dinheiro; escalar depois custa disponibilidade. |
| `autoscaling` | Autoscaling / Autoscaling | rara · 3o | quadrado com setas saindo pelos cantos | `has {role: compute}` + `has load_balancer` · ganho medido | nó de computação com utilização prevista ≥ 70 % no pior trecho: capacidade × 1,20 e custo × 1,20 nesse nó, recalculado a cada onda | "A frota cresce sozinha onde esquenta: +20 % nos nós de computação acima de 70 % por 3 ondas, pagando por isso." | Autoscaling reage à carga e cobra por ela; só funciona com balanceador na frente. Coexiste com a relíquia Anel de autoscaling sob o teto ×1,45. |
| `backpressure` | Contrapressão / Backpressure | comum · 2o | seta batendo em duas barras | `downstreamOf {type: [message_queue, kafka, pub_sub]} target worker` · ganho medido | worker × 1,20 de capacidade (concorrência) | "Workers consomem 20 % mais rápido por 2 ondas." | Fila absorve o pico; quem decide se ela esvazia é a vazão do consumidor. |

#### Dados
| id | Nome PT / EN | Raridade · duração | Ícone | Pré-requisito · útil quando | Efeito no motor | Texto ao jogador | Lição |
| -- | ------------ | ------------------ | ----- | --------------------------- | --------------- | ---------------- | ----- |
| `right_index` | Índice certeiro / The right index | rara · 3o | mira (círculo, ponto e quatro traços) | `has sql_db` · ganho medido | `serviceMultiplierByNode × 0,75` nos SQL (capacidade efetiva ≈ +33 %); com Índice esquecido ativo, multiplica por cima (×3 → ×2,25) | "Consultas do SQL ficam 25 % mais rápidas por 3 ondas." | Um índice certo vale mais que mais hardware, e é o primeiro lugar a olhar quando o banco esquenta. |
| `warm_cache` | Cache quente / Warm cache | comum · 2o | chama dentro de losango | `onPath {type: cache_redis} read` com `hitRate ≤ 95` · ganho medido | taxa de miss × 0,75 no cache (hit 90 % → 92,5 %); não vale durante a Avalanche (hit forçado a 0) | "O cache erra 25 % menos por 2 ondas." | Cache quente reduz leitura no banco, mas não salva quem está preso nas escritas, nem um cache que esfriou de vez. |

#### Tráfego
| id | Nome PT / EN | Raridade · duração | Ícone | Pré-requisito · útil quando | Efeito no motor | Texto ao jogador | Lição |
| -- | ------------ | ------------------ | ----- | --------------------------- | --------------- | ---------------- | ----- |
| `feature_flag` | Feature flag / Feature flag | comum · 2o | bandeira num mastro | `round {min: 3}` · ganho medido | `ingressMultiplier × 0,87` (a feature mais cara fica desligada) | "Desliga a feature mais pesada: 13 % menos carga por 2 ondas." | Degradar com elegância: perder um recurso secundário é melhor que derrubar o principal. |
| `canary` | Canary / Canary | rara · 1 onda | pássaro de perfil | maldição ativa de golpe, exceto Zona fora do ar e Região inteira caiu, + `has load_balancer` · ganho medido | o primeiro golpe elegível da onda (menor início; empate pela ordem do catálogo) vale com `scaleChaosEffects(fx, 0,25)`; transforms aplicam 25 % do efeito (hit 90 % sob Avalanche vira 67,5 %) | "O próximo golpe acerta só um quarto do tráfego." | Liberar para poucos primeiro limita o raio de explosão de qualquer problema. |
| `circuit_breaker_boon` | Circuit breaker / Circuit breaker | comum · 2o | chave elétrica aberta | `has {type: api_gateway, config: {retryMaxMin: 2}}` ou Tempestade de retries / Conexão instável ativa; `relicNot circuit_breaker` · ganho medido | igual à relíquia Disjuntor por 2 ondas: `retryMax ≤ 1` no gateway e erro da Conexão instável × 0,5 | "Corta retries em cascata por 2 ondas." | Retry sem limite transforma uma lentidão em queda; o disjuntor abre antes. |

#### Incidente
| id | Nome PT / EN | Raridade · duração | Ícone | Pré-requisito · útil quando | Efeito no motor | Texto ao jogador | Lição |
| -- | ------------ | ------------------ | ----- | --------------------------- | --------------- | ---------------- | ----- |
| `rollback` | Rollback / Rollback | rara · até 2o, 1 uso | relógio com seta voltando | sempre · previsão base Ferida ou Integridade ≤ 50 | a primeira onda Ferida dentro de 2 ondas perde até 25 do dano (mínimo 0); o fator `Q` continua 0,5. Consome a carga (evento `BoonConsumed`) | "A próxima onda Ferida tira até 25 a menos de Integridade. Os pontos dela continuam pela metade." | Poder voltar rápido limita o estrago, mas não apaga o incidente nem o que ele custou. |
| `runbook` | Runbook / Runbook | comum · 1 onda | livro com duas marcas de check | maldição de golpe ativa, exceto Zona fora do ar e Região inteira caiu · ganho medido | todo golpe da onda (menos esses dois) dura 12 s em vez de 20 s | "Golpes da próxima onda duram 12 s em vez de 20 s." | Procedimento escrito antes do incidente corta o tempo de mitigação. |
| `postmortem` | Post-mortem sem culpa / Blameless post-mortem | lendária · 2o | folha com canto dobrado e linhas | ≥ 1 maldição ativa que não seja Zona fora do ar nem Região inteira caiu · ganho medido | a maldição elegível de maior `perigo × grau` (empate pela ordem do catálogo) vale um grau abaixo por 2 ondas; em grau I, fica suspensa se tiver perigo ≤ 2 e vale com intensidade 50 % se tiver perigo 3. O grau guardado não muda (a Encruzilhada continua oferecendo o seguinte) e o Juramento continua | "A maldição mais forte perde um grau por 2 ondas. O Juramento continua." | Quem aprende com o incidente sem caçar culpado reduz a chance de ele voltar igual. |

#### Equipe
| id | Nome PT / EN | Raridade · duração | Ícone | Pré-requisito · útil quando | Efeito no motor | Texto ao jogador | Lição |
| -- | ------------ | ------------------ | ----- | --------------------------- | --------------- | ---------------- | ----- |
| `pair_programming` | Pair programming / Pair programming | comum · 2o | duas cabeças lado a lado | maldição ativa com efeito de erro (`poison_message`, `flaky_link`, `replica_lag`, `primary_failover`, `disk_corruption`) · ganho medido | `errorRateByNode` vindo de maldições × 0,67 (equivale a × 1,5 no budget para esses erros; a disponibilidade base das instâncias não muda) | "Erros causados por maldições caem um terço por 2 ondas." | Dois olhos pegam o defeito antes da produção; qualidade também é confiabilidade. |
| `staff_oncall` | Staff de plantão / Staff engineer on call | lendária · 2o | estrela de cinco pontas | sempre · ganho medido | o nó mais carregado do pior trecho da previsão base (utilização quantizada, empate por id) ganha capacidade × 1,40; alvo fixo na escolha, migra como o alvo de maldição | "Alguém experiente ataca o seu gargalo: +40 % no nó mais carregado por 2 ondas." | Melhorar fora do gargalo não muda nada; o ganho está em achar o nó que limita o sistema. |
| `calm_oncall` | Plantão tranquilo / Quiet on-call | comum · inst. | pager com lua | `integrityBelow 10` (Integridade ≤ máx − 10) | +15 de Integridade (até o máximo) | "+15 de Integridade agora." | Plantão sustentável é parte da confiabilidade: time esgotado erra mais. |
| `friday_freeze` | Sexta sem deploy / No-deploy Friday | comum · próxima Encruzilhada | calendário com X | `nextOfferHasDangerMin 4` (hoje há maldição elegível com perigo × grau ≥ 4) | na próxima Encruzilhada, cartas com `perigo × grau ≥ 4` saem da elegibilidade; faltando cartas, valem as universais (§5.4) | "A próxima Encruzilhada não traz catástrofe (perigo 4 ou mais)." | Congelar mudanças antes de um período crítico troca velocidade por previsibilidade. |

#### Visão
| id | Nome PT / EN | Raridade · duração | Ícone | Pré-requisito · útil quando | Efeito no motor | Texto ao jogador | Lição |
| -- | ------------ | ------------------ | ----- | --------------------------- | --------------- | ---------------- | ----- |
| `rubber_duck` | Pato de borracha / Rubber duck | comum · inst. + 1 onda | patinho de perfil | sempre · previsão base Ferida ou nó ≥ 80 % no pior trecho | revela o gargalo previsto da próxima onda: nó, segundo e utilização no pior trecho, marcados no canvas (`data-duck`); a previsão da aba Ultimato mostra números por 1 onda, como o Astrolábio. Não muda a simulação | "Mostra qual nó vai ceder na próxima onda, e em que segundo." | Explicar o problema em voz alta faz o gargalo aparecer antes de qualquer correção. |
| `load_test` | Teste de carga / Load test | comum · inst. + 2o | mostrador com ponteiro | sempre · previsão base com nó ≥ 70 % | a leitura de capacidade da faixa passa a considerar as maldições ativas (`findHeadroom` com os efeitos compostos) por 2 ondas, e mostra a carga de quebra | "A leitura de capacidade passa a contar as maldições ativas por 2 ondas." | Teste de carga com as falhas reais vale mais que o número de folga calculado no papel. |
| `accepted_answer` | Resposta aceita / Accepted answer | rara · inst. | balão de fala com check | `lockedTypeForFinding` (tipo bloqueado que resolve um achado atual, tabela §5.5) + `curseNot vendor_freeze` | desbloqueia a Runa desse tipo para sempre (com mais de um, o de maior relevância, empate pela ordem do catálogo) | "Alguém já resolveu isso: ganha a Runa <tipo>." | Problemas clássicos têm solução conhecida; reconhecer o padrão poupa reinventar. |

O nome "Stack Overflow", sugerido para esta carta, é marca de terceiro; seguindo a regra do projeto de não usar marca alheia no produto, a carta se chama **Resposta aceita**, que é a expressão que todo dev conhece de lá.

#### Economia
| id | Nome PT / EN | Raridade · duração | Ícone | Pré-requisito · útil quando | Efeito no motor | Texto ao jogador | Lição |
| -- | ------------ | ------------------ | ----- | --------------------------- | --------------- | ---------------- | ----- |
| `dark_mode` | Dark mode / Dark mode | comum · corrida | lua crescente | `purseUseMin 0,6` | custo/mês × 0,96 até o fim da corrida | "Tudo custa 4 % menos até o fim da corrida." | Economia pequena e constante soma; custo é requisito, não detalhe. |
| `cloud_credits` | Créditos de nuvem / Cloud credits | comum · 2o | nuvem com sinal de mais | `purseUseMin 0,8` e custo previsto da próxima onda ≥ 90 % do teto | teto × 1,12 por 2 ondas (multiplica com a Auditoria de custos) | "O teto de custo sobe 12 % por 2 ondas." | Crédito promocional compra tempo para otimizar, não substitui otimizar. |

Contagem: Capacidade 4, Dados 2, Tráfego 3, Incidente 3, Equipe 4, Visão 3, Economia 2 = 21 (14 comuns, 5 raras, 2 lendárias). As duas lendárias valem para um nó só (Staff) ou para uma maldição só (Post-mortem); as de vários nós ficam em ≤ +20 % e por isso são comuns ou raras. Todas as ideias pedidas estão no catálogo (Café, Pato de borracha, Pair programming, Stack Overflow como Resposta aceita, Feature flag, Rollback, Sexta sem deploy, Dark mode, Post-mortem sem culpa, Cache quente, Plantão tranquilo, Canary, Autoscaling, Índice certeiro, Circuit breaker, Runbook).

### 13.4 Pré-requisitos de estado (extensão da DSL)

As Bênçãos olham também para a corrida, não só para o grafo. Os predicados novos entram em `Pred` e são avaliados com `ctx.run` (o `RunState` no instante do sorteio):

```ts
type RunPred =
  | { curseActive: { ids?: CurseId[]; timing?: 'strike' | 'persistent' | 'progressive'; effect?: 'error' } }
  | { curseNot: CurseId }
  | { relicNot: RelicId }
  | { integrityBelow: number }          // integrity.value ≤ max − n
  | { lockedTypeForFinding: true }      // tabela de Runas do §5.5
  | { nextOfferHasDangerMin: number };  // elegíveis hoje com perigo × grau ≥ n

interface BoonDef {
  id: BoonId; family: BoonFamily; rarity: 'common' | 'rare' | 'legendary'; minRound: number;
  duration: { kind: 'instant' } | { kind: 'waves'; n: number } | { kind: 'run' } | { kind: 'nextOffer' };
  charges?: number;                     // Rollback: 1
  prereq: Pred;                         // grafo + corrida
  useful: 'wave' | 'risk' | 'forecast' | 'integrity' | 'offer' | 'rune' | 'purse';
  counters?: CurseId[];                 // relevância ×1,5
  scope: 'global' | 'targeted';
  textPt: string; textEn: string; lessonPt: string; lessonEn: string;
}
```

`describePrereq` ganha frases para os predicados novos ("Maldição de golpe ativa", "Integridade abaixo do máximo", "sem a relíquia Disjuntor"), e o Códex mostra o estado de cada Bênção com o mesmo predicado (RG-07.3 vale para Bênçãos).

### 13.5 Gerador da mão (`generateBoonOffer`)

```
se r ∉ {3,5,7,9} ∨ ofertasFeitas = 3 → sem oferta
chance = 35 + (ultimaOnda = 'wounded' ? 20 : 0)
garantida = (r ≥ 5 ∧ ofertasFeitas = 0)
se ¬garantida ∧ floor(stream(seed,'boon',r)() × 100) ≥ chance → sem oferta

livresComDuração = 2 − |boons com duração ativos|
candidatas = BOONS.filter(b =>
  b.minRound ≤ r+1 ∧ ¬ativa(b) ∧ matches(b.prereq, ctx)
  ∧ (b.duration.kind = 'instant' ∨ livresComDuração > 0))
para cada candidata (até 6, pela ordem de peso): preview + governador (13.6)
úteis = candidatas com preview útil pela regra `useful`
w(b) = round(RARITY_W_BOON[raridade][r] × relevância × repetição)

RARITY_W_BOON   r=3   r=5   r=7   r=9
  comum         100    90    80    70
  rara           30    50    60    60
  lendária        0    10    20    30

relevância = 1 × 1,5 se toca o nó mais carregado da previsão base ou contraria maldição ativa (`counters`)
               × 1,25 se a família casa com um achado do analyzeTopology
repetição  = 0,25 se esteve na última mão de Bênção e não foi escolhida

rng = stream(seed,'boon-offer',r)
até 20 tentativas: mão = weightedSampleWithoutReplacement(úteis, w, min(3,|úteis|), rng)
  aceitar se famílias distintas ∧ lendárias ≤ 1
relaxar: (1) famílias distintas; nunca relaxa "≤ 1 lendária"
```

| Achado | Famílias com ×1,25 |
| ------ | ------------------ |
| `BOTTLENECK` em computação, `SPOF` | Capacidade, Equipe |
| `BOTTLENECK` em store, `MISSING_CACHE`, `HOT_PARTITION` | Dados |
| `NO_LB`, `QUEUE_BACKLOG` | Tráfego |
| `OVERPROVISION` | Economia |
| qualquer achado `critical` | Visão |

Regras de utilidade (todas sobre valores quantizados, §5.7):

| `useful` | Útil quando |
| -------- | ----------- |
| `wave` | na próxima onda, com a Bênção, o dano cai **ou** o pico de utilização cai ≥ 3 pp **ou** o error budget cai ≥ 5 pp **ou** os segundos acima do p99 caem |
| `risk` | previsão base Ferida ou Integridade ≤ 50 |
| `forecast` | previsão base Ferida ou pico ≥ 80 % (Pato) / ≥ 70 % (Teste de carga) |
| `integrity` | Integridade ≤ máx − 10 |
| `offer` | `nextOfferHasDangerMin` vale |
| `rune` | `lockedTypeForFinding` vale |
| `purse` | uso do teto na última onda ≥ limiar da Bênção |

O "nunca inútil" sai daqui: Cache quente no desenho do exemplo (13.8) não entra porque o Postgres está preso nas escritas e o pico não muda.

### 13.6 Impacto previsto e governador

Igual às cartas da Encruzilhada (§5.6): para cada candidata o gerador roda `runWave` com o desenho selado, a carga da **próxima** rodada, as maldições, relíquias e Bênçãos ativas, mais a candidata. Guarda `{outcome, damage, hottest}` e a diferença para a previsão base. A carta mostra a troca em uma linha ("Ferida −65 → Limpa") e o motivo em outra ("Postgres 111 % → 97 % no pior trecho"). Bênçãos sem efeito na onda mostram o efeito delas ("Integridade 55 → 70", "Runa: Message Queue, resolve QUEUE_BACKLOG", "Revela: Postgres aos 25 s").

**Governador (teto de força):** `ganho = picoBase / picoComBênção`, em centésimos. Se `ganho > 1,45` (ou `> 1,20` para Bênçãos que valem em vários nós), a intensidade da Bênção cai para 75 % e depois 50 % (`scaleChaosEffects` e transforms na mesma proporção) até caber; a intensidade escolhida vai na carta ("intensidade 75 %") e no `ActiveBoon`. Bênçãos que só mudam dano (Rollback), economia, informação ou Integridade ficam fora do governador, com seus números fixos no catálogo, já dentro dos limites do 13.2 item 11.

Custo: até 6 previews de onda por oferta (≤ 13 avaliações cada), no máximo 3 ofertas por corrida. Roda no mesmo `requestIdleCallback`/Web Worker da Encruzilhada.

### 13.7 Modelo, comandos e eventos

```ts
interface RunState { /* … §2.2 … */
  status: 'building' | 'crossroads' | 'blessing' | 'ended';
  boonOffer: BoonOffer | null;
  boons: ActiveBoon[];
  boonHistory: BoonId[][];             // mãos anteriores (repetição)
  boonOffersMade: number;              // ≤ 3
  frozenNextOffer: boolean;            // Sexta sem deploy
}
interface ActiveBoon { boonId: BoonId; from: number; until: number | null; charges: number | null; intensity: 100 | 75 | 50; targetNodeId: string | null }
interface BoonOffer { round: number; guaranteed: boolean; cards: BoonCard[] /* 1..3 */ }
interface BoonCard { boonId: BoonId; intensity: 100 | 75 | 50; targetNodeId: string | null; targetLabel: string | null;
  preview: { before: { outcome; damage; hottest }; after: { outcome; damage; hottest } } | { text: string } }

type RunCommand = /* … */ | { kind: 'bless'; index: 0 | 1 | 2 | null; offered: BoonId[] };   // null = seguir sem bênção
```

- Invariantes novas: **I8** `status = 'blessing' ⇔ boonOffer ≠ null`; **I9** no máximo 2 `ActiveBoon` de efeito com duração (`waves` ou `run`; as de Visão, que só mostram informação, não contam) e nenhum `boonId` repetido; **I10** `boonOffersMade ≤ 3`; **I11** `crossroads` e `blessing` nunca na mesma rodada.
- Fluxo: `seal` → onda → se rodada de Encruzilhada, `crossroads`; senão, se `generateBoonOffer` devolve mão, `blessing`; senão `building`. Ao fim de cada onda, Bênçãos com `until = round` expiram (`BoonExpired`).
- Eventos: `BoonOffered` (round, ids, guaranteed), `BoonGranted` (id, intensity, target), `BoonSkipped` (round, pontos), `BoonConsumed` (Rollback), `BoonExpired`.
- Rejeições: `NOT_AT_BLESSING`, `BOON_MISMATCH` (mão recalculada ≠ `offered`), `INVALID_INDEX`.
- `__GAME_STATE__.rogue += { boons: [{id, until, charges}], boonOffer: [ids] | null }`.

### 13.8 Exemplo medido (os números do mockup)

Desenho do §7.1b (Cliente → LB → App ×5 → Redis hit 90 % e Postgres 2 shards, fator 3), fim da rodada 5, próxima onda 6 a **6.400 RPS**, com Viralizou I (golpe 12–32 s, 9.600 RPS) e Avalanche no cache I (golpe 25–45 s, hit 0). Instantes de golpe de exemplo. Medido com `medir-bencaos.mjs` no motor atual, capacidades emuladas no perfil do componente (T2 ainda não existe), dano pela fórmula da spec §5.6:

| Situação | Error budget | p99 > 300 ms | Pico | Dano |
| -------- | ------------ | ------------ | ---- | ---- |
| Sem Bênção | 323 % | 20 s | Postgres 111 % | **Ferida −65** |
| Feature flag (carga × 0,87) | 22 % | 0 s | Postgres 97 % | **Limpa** |
| Staff de plantão no Postgres (× 1,40) | 22 % | 20 s | App 96 % | Ferida −20 |
| Índice certeiro | 22 % | 20 s | App 96 % | Ferida −20 |
| Café (App × 1,15) | 323 % | 0 s | Postgres 111 % | Ferida −45 |
| Staff no App (se mirasse o nó errado) | 323 % | 7 s | Postgres 111 % | Ferida −55 |
| Cache quente (hit 92,5 %) | 323 % | 20 s | Postgres 111 % | Ferida −65 → **inútil, fora da mão** |
| Rollback | 323 % | 20 s | Postgres 111 % | Ferida −40 (25 a menos), pontos × 0,5 |

Com o dano proposto em `BALANCEAMENTO.md` §6 e §10 (budget logarítmico, 6 s de tolerância no p99, ruleset v2), a onda sem Bênção daria −40 em vez de −65 (queima 3,2× → 25; 20 s acima do p99 → 15) e Staff/Índice dariam −15; a ordem das cartas não muda.

Leituras que viraram regra: a comum certa (Feature flag) vence a lendária neste desenho, por isso a carta mostra o impacto em vez de deixar a raridade decidir; Staff mira o nó mais carregado do **pior trecho** (no App ele quase não ajuda); Cache quente não muda nada aqui porque o SQL está preso nas escritas, e o filtro de utilidade tira a carta. Governador: Feature flag 111/97 = 1,14 e Staff 111/96 = 1,16, ambos abaixo de 1,45.

Custo da onda 6 no exemplo: $4.903 sem Bênção; com Dark mode ativo desde a rodada 3, $4.707 (× 0,96) contra teto $6.360 (74 %, `E = 1,1`). Pontos previstos da onda 6 com Feature flag: `floor(100 × 6 × 1,75 × 1 × 1,1) = 1.155`.

### 13.9 Pontuação e eficiência

- Bênçãos não entram em `M`: o multiplicador continua sendo o risco das maldições. Exceção coerente: o Post-mortem sem culpa baixa o grau efetivo, e `M` usa o grau efetivo enquanto ele vale (menos risco, menos prêmio).
- `E` usa o custo com os modificadores de Bênção (Pré-escala e Autoscaling encarecem, Dark mode barateia, Créditos de nuvem sobem o teto). Feature flag não baixa o custo: o custo sai da carga cheia da rodada, sem modificadores de carga (§4, passo 7).
- Rollback tira até 25 do dano mas mantém `Q = 0,5`: a onda continua Ferida no histórico e no ranking (desempate por rodadas Feridas, RG-09.5).
- Pular soma `10 × r` ao Espólio. A tela final lista as Bênçãos usadas.
- Conquista nova `rogue_ascetic` ("Asceta"): vencer recusando todas as Bênçãos oferecidas, com pelo menos 2 oferecidas. XP fixo 50.

### 13.10 Determinismo e replay

- Fluxos novos: `boon` (chance), `boon-offer` (mão), `boon-target` (não usado na v1; o alvo do Staff é determinístico pelo pico). Nada de `Math.random` nem relógio.
- Tudo o que decide a mão é quantizado como no §5.7: pico em centésimos, dano em múltiplos de 5, pesos inteiros.
- O comando `bless` leva `offered`; o servidor recalcula a mão e exige igualdade (`BOON_MISMATCH`). O limite de 40 comandos do §9.1 continua folgado (10 `seal` + 4 `choose` + 3 `bless` + rerolls + saque).
- O ruleset v1 ainda não foi publicado, então as Bênçãos entram nele (`ROGUE_RULES_V1.boons`). Depois de publicado, mudar chance, teto ou catálogo cria v2.

### 13.11 Interações com relíquias e maldições

| Combinação | Regra |
| ---------- | ----- |
| Rollback × onda Ferida | −25 de dano (mínimo 0) na primeira onda Ferida dentro de 2 ondas, contando o dano por custo acima do teto; `Q` continua 0,5 |
| Runbook, Canary × golpes | Runbook encurta todos os golpes da onda para 12 s; Canary reduz só o primeiro a 25 %. Se os dois estiverem ativos, o primeiro golpe dura 12 s a 25 % |
| Post-mortem × Juramento | a maldição suspensa continua presa à âncora; o grau guardado não muda |
| Índice certeiro × Índice esquecido | multiplica por cima (×3 → ×2,25); relevância ×1,5 |
| Cache quente × Avalanche no cache | sem efeito durante o golpe (hit 0 vence); Cache quente não é oferecido como contramedida da Avalanche |
| Feature flag × Viralizou, Enxame de bots | multiplica a carga em todos os trechos; relevância ×1,5 |
| Circuit breaker × relíquia Disjuntor | não é oferecido a quem tem a relíquia (seria inútil) |
| Autoscaling × relíquia Anel de autoscaling | multiplicam; a Bênção fica em ×1,20 e a relíquia, permanente e paga com maldição, fica fora do teto das Bênçãos |
| Resposta aceita × Fornecedor exclusivo | não é oferecida enquanto a maldição estiver ativa |
| Sexta sem deploy × Encruzilhada | só a próxima; cartas de perigo × grau ≥ 4 saem, universais completam |
| Créditos de nuvem × Auditoria de custos | teto × 1,12 × 0,85 |
| Pato de borracha × Astrolábio | independentes: o Astrolábio dá números nas cartas da Encruzilhada, o Pato dá números na previsão da onda |

### 13.12 UI

- **Tela "Bênção"** (mockup `bencao.html`): mesma estrutura da Encruzilhada, mais leve. Título "Bênção", uma frase com o porquê ("A semente trouxe uma ajuda para a onda 6. Escolha uma ou siga sem."), as cartas num `radiogroup` com ícone, nome, raridade (palavra + cor), família, duração (texto + marcação das ondas cobertas), efeito, impacto previsto e a lição em uma linha. Rodapé: "Seguir sem bênção · +50 no Espólio" (secundária) e "Aceitar <nome>" (principal, pergaminho). Esc não fecha; seguir sem bênção é a saída explícita. Uma linha discreta explica a carta que ficou fora quando o filtro de utilidade tirou uma das comuns mais prováveis.
- **HUD** (mockup `bencao-hud.html`): a faixa das maldições ganha um segundo grupo "Bênçãos:" com chips (ícone, nome, "até a onda 7" / "corrida" / "1 uso"); na aba Ultimato, lista "Bênçãos ativas" e a previsão já com elas. Mobile: a faixa rola na horizontal; os chips de Bênção vêm depois dos de maldição.
- **Códex:** seção "Bênçãos" com pré-requisito em texto (gerado), efeito, lição e estado ("Pode aparecer", "Falta: <pré-requisito>", "Ativa · até a onda 7").
- Movimento reduzido: sem animação na entrada das cartas.

### 13.13 Telemetria

| Evento | Propriedades |
| ------ | ------------ |
| `rogue_boon_offer` | `round`, `ids` (até 3, por vírgula), `guaranteed` (0/1), `wounded` (0/1 da última onda) |
| `rogue_boon_pick` | `round`, `id`, `index`, `rarity`, `saved` (dano evitado previsto, múltiplo de 5) |
| `rogue_boon_skip` | `round` |
| `rogue_boon_consumed` | `id`, `round` |

Servidor, na verificação: `stats:rogue:<data>:boon:<id>`, `stats:rogue:<data>:boon_offered:<id>`, `stats:rogue:<data>:boon:skip`. Perguntas: alguma Bênção é escolhida em mais de 60 % das vezes que aparece (forte demais)? Alguma quase nunca (fraca ou texto ruim)? Quanto se pula? Vitória com e sem lendária?

### 13.14 AD-059 (proposta)

> **AD-059 · Bênçãos do Ultimato.** No fim de rodadas sem Encruzilhada (3, 5, 7 e 9), a semente pode oferecer 1 de até 3 Bênçãos: ajudas temporárias, opcionais, sorteadas por `stream(seed, 'boon', r)` com chance de 35 % (+20 pp depois de onda Ferida), garantida na rodada 5 se nenhuma veio, no máximo 3 por corrida. Encruzilhada e Bênção nunca na mesma rodada. A mão sai do desenho selado com pré-requisito declarativo e só traz Bênção com ganho medido no `runWave` da próxima onda; famílias distintas, no máximo 1 lendária. Nenhuma Bênção passa de +45 % de ganho no nó mais carregado (governador) nem mexe no desenho ou no Juramento. Tudo em `libs/shared/src/rogue`, verificado no replay pelo comando `bless` com os ids oferecidos.
