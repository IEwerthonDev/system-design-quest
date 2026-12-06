# Balanceamento do Ultimato — relatório dos bots

> Gerado por `npx tsx scripts/rogue-sim.ts --seeds 200` (ruleset `v2`). Não edite à mão: rode o script de novo.

Ruleset `v2`: carga `1000 × 1,45^(r−1)`, Tesouro (teto) `400 + 0,5 × rps` + bônus, SLO 99,5 % / p99 300 ms, Integridade 100.
200 sementes por bot (sementes `7919 × i`), 4 bots, mais a mesma rodada sem Bênçãos: 43,5 s no total (idle 2,7 s, greedy 6,2 s, cache-first 6,5 s, textbook 7,3 s).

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
| `greedy` | 65% | 18% | 17% | 10 | 6 | 90% | 11556 |
| `cache-first` | 68% | 17% | 15% | 10 | 6 | 91% | 12038 |
| `textbook` | 56% | 24% | 21% | 10 | 6 | 88% | 9917 |

### Rodada em que a corrida termina (todas as causas)

| Bot | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0 | 0 | 0 | 11 | 124 | 65 | 0 | 0 | 0 | 0 |
| `greedy` | 0 | 0 | 0 | 0 | 0 | 20 | 0 | 31 | 0 | 149 |
| `cache-first` | 0 | 0 | 0 | 0 | 0 | 20 | 0 | 28 | 0 | 152 |
| `textbook` | 0 | 0 | 0 | 4 | 0 | 31 | 0 | 33 | 0 | 132 |

## Tesouro (teto de custo)

| Rodada | RPS | Teto sem bônus |
| --- | --- | --- |
| 1 | 1000 | $900 |
| 2 | 1450 | $1125 |
| 3 | 2100 | $1450 |
| 4 | 3050 | $1925 |
| 5 | 4400 | $2600 |
| 6 | 6400 | $3600 |
| 7 | 9300 | $5050 |
| 8 | 13500 | $7150 |
| 9 | 19550 | $10175 |
| 10 | 28350 | $14575 |

| Bot | Custo/teto médio | Ondas em que o teto parou o bot | Dano de custo (total) |
| --- | --- | --- | --- |
| `idle` | 40 % | 0% | 0 |
| `greedy` | 59 % | 7% | 0 |
| `cache-first` | 58 % | 6% | 0 |
| `textbook` | 83 % | 11% | 0 |

## Maldições: pick rate e dano previsto ao escolher

Pick rate = escolhida ÷ oferecida (todas as mãos de todos os bots). Dano = dano marginal da maldição na previsão da onda seguinte, no momento da escolha.

| Maldição | Oferecida | Escolhida | Pick rate | Dano médio | Dano máx. no grau I (`textbook`) |
| --- | --- | --- | --- | --- | --- |
| `az_outage` | 72 | 57 | 79% | 2,1 | 6 |
| `bad_peering` | 427 | 41 | 10% | 0,0 | 0 |
| `bot_swarm` | 339 | 47 | 14% | 0,0 | 0 |
| `cache_node_loss` | 6 | 3 | 50% | 0,0 | 0 |
| `cache_stampede` | 16 | 14 | 88% | 1,4 | 0 |
| `cdn_purge` | 8 | 2 | 25% | 5,0 | 10 |
| `cfo_audit` | 204 | 90 | 44% | 0,0 | 0 |
| `crash_compute` | 558 | 33 | 6% | 33,1 | 0 |
| `disk_corruption` | 213 | 18 | 8% | 0,0 | — |
| `eviction_storm` | 30 | 11 | 37% | 0,0 | 0 |
| `flaky_link` | 550 | 54 | 10% | 2,9 | 0 |
| `healthcheck_off` | 397 | 29 | 7% | 0,5 | — |
| `hot_key` | 245 | 80 | 33% | 0,0 | 0 |
| `iops_ceiling` | 247 | 160 | 65% | 0,3 | 4 |
| `latency_slo` | 728 | 475 | 65% | 0,1 | 30 |
| `memory_leak` | 486 | 206 | 42% | 0,9 | 15 |
| `missing_index` | 706 | 153 | 22% | 0,0 | 0 |
| `noisy_neighbor` | 654 | 290 | 44% | 0,0 | 0 |
| `primary_failover` | 187 | 114 | 61% | 1,3 | 41 |
| `region_outage` | 1 | 1 | 100% | 0,0 | 0 |
| `replica_lag` | 341 | 136 | 40% | 0,7 | 3 |
| `sla_contract` | 187 | 128 | 68% | 0,7 | 1 |
| `traffic_surge` | 446 | 70 | 16% | 3,5 | 0 |
| `vendor_freeze` | 71 | 26 | 37% | 0,0 | 0 |
| `write_burst` | 353 | 125 | 35% | 0,0 | 0 |
| `zombie_instance` | 508 | 180 | 35% | 0,5 | 48 |

## Bênçãos (T27)

| Bênção | Oferecida | Escolhida | Pick rate |
| --- | --- | --- | --- |
| `accepted_answer` | 159 | 0 | 0% |
| `autoscaling` | 136 | 56 | 41% |
| `calm_oncall` | 60 | 0 | 0% |
| `canary` | 11 | 5 | 45% |
| `circuit_breaker_boon` | 15 | 15 | 100% |
| `coffee` | 287 | 102 | 36% |
| `dark_mode` | 259 | 0 | 0% |
| `feature_flag` | 556 | 199 | 36% |
| `friday_freeze` | 469 | 0 | 0% |
| `load_test` | 294 | 0 | 0% |
| `pair_programming` | 103 | 22 | 21% |
| `postmortem` | 6 | 1 | 17% |
| `pre_scale` | 251 | 112 | 45% |
| `right_index` | 215 | 98 | 46% |
| `rollback` | 287 | 0 | 0% |
| `rubber_duck` | 290 | 0 | 0% |
| `runbook` | 45 | 24 | 53% |
| `staff_oncall` | 62 | 25 | 40% |
| `warm_cache` | 8 | 2 | 25% |

| Bot | Rodada final média com Bênçãos | Sem Bênçãos (sempre pula) | Pulos com Bênçãos |
| --- | --- | --- | --- |
| `idle` | 5,27 | 5,11 | 62 |
| `greedy` | 9,29 | 9,19 | 142 |
| `cache-first` | 9,32 | 9,21 | 142 |
| `textbook` | 8,93 | 8,94 | 164 |

## Metas do design §7.2

| Meta | Medido | Situação |
| --- | --- | --- |
| `idle` quebra até a rodada 5 em todas as sementes | 135/200 terminam até a R5 (100% quebradas) | **não cumpre** |
| `greedy` passa da rodada 6 na maioria, raramente vence | 90% passam da R6; 65% vencem | **não cumpre** |
| `textbook` vence numa fração pequena, só com males menores | 56% vencem; sempre o mal menor: sim | **não cumpre** |
| Nenhuma maldição isolada > 40 de dano no `textbook` grau I | máximo 48 | **não cumpre** |

## Leitura

- O teto do `v2` quase não segura o `greedy`: o Tesouro o para em 7 % das ondas e ele vence 65% das corridas só somando réplicas onde a previsão da aba Ultimato aponta. A corrida não é impossível nem trivial (o `idle` sempre quebra), mas fica fácil para quem itera na previsão. Os bots têm previsão perfeita e tentam até 14 vezes por rodada, então a taxa de vitória de quem joga de verdade deve ser menor.
- Mudar o teto muda custo/teto, dano de custo e o bônus de eficiência de cada onda: corridas já gravadas no ruleset publicado dariam outra pontuação no replay. Por isso nenhum número foi trocado aqui; um teto novo exige um ruleset novo (`v3`) ao lado do atual, com o replay de cada corrida usando o ruleset com que foi jogada. A tabela de teto alternativo abaixo (quando o script roda com `--proposal-cap`) mostra o candidato que deixa o `greedy` passar da R6 na maioria sem vencer quase sempre.
- Bênçãos sem efeito na previsão da onda (as de Integridade, runa, Encruzilhada e carga de Rollback) aparecem com 0 % porque o bot só escolhe pelo dano evitado previsto; isso é limite do bot, não prova de Bênção fraca.
- O `cache-first` quase não difere do `greedy` porque a runa de Cache depende da recompensa da carta, e os bots escolhem pelo mal menor, não pela recompensa.

## Tesouro alternativo (só simulação, nada publicado)

Mesmos bots e sementes com outro teto, trocado em memória. Serve para decidir um ruleset novo; o `v2` não muda.

| Teto | Bot | Vitória | Saque | Quebra | Passa da R6 | Custo/teto médio | Teto parou o bot |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 300 + 0,35 × rps | `idle` | 0% | 0% | 100% | 0% | 55 % | 0% |
| 300 + 0,35 × rps | `greedy` | 29% | 31% | 40% | 56% | 72 % | 17% |
| 300 + 0,35 × rps | `cache-first` | 34% | 31% | 36% | 58% | 72 % | 16% |
| 300 + 0,35 × rps | `textbook` | 24% | 52% | 24% | 44% | 86 % | 18% |
| 250 + 0,30 × rps | `idle` | 0% | 0% | 100% | 0% | 65 % | 0% |
| 250 + 0,30 × rps | `greedy` | 14% | 33% | 53% | 37% | 79 % | 23% |
| 250 + 0,30 × rps | `cache-first` | 16% | 34% | 51% | 38% | 79 % | 22% |
| 250 + 0,30 × rps | `textbook` | 9% | 49% | 43% | 28% | 87 % | 23% |

