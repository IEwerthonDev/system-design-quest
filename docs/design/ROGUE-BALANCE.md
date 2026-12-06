# Balanceamento do Ultimato — relatório dos bots

> Gerado por `npx tsx scripts/rogue-sim.ts --seeds 200` (ruleset `v2`). Não edite à mão: rode o script de novo.

Ruleset `v2`: carga `1000 × 1,45^(r−1)`, Tesouro (teto) `300 + 0,35 × rps` + bônus, SLO 99,5 % / p99 300 ms, Integridade 100.
200 sementes por bot (sementes `7919 × i`), 4 bots, mais a mesma rodada sem Bênçãos: 52,4 s no total (idle 4,8 s, greedy 8,9 s, cache-first 8,4 s, textbook 7,6 s).

## Bots

- `idle`: sela o desenho inicial (Cliente → LB → App ×2 → SQL) todas as rodadas.
- `greedy`: soma uma unidade no nó mais quente (réplica; no SQL, réplica de leitura até 3 e depois shard) enquanto a previsão da onda está Ferida e o custo cabe no Tesouro.
- `cache-first`: põe Cache assim que a runa existe e depois faz o `greedy`.
- `textbook`: (o LB já vem no desenho inicial) tenta Cache → réplicas do SQL → fila → CDN → shards, guarda cada passo que cabe no Tesouro e não piora a previsão, depois `greedy`.
- Todos: na Encruzilhada escolhem o "mal menor" (menor dano previsto na próxima onda; empate → maior perigo); sacam quando até o mal menor quebraria a corrida (o `idle` nunca saca). Bênção: a de maior dano evitado, ou pulam se nenhuma evita dano (T27).

## Resultado por bot

| Bot | Vitória | Saque | Quebra | Rodada da quebra (mediana) | Rodada do saque (mediana) | Ondas Limpas | Pontuação média |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0% | 0% | 100% | 5 | — | 59% | 421 |
| `greedy` | 29% | 31% | 40% | 6 | 6 | 82% | 5985 |
| `cache-first` | 34% | 31% | 36% | 6 | 6 | 83% | 6694 |
| `textbook` | 24% | 52% | 24% | 6 | 6 | 82% | 5272 |

### Rodada em que a corrida termina (todas as causas)

| Bot | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0 | 0 | 0 | 11 | 124 | 65 | 0 | 0 | 0 | 0 |
| `greedy` | 0 | 0 | 0 | 1 | 0 | 87 | 0 | 27 | 0 | 85 |
| `cache-first` | 0 | 0 | 0 | 1 | 0 | 83 | 0 | 25 | 0 | 91 |
| `textbook` | 0 | 0 | 0 | 30 | 0 | 83 | 0 | 34 | 0 | 53 |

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
| `idle` | 55 % | 0% | 0 |
| `greedy` | 72 % | 17% | 0 |
| `cache-first` | 72 % | 16% | 0 |
| `textbook` | 86 % | 18% | 0 |

## Maldições: pick rate e dano previsto ao escolher

Pick rate = escolhida ÷ oferecida (todas as mãos de todos os bots). Dano = dano marginal da maldição na previsão da onda seguinte, no momento da escolha.

| Maldição | Oferecida | Escolhida | Pick rate | Dano médio | Dano máx. no grau I (`textbook`) |
| --- | --- | --- | --- | --- | --- |
| `az_outage` | 43 | 23 | 53% | 0,3 | 6 |
| `bad_peering` | 395 | 30 | 8% | 0,0 | 0 |
| `bot_swarm` | 304 | 45 | 15% | 0,3 | 15 |
| `cache_node_loss` | 9 | 7 | 78% | 0,0 | 0 |
| `cache_stampede` | 13 | 10 | 77% | 1,9 | 0 |
| `cdn_purge` | 5 | 1 | 20% | 35,0 | 35 |
| `cfo_audit` | 256 | 113 | 44% | 0,0 | 0 |
| `crash_compute` | 495 | 34 | 7% | 36,9 | 57 |
| `disk_corruption` | 213 | 18 | 8% | 0,0 | — |
| `eviction_storm` | 20 | 2 | 10% | 0,0 | 0 |
| `flaky_link` | 474 | 54 | 11% | 4,1 | 41 |
| `healthcheck_off` | 377 | 27 | 7% | 0,8 | 9 |
| `hot_key` | 154 | 38 | 25% | 0,0 | 0 |
| `iops_ceiling` | 218 | 128 | 59% | 0,5 | 60 |
| `latency_slo` | 674 | 448 | 66% | 0,0 | 0 |
| `memory_leak` | 404 | 179 | 44% | 0,5 | 43 |
| `missing_index` | 648 | 70 | 11% | 0,9 | 60 |
| `noisy_neighbor` | 578 | 275 | 48% | 0,3 | 60 |
| `primary_failover` | 145 | 83 | 57% | 1,1 | 41 |
| `replica_lag` | 304 | 110 | 36% | 0,5 | 43 |
| `sla_contract` | 133 | 95 | 71% | 0,8 | 0 |
| `traffic_surge` | 379 | 50 | 13% | 4,6 | 0 |
| `vendor_freeze` | 19 | 2 | 11% | 0,0 | — |
| `write_burst` | 301 | 110 | 37% | 0,5 | 60 |
| `zombie_instance` | 426 | 149 | 35% | 0,6 | 5 |

## Bênçãos (T27)

| Bênção | Oferecida | Escolhida | Pick rate |
| --- | --- | --- | --- |
| `accepted_answer` | 125 | 0 | 0% |
| `autoscaling` | 76 | 29 | 38% |
| `calm_oncall` | 111 | 0 | 0% |
| `canary` | 10 | 4 | 40% |
| `circuit_breaker_boon` | 15 | 7 | 47% |
| `coffee` | 224 | 81 | 36% |
| `dark_mode` | 253 | 0 | 0% |
| `feature_flag` | 475 | 132 | 28% |
| `friday_freeze` | 398 | 0 | 0% |
| `load_test` | 284 | 0 | 0% |
| `pair_programming` | 64 | 7 | 11% |
| `postmortem` | 7 | 5 | 71% |
| `pre_scale` | 177 | 69 | 39% |
| `right_index` | 270 | 116 | 43% |
| `rollback` | 241 | 0 | 0% |
| `rubber_duck` | 264 | 0 | 0% |
| `runbook` | 37 | 13 | 35% |
| `staff_oncall` | 24 | 7 | 29% |
| `warm_cache` | 8 | 0 | 0% |

| Bot | Rodada final média com Bênçãos | Sem Bênçãos (sempre pula) | Pulos com Bênçãos |
| --- | --- | --- | --- |
| `idle` | 5,27 | 5,11 | 62 |
| `greedy` | 7,96 | 7,74 | 167 |
| `cache-first` | 8,06 | 7,80 | 161 |
| `textbook` | 7,10 | 7,06 | 161 |

## Metas do design §7.2

| Meta | Medido | Situação |
| --- | --- | --- |
| `idle` quebra até a rodada 5 em todas as sementes | 135/200 terminam até a R5 (100% quebradas) | **não cumpre** |
| `greedy` passa da rodada 6 na maioria, raramente vence | 56% passam da R6; 29% vencem | **não cumpre** |
| `textbook` vence numa fração pequena, só com males menores | 24% vencem; sempre o mal menor: sim | cumpre |
| Nenhuma maldição isolada > 40 de dano no `textbook` grau I | máximo 60 | **não cumpre** |

## Leitura

- Com o Tesouro do `v2` o teto para o `greedy` em 17 % das ondas e ele vence 29% das corridas só somando réplicas onde a previsão da aba Ultimato aponta. O `idle` sempre quebra, então a corrida não é trivial; os bots têm previsão perfeita e tentam até 14 vezes por rodada, então a taxa de vitória de quem joga de verdade deve ser menor.
- O teto era `400 + 0,5 × rps` (o `greedy` vencia 65 %, o `textbook` 56 %). Como o Ultimato nunca foi jogado no ar (UI atrás de `VITE_ULTIMATUM_ENABLED`), não há corrida gravada para preservar e o `v2` foi alterado no lugar, sem `v3`. Rode com `--proposal-cap 400,0.5` para comparar com o teto antigo.
- Os bônus de Tesouro ficaram como estavam: a recompensa "Tesouro: +$X" é fixa por perigo e rodada e os Créditos de nuvem multiplicam o teto (×1,12), e nenhuma linha deste relatório aponta excesso (dano de custo 0, `greedy` perto do alvo). Se o Tesouro ganho começar a anular o teto, o ajuste previsto é ×0,7 na recompensa.
- Bênçãos sem efeito na previsão da onda (as de Integridade, runa, Encruzilhada e carga de Rollback) aparecem com 0 % porque o bot só escolhe pelo dano evitado previsto; isso é limite do bot, não prova de Bênção fraca.
- O `cache-first` quase não difere do `greedy` porque a runa de Cache depende da recompensa da carta, e os bots escolhem pelo mal menor, não pela recompensa.

Decisão do usuário (sessão 11): teto 300 + 0,35×rps.
