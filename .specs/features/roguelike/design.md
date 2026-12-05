# Ultimato (modo roguelike) — Design

**Spec:** `.specs/features/roguelike/spec.md` · **Tasks:** `.specs/features/roguelike/tasks.md`
**Mockups:** `docs/design/mockups/roguelike/{escolha,hud}.html`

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
7. Custo: `evaluateSimulation(g0, null)` sem caos, com descontos de relíquia por `costByNode`; teto = `600 + 0,9 × rps(r) + bonusCapUsd`, multiplicado pelos `capMultiplier` das maldições.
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
| `edge_blessing` | Bênção da borda | mágica | CDN +5 pp de hit rate; RTT extra pela metade com CDN | transform + `extraRttMs × 0,5` |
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
- **Teto `600 + 0,9 × RPS`**: o custo do motor cresce quase linear com o RPS (custo por milhão de requests domina acima de ~2k RPS). Na rodada 1 o teto é $1.500 contra $857 do inicial (sobra para o cache, +$172); na rodada 4, $3.345 contra $1.920.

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
