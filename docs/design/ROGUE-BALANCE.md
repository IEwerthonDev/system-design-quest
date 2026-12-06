# Balanceamento do Ultimato — relatório dos bots

> Gerado por `npx tsx scripts/rogue-sim.ts --seeds 200` (ruleset `v2`). Não edite à mão: rode o script de novo.

Ruleset `v2`: carga `1000 × 1,45^(r−1)`, Tesouro (teto) `300 + 0,35 × rps` + bônus, SLO 99,5 % / p99 300 ms, Integridade 100.
200 sementes por bot (sementes `7919 × i`), 4 bots, mais a mesma rodada sem Bênçãos: 139,8 s no total (idle 9,3 s, greedy 20,5 s, cache-first 27,5 s, textbook 20,8 s).

## Bots

- `idle`: sela o desenho inicial (Cliente → LB → App ×3 de 2 vCPU → SQL com réplica) todas as rodadas.
- `greedy`: soma uma unidade no nó mais quente (réplica; no SQL, réplica de leitura até 3 e depois shard) enquanto a previsão da onda está Ferida e o custo cabe no Tesouro.
- `cache-first`: põe Cache assim que a runa existe e depois faz o `greedy`.
- `textbook`: (o LB já vem no desenho inicial) tenta Cache → réplicas do SQL → fila → CDN → shards, guarda cada passo que cabe no Tesouro e não piora a previsão, depois `greedy`.
- Todos: na Encruzilhada escolhem o "mal menor" (menor dano previsto na próxima onda; empate → maior perigo); sacam quando até o mal menor quebraria a corrida (o `idle` nunca saca). Bênção: a de maior dano evitado, ou pulam se nenhuma evita dano (T27).

## Resultado por bot

| Bot | Vitória | Saque | Quebra | Rodada da quebra (mediana) | Rodada do saque (mediana) | Ondas Limpas | Pontuação média |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0% | 0% | 100% | 5 | — | 59% | 399 |
| `greedy` | 24% | 36% | 40% | 8 | 6 | 76% | 5134 |
| `cache-first` | 27% | 38% | 36% | 8 | 6 | 77% | 5660 |
| `textbook` | 21% | 39% | 40% | 8 | 6 | 77% | 4880 |

### Rodada em que a corrida termina (todas as causas)

| Bot | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0 | 0 | 0 | 10 | 151 | 39 | 0 | 0 | 0 | 0 |
| `greedy` | 0 | 0 | 0 | 5 | 0 | 72 | 0 | 46 | 0 | 77 |
| `cache-first` | 0 | 0 | 0 | 5 | 0 | 71 | 0 | 42 | 0 | 82 |
| `textbook` | 0 | 0 | 0 | 5 | 0 | 71 | 0 | 55 | 0 | 69 |

## Tesouro (teto de custo)

| Rodada | RPS | Teto sem bônus |
| --- | --- | --- |
| 1 | 1000 | $650 |
| 2 | 1450 | $808 |
| 3 | 2100 | $1035 |
| 4 | 3050 | $1368 |
| 5 | 4400 | $1840 |
| 6 | 6400 | $2540 |
| 7 | 9300 | $3555 |
| 8 | 13500 | $5025 |
| 9 | 19550 | $7143 |
| 10 | 28350 | $10223 |

| Bot | Custo/teto médio | Ondas em que o teto parou o bot | Dano de custo (total) |
| --- | --- | --- | --- |
| `idle` | 71 % | 0% | 0 |
| `greedy` | 80 % | 19% | 0 |
| `cache-first` | 80 % | 18% | 0 |
| `textbook` | 88 % | 20% | 0 |

## Maldições: pick rate e dano previsto ao escolher

Pick rate = escolhida ÷ oferecida (todas as mãos de todos os bots). Dano = dano marginal da maldição na previsão da onda seguinte, no momento da escolha.

| Maldição | Oferecida | Escolhida | Pick rate | Dano médio | Dano máx. no grau I (`textbook`) |
| --- | --- | --- | --- | --- | --- |
| `az_outage` | 41 | 26 | 63% | 0,0 | 0 |
| `bad_peering` | 381 | 46 | 12% | 0,0 | 0 |
| `bot_swarm` | 274 | 29 | 11% | -0,0 | 0 |
| `cache_node_loss` | 10 | 6 | 60% | 0,0 | 0 |
| `cache_stampede` | 14 | 9 | 64% | 0,0 | 0 |
| `cdn_purge` | 4 | 1 | 25% | 0,0 | 0 |
| `cfo_audit` | 430 | 253 | 59% | 0,0 | 0 |
| `crash_compute` | 532 | 42 | 8% | 22,9 | 40 |
| `disk_corruption` | 390 | 77 | 20% | 7,2 | 45 |
| `eviction_storm` | 34 | 12 | 35% | 0,4 | 0 |
| `flaky_link` | 456 | 78 | 17% | 5,6 | 41 |
| `healthcheck_off` | 392 | 15 | 4% | 12,0 | 15 |
| `hot_key` | 120 | 29 | 24% | 0,0 | 0 |
| `iops_ceiling` | 158 | 106 | 67% | 0,1 | 0 |
| `latency_slo` | 566 | 370 | 65% | 0,0 | 0 |
| `memory_leak` | 431 | 76 | 18% | 1,0 | 0 |
| `missing_index` | 557 | 93 | 17% | 3,1 | 72 |
| `noisy_neighbor` | 551 | 268 | 49% | 0,2 | 0 |
| `primary_failover` | 144 | 75 | 52% | 0,0 | 0 |
| `replica_lag` | 416 | 49 | 12% | 5,4 | 5 |
| `sla_contract` | 156 | 116 | 74% | 0,1 | 6 |
| `traffic_surge` | 400 | 81 | 20% | 7,3 | 74 |
| `vendor_freeze` | 42 | 14 | 33% | 0,0 | 0 |
| `write_burst` | 257 | 91 | 35% | 0,0 | 0 |
| `zombie_instance` | 441 | 212 | 48% | 0,0 | 0 |

## Bênçãos (T27)

| Bênção | Oferecida | Escolhida | Pick rate |
| --- | --- | --- | --- |
| `accepted_answer` | 177 | 0 | 0% |
| `autoscaling` | 228 | 0 | 0% |
| `calm_oncall` | 119 | 0 | 0% |
| `canary` | 16 | 5 | 31% |
| `coffee` | 301 | 85 | 28% |
| `feature_flag` | 448 | 85 | 19% |
| `friday_freeze` | 401 | 0 | 0% |
| `pair_programming` | 66 | 22 | 33% |
| `postmortem` | 30 | 7 | 23% |
| `pre_scale` | 214 | 67 | 31% |
| `right_index` | 133 | 9 | 7% |
| `rollback` | 221 | 0 | 0% |
| `rubber_duck` | 368 | 0 | 0% |
| `runbook` | 53 | 15 | 28% |
| `spot_instances` | 324 | 0 | 0% |
| `staff_oncall` | 38 | 18 | 47% |
| `warm_cache` | 4 | 0 | 0% |

| Bot | Rodada final média com Bênçãos | Sem Bênçãos (sempre pula) | Pulos com Bênçãos |
| --- | --- | --- | --- |
| `idle` | 5,14 | 4,94 | 41 |
| `greedy` | 7,95 | 7,95 | 235 |
| `cache-first` | 8,01 | 8,03 | 235 |
| `textbook` | 7,88 | 7,88 | 223 |

## Metas do design §7.2

| Meta | Medido | Situação |
| --- | --- | --- |
| `idle` quebra até a rodada 5 em todas as sementes | 161/200 terminam até a R5 (100% quebradas) | **não cumpre** |
| `greedy` passa da rodada 6 na maioria, raramente vence | 62% passam da R6; 24% vencem | **não cumpre** |
| `textbook` vence numa fração pequena, só com males menores | 21% vencem; sempre o mal menor: sim | cumpre |
| Nenhuma maldição isolada > 40 de dano no `textbook` grau I | máximo 74 | **não cumpre** |

## Leitura

- Com o Tesouro do `v2` o teto para o `greedy` em 19 % das ondas e ele vence 24% das corridas só somando réplicas onde a previsão da aba Ultimato aponta. O `idle` sempre quebra, então a corrida não é trivial; os bots têm previsão perfeita e tentam até 14 vezes por rodada, então a taxa de vitória de quem joga de verdade deve ser menor.
- O teto era `400 + 0,5 × rps` (o `greedy` vencia 65 %, o `textbook` 56 %). Como o Ultimato nunca foi jogado no ar (UI atrás de `VITE_ULTIMATUM_ENABLED`), não há corrida gravada para preservar e o `v2` foi alterado no lugar, sem `v3`. Rode com `--proposal-cap 400,0.5` para comparar com o teto antigo.
- Os bônus de Tesouro ficaram como estavam: a recompensa "Tesouro: +$X" é fixa por perigo e rodada e os Créditos de nuvem multiplicam o teto (×1,12), e nenhuma linha deste relatório aponta excesso (dano de custo 0, `greedy` perto do alvo). Se o Tesouro ganho começar a anular o teto, o ajuste previsto é ×0,7 na recompensa.
- Bênçãos sem efeito na previsão da onda (as de Integridade, runa, Encruzilhada e carga de Rollback) aparecem com 0 % porque o bot só escolhe pelo dano evitado previsto; isso é limite do bot, não prova de Bênção fraca.
- O `cache-first` quase não difere do `greedy` porque a runa de Cache depende da recompensa da carta, e os bots escolhem pelo mal menor, não pela recompensa.

Decisão do usuário (sessão 11): teto 300 + 0,35×rps.
