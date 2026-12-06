# Balanceamento do Ultimato — relatório dos bots

> Gerado por `npx tsx scripts/rogue-sim.ts --seeds 200` (ruleset `v2`). Não edite à mão: rode o script de novo.

Ruleset `v2`: carga `1000 × 1,45^(r−1)`, Tesouro (teto) `300 + 0,35 × rps` + bônus, SLO 99,5 % / p99 300 ms, Integridade 100.
200 sementes por bot (sementes `7919 × i`), 4 bots, mais a mesma rodada sem Bênçãos: 73,0 s no total (idle 4,2 s, greedy 14,8 s, cache-first 16,3 s, textbook 10,1 s).

## Bots

- `idle`: sela o desenho inicial (Cliente → LB → App ×2 → SQL) todas as rodadas.
- `greedy`: soma uma unidade no nó mais quente (réplica; no SQL, réplica de leitura até 3 e depois shard) enquanto a previsão da onda está Ferida e o custo cabe no Tesouro.
- `cache-first`: põe Cache assim que a runa existe e depois faz o `greedy`.
- `textbook`: (o LB já vem no desenho inicial) tenta Cache → réplicas do SQL → fila → CDN → shards, guarda cada passo que cabe no Tesouro e não piora a previsão, depois `greedy`.
- Todos: na Encruzilhada escolhem o "mal menor" (menor dano previsto na próxima onda; empate → maior perigo); sacam quando até o mal menor quebraria a corrida (o `idle` nunca saca). Bênção: a de maior dano evitado, ou pulam se nenhuma evita dano (T27).

## Resultado por bot

| Bot | Vitória | Saque | Quebra | Rodada da quebra (mediana) | Rodada do saque (mediana) | Ondas Limpas | Pontuação média |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0% | 0% | 100% | 5 | — | 59% | 423 |
| `greedy` | 32% | 36% | 33% | 8 | 6 | 82% | 6596 |
| `cache-first` | 38% | 33% | 30% | 8 | 6 | 83% | 7353 |
| `textbook` | 24% | 39% | 38% | 8 | 6 | 80% | 5221 |

### Rodada em que a corrida termina (todas as causas)

| Bot | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0 | 0 | 0 | 18 | 109 | 73 | 0 | 0 | 0 | 0 |
| `greedy` | 0 | 0 | 0 | 4 | 0 | 64 | 0 | 48 | 0 | 84 |
| `cache-first` | 0 | 0 | 0 | 4 | 0 | 60 | 0 | 42 | 0 | 94 |
| `textbook` | 0 | 0 | 0 | 7 | 0 | 71 | 0 | 57 | 0 | 65 |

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
| `textbook` | 86 % | 20% | 0 |

## Maldições: pick rate e dano previsto ao escolher

Pick rate = escolhida ÷ oferecida (todas as mãos de todos os bots). Dano = dano marginal da maldição na previsão da onda seguinte, no momento da escolha.

| Maldição | Oferecida | Escolhida | Pick rate | Dano médio | Dano máx. no grau I (`textbook`) |
| --- | --- | --- | --- | --- | --- |
| `az_outage` | 72 | 50 | 69% | 0,3 | 17 |
| `bad_peering` | 395 | 47 | 12% | 0,0 | 0 |
| `bot_swarm` | 278 | 55 | 20% | 0,0 | 0 |
| `cache_node_loss` | 5 | 2 | 40% | 0,0 | 0 |
| `cache_stampede` | 15 | 13 | 87% | 0,0 | 0 |
| `cdn_purge` | 2 | 0 | 0% | — | — |
| `cfo_audit` | 255 | 112 | 44% | 0,0 | 0 |
| `crash_compute` | 499 | 40 | 8% | 31,1 | 40 |
| `disk_corruption` | 440 | 62 | 14% | 3,8 | 45 |
| `eviction_storm` | 32 | 14 | 44% | 0,4 | 0 |
| `flaky_link` | 473 | 96 | 20% | 5,1 | 41 |
| `healthcheck_off` | 385 | 30 | 8% | 0,0 | 0 |
| `hot_key` | 166 | 32 | 19% | 0,0 | 0 |
| `iops_ceiling` | 172 | 92 | 53% | 0,0 | 0 |
| `latency_slo` | 694 | 496 | 71% | 0,0 | 0 |
| `memory_leak` | 416 | 92 | 22% | 2,4 | 41 |
| `missing_index` | 640 | 87 | 14% | 0,0 | 0 |
| `noisy_neighbor` | 578 | 262 | 45% | 0,0 | 0 |
| `primary_failover` | 93 | 47 | 51% | 0,3 | 13 |
| `replica_lag` | 278 | 3 | 1% | 5,7 | 6 |
| `sla_contract` | 144 | 116 | 81% | 0,2 | 0 |
| `traffic_surge` | 408 | 111 | 27% | 8,0 | 0 |
| `vendor_freeze` | 43 | 20 | 47% | 0,0 | 0 |
| `write_burst` | 312 | 133 | 43% | 0,0 | 0 |
| `zombie_instance` | 450 | 188 | 42% | 0,0 | 1 |

## Bênçãos (T27)

| Bênção | Oferecida | Escolhida | Pick rate |
| --- | --- | --- | --- |
| `accepted_answer` | 209 | 0 | 0% |
| `autoscaling` | 282 | 0 | 0% |
| `calm_oncall` | 123 | 0 | 0% |
| `canary` | 14 | 8 | 57% |
| `circuit_breaker_boon` | 1 | 1 | 100% |
| `coffee` | 234 | 38 | 16% |
| `feature_flag` | 489 | 155 | 32% |
| `friday_freeze` | 447 | 0 | 0% |
| `pair_programming` | 49 | 15 | 31% |
| `postmortem` | 16 | 2 | 13% |
| `pre_scale` | 180 | 31 | 17% |
| `right_index` | 226 | 100 | 44% |
| `rollback` | 253 | 0 | 0% |
| `rubber_duck` | 351 | 0 | 0% |
| `runbook` | 70 | 25 | 36% |
| `spot_instances` | 269 | 0 | 0% |
| `staff_oncall` | 49 | 28 | 57% |
| `warm_cache` | 8 | 2 | 25% |

| Bot | Rodada final média com Bênçãos | Sem Bênçãos (sempre pula) | Pulos com Bênçãos |
| --- | --- | --- | --- |
| `idle` | 5,28 | 5,05 | 66 |
| `greedy` | 8,12 | 8,02 | 204 |
| `cache-first` | 8,26 | 8,11 | 199 |
| `textbook` | 7,80 | 7,75 | 216 |

## Metas do design §7.2

| Meta | Medido | Situação |
| --- | --- | --- |
| `idle` quebra até a rodada 5 em todas as sementes | 127/200 terminam até a R5 (100% quebradas) | **não cumpre** |
| `greedy` passa da rodada 6 na maioria, raramente vence | 66% passam da R6; 32% vencem | **não cumpre** |
| `textbook` vence numa fração pequena, só com males menores | 24% vencem; sempre o mal menor: sim | cumpre |
| Nenhuma maldição isolada > 40 de dano no `textbook` grau I | máximo 45 | **não cumpre** |

## Leitura

- Com o Tesouro do `v2` o teto para o `greedy` em 17 % das ondas e ele vence 32% das corridas só somando réplicas onde a previsão da aba Ultimato aponta. O `idle` sempre quebra, então a corrida não é trivial; os bots têm previsão perfeita e tentam até 14 vezes por rodada, então a taxa de vitória de quem joga de verdade deve ser menor.
- O teto era `400 + 0,5 × rps` (o `greedy` vencia 65 %, o `textbook` 56 %). Como o Ultimato nunca foi jogado no ar (UI atrás de `VITE_ULTIMATUM_ENABLED`), não há corrida gravada para preservar e o `v2` foi alterado no lugar, sem `v3`. Rode com `--proposal-cap 400,0.5` para comparar com o teto antigo.
- Os bônus de Tesouro ficaram como estavam: a recompensa "Tesouro: +$X" é fixa por perigo e rodada e os Créditos de nuvem multiplicam o teto (×1,12), e nenhuma linha deste relatório aponta excesso (dano de custo 0, `greedy` perto do alvo). Se o Tesouro ganho começar a anular o teto, o ajuste previsto é ×0,7 na recompensa.
- Bênçãos sem efeito na previsão da onda (as de Integridade, runa, Encruzilhada e carga de Rollback) aparecem com 0 % porque o bot só escolhe pelo dano evitado previsto; isso é limite do bot, não prova de Bênção fraca.
- O `cache-first` quase não difere do `greedy` porque a runa de Cache depende da recompensa da carta, e os bots escolhem pelo mal menor, não pela recompensa.

Decisão do usuário (sessão 11): teto 300 + 0,35×rps.
