# Balanceamento do Ultimato — relatório dos bots

> Gerado por `npx tsx scripts/rogue-sim.ts --seeds 200` (ruleset `v3`). Não edite à mão: rode o script de novo.

Perfil da onda (60 s de jogo): 0–10 s ×0,8, 10–22 s ×1, 22–28 s ×1,4 (pico), 28–42 s ×1, 42–50 s ×1,6 (pico), 50–60 s ×1.
Ruleset `v3`: carga `1000 × 1,45^(r−1)`, Tesouro (teto) `300 + 0,35 × rps` + bônus, SLO 99,5 % / p99 300 ms, Integridade 100.
200 sementes por bot (sementes `7919 × i`), 5 bots, mais a mesma rodada sem Bênçãos: 288,2 s no total (idle 3,5 s, greedy 29,0 s, cache-first 30,5 s, textbook 35,8 s, reactive 51,9 s).

## Bots

- `idle`: sela o desenho inicial (Cliente → LB → App ×3 de 2 vCPU → SQL com réplica) todas as rodadas.
- `greedy`: soma uma unidade no nó mais quente (réplica; no SQL, réplica de leitura até 3 e depois shard) enquanto a previsão da onda está Ferida e o custo cabe no Tesouro.
- `cache-first`: põe Cache assim que a runa existe e depois faz o `greedy`.
- `textbook`: (o LB já vem no desenho inicial) tenta Cache → réplicas do SQL → fila → CDN → shards, guarda cada passo que cabe no Tesouro e não piora a previsão, depois `greedy`.
- `reactive` (onda ao vivo, AD-110): monta como o `greedy` e, durante a onda, quando um trecho começa a falhar, reforça o nó que cede 2 s depois e tira o reforço quando o trecho acaba. Só guarda o conserto que baixa o dano e cabe no teto (o custo é a média segundo a segundo).
- Os outros bots não mexem no desenho com a onda rolando: selam e esperam o fim.
- Todos: na Encruzilhada escolhem o "mal menor" pelo dano que teriam jogando a próxima onda do próprio jeito (remontando, e com os consertos no meio no caso do `reactive`); empate → maior perigo; sacam quando até o mal menor quebraria a corrida (o `idle` nunca saca e olha só a prévia da carta). Bênção: a de maior dano evitado, ou pulam se nenhuma evita dano (T27).

## Resultado por bot

| Bot | Vitória | Saque | Quebra | Rodada da quebra (mediana) | Rodada do saque (mediana) | Ondas Limpas | Pontuação média |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0% | 0% | 100% | 4 | — | 50% | 205 |
| `greedy` | 24% | 22% | 55% | 6 | 8 | 67% | 4235 |
| `cache-first` | 28% | 21% | 52% | 6 | 8 | 67% | 4632 |
| `textbook` | 27% | 21% | 53% | 6 | 8 | 64% | 4373 |
| `reactive` | 50% | 19% | 31% | 10 | 8 | 72% | 7172 |

### Rodada em que a corrida termina (todas as causas)

| Bot | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0 | 0 | 0 | 196 | 4 | 0 | 0 | 0 | 0 | 0 |
| `greedy` | 0 | 0 | 0 | 1 | 0 | 69 | 0 | 44 | 0 | 86 |
| `cache-first` | 0 | 0 | 0 | 3 | 0 | 65 | 0 | 43 | 0 | 89 |
| `textbook` | 0 | 0 | 0 | 7 | 0 | 69 | 0 | 44 | 0 | 80 |
| `reactive` | 0 | 0 | 0 | 0 | 0 | 23 | 0 | 37 | 0 | 140 |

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
| `idle` | 78 % | 0% | 0 |
| `greedy` | 87 % | 25% | 0 |
| `cache-first` | 87 % | 25% | 0 |
| `textbook` | 90 % | 30% | 0 |
| `reactive` | 88 % | 27% | 0 |

## Maldições: pick rate e dano previsto ao escolher

Pick rate = escolhida ÷ oferecida (todas as mãos de todos os bots). Dano = dano marginal da maldição na previsão da onda seguinte, no momento da escolha.

| Maldição | Oferecida | Escolhida | Pick rate | Dano médio | Dano máx. no grau I (`textbook`) |
| --- | --- | --- | --- | --- | --- |
| `az_outage` | 68 | 26 | 38% | 4,3 | 24 |
| `bad_peering` | 462 | 132 | 29% | 0,1 | 0 |
| `bot_swarm` | 316 | 15 | 5% | 25,2 | 54 |
| `cache_node_loss` | 13 | 12 | 92% | 3,2 | 5 |
| `cache_stampede` | 9 | 5 | 56% | 0,0 | 0 |
| `cdn_purge` | 2 | 1 | 50% | 0,0 | 0 |
| `cfo_audit` | 644 | 410 | 64% | 0,0 | 0 |
| `crash_compute` | 620 | 222 | 36% | 14,2 | 42 |
| `disk_corruption` | 480 | 31 | 6% | 6,5 | 5 |
| `eviction_storm` | 23 | 15 | 65% | 0,1 | 1 |
| `flaky_link` | 516 | 21 | 4% | 7,7 | 3 |
| `healthcheck_off` | 473 | 52 | 11% | 2,6 | 8 |
| `hot_key` | 194 | 18 | 9% | 1,6 | 2 |
| `iops_ceiling` | 224 | 38 | 17% | 18,3 | 22 |
| `latency_slo` | 716 | 489 | 68% | 0,1 | 0 |
| `memory_leak` | 487 | 187 | 38% | 29,5 | 54 |
| `missing_index` | 628 | 47 | 7% | 42,5 | 54 |
| `noisy_neighbor` | 685 | 328 | 48% | 26,3 | 34 |
| `primary_failover` | 182 | 24 | 13% | 2,0 | 0 |
| `replica_lag` | 464 | 98 | 21% | 4,9 | 6 |
| `sla_contract` | 181 | 121 | 67% | 1,3 | 12 |
| `traffic_surge` | 500 | 75 | 15% | 23,9 | 44 |
| `vendor_freeze` | 14 | 11 | 79% | 0,0 | 0 |
| `write_burst` | 318 | 68 | 21% | 7,8 | 20 |
| `zombie_instance` | 526 | 305 | 58% | 8,1 | 28 |

## Bênçãos (T27)

| Bênção | Oferecida | Escolhida | Pick rate |
| --- | --- | --- | --- |
| `accepted_answer` | 249 | 0 | 0% |
| `autoscaling` | 226 | 0 | 0% |
| `calm_oncall` | 265 | 0 | 0% |
| `canary` | 53 | 12 | 23% |
| `coffee` | 495 | 222 | 45% |
| `feature_flag` | 639 | 415 | 65% |
| `friday_freeze` | 477 | 0 | 0% |
| `pair_programming` | 30 | 8 | 27% |
| `postmortem` | 17 | 7 | 41% |
| `pre_scale` | 420 | 214 | 51% |
| `right_index` | 162 | 35 | 22% |
| `rollback` | 277 | 0 | 0% |
| `rubber_duck` | 474 | 0 | 0% |
| `runbook` | 56 | 20 | 36% |
| `spot_instances` | 476 | 0 | 0% |
| `staff_oncall` | 61 | 39 | 64% |
| `warm_cache` | 12 | 2 | 17% |

| Bot | Rodada final média com Bênçãos | Sem Bênçãos (sempre pula) | Pulos com Bênçãos |
| --- | --- | --- | --- |
| `idle` | 4,02 | 4,00 | 12 |
| `greedy` | 8,15 | 8,03 | 110 |
| `cache-first` | 8,18 | 8,06 | 108 |
| `textbook` | 7,97 | 7,75 | 114 |
| `reactive` | 9,17 | 9,19 | 145 |

## Metas do design §7.2

| Meta | Medido | Situação |
| --- | --- | --- |
| `idle` quebra até a rodada 5 em todas as sementes | 200/200 terminam até a R5 (100% quebradas) | cumpre |
| `greedy` (sem conserto no meio) vence 20–25 % | 24% vencem; 65% passam da R6 | cumpre |
| `reactive` (conserta no meio) vence mais que o `greedy` | 50% contra 24% | cumpre |
| `textbook` vence numa fração pequena, só com males menores | 27% vencem; sempre o mal menor: sim | cumpre |
| Nenhuma maldição isolada > 40 de dano no `textbook` grau I | máximo 54 | **não cumpre** |

## Leitura

- Com o Tesouro do `v3` o teto para o `greedy` em 25 % das ondas e ele vence 24% das corridas só somando réplicas antes da onda. O `reactive` monta igual e conserta no meio em 34 % das ondas (média de 2,8 mudanças por onda consertada): vence 50%. A diferença vem dos picos (×1,4 e ×1,6) e dos golpes: quem reforça só durante o pico paga a média, quem reforça antes paga o pico a onda inteira e bate no teto.
- Antes da onda ao vivo (ruleset `v2`, sem perfil de carga) o `greedy` vencia 24 %. Com os picos e sem consertar no meio ele caiu para 7 % com picos de ×1,2/×1,3 e a escolha pela prévia da carta; a escolha passou a olhar a onda jogada do jeito do bot e os picos subiram para ×1,4/×1,6 até o `greedy` voltar para a faixa de 20–25 %. `SIM_PEAKS=1.35,1.5` e `SIM_CAP=300,0.3` testam outros números só em memória.
- Os bônus de Tesouro ficaram como estavam: a recompensa "Tesouro: +$X" é fixa por perigo e rodada e os Créditos de nuvem multiplicam o teto (×1,12), e nenhuma linha deste relatório aponta excesso (dano de custo 0, `greedy` perto do alvo). Se o Tesouro ganho começar a anular o teto, o ajuste previsto é ×0,7 na recompensa.
- Bênçãos sem efeito na previsão da onda (as de Integridade, runa, Encruzilhada e carga de Rollback) aparecem com 0 % porque o bot só escolhe pelo dano evitado previsto; isso é limite do bot, não prova de Bênção fraca.
- O `cache-first` quase não difere do `greedy` porque a runa de Cache depende da recompensa da carta, e os bots escolhem pelo mal menor, não pela recompensa.

Decisão do usuário (sessão 11): teto 300 + 0,35×rps. Sessão 13 (AD-110): onda ao vivo com perfil de carga, ruleset `v3`.
