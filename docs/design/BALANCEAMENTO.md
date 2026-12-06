# Balanceamento do motor: números de referência e propostas

Base: `design/v2` (commit `6dc404e`). Escopo: componentes que as 5 missões usam (ENTREVISTAS.md §7) e os parâmetros do Ultimato (`.specs/features/roguelike/{spec,design}.md`). **Status (2026-12-05, AD-064):** itens 1–4 do §10 aplicados no motor, com o API Gateway revisto (§3.1); itens 9–13 já estavam (AD-063); itens 5–8 (Ultimato v2), 14 e 15 continuam propostos. As tabelas §1–§5 descrevem o motor **antes** da AD-064. As medições vêm dos scripts em `docs/design/tools/balanceamento/` (rodam o motor real via loader TS, com os perfis alterados só em memória quando `--proposta`):

```
cd docs/design/tools/balanceamento
node --no-warnings --import ./ts-loader.mjs sim-ultimato.mjs tabela|surto|fixo [--proposta]
node --no-warnings --import ./ts-loader.mjs sim-missoes.mjs missoes|teto|bots|dano|fila [--proposta] [--surto=1.5]
node --no-warnings --experimental-transform-types --import ./ts-loader.mjs sim-missoes.mjs fichas [--fatias] [--preco-antigo]
python3 -I curva-fila.py
```

Fontes numeradas no §9. Valor sem fonte é marcado como **parâmetro de jogo** (escolha nossa, não medição).

---

## 1. O motor hoje

### 1.1 Como ele calcula

| Peça | Arquivo | O que faz |
|---|---|---|
| Perfis | `simulation/component-profiles.ts` | por tipo: tempo de serviço leitura/escrita, capacidade por instância, disponibilidade da instância, custo fixo/mês, custo por milhão de requisições |
| Capacidade | `simulation/node-capacity.ts` | capacidade × réplicas × modificador de config (shards, partições, concorrência do worker, memória do cache, regiões do CDN); SQL: leitura × shards × fator de replicação, escrita × shards |
| Fila | `simulation/queueing.ts` | espera média M/M/c pela aproximação de Sakasegawa, `c = servidores` (réplicas, × shards/rf no SQL, × concorrência no worker), utilização limitada a 0,98; cauda exponencial em 4 baldes (p99 ≈ serviço + 4,6 × espera) |
| Fluxo | `simulation/traffic-flow.ts` | propaga leitura/escrita por papel (distribuidor, cache, compute, store, fila), cache-aside, descarte acima da capacidade |
| Disponibilidade | `simulation/request-paths.ts` | produto das disponibilidades no caminho; réplicas com failover: `1 − (1 − a)^n`; SQL escrita com rf > 1 e failover: `1 − (1 − a) × 0,1`; descarte e erro injetado reduzem a massa da distribuição |
| Latência | idem | RTT cliente 30 ms (CDN 12 ms), salto interno 0,5 ms, TCP RTO mínimo 200 ms em perda, timeout cliente 30 s, retries do gateway |
| Custo | `evaluate-simulation.ts` | `fixo × unidades + req/mês ÷ 10⁶ × custo/milhão`, mês de 2.592.000 s |

### 1.2 Perfis por componente (o que existe)

| Tipo | Serviço L/E (ms) | Capacidade L/E por instância (RPS) | Disp. instância | Fixo $/mês | $/milhão req |
|---|---|---|---|---|---|
| dns | 1 | 200k | 0,99999 | 1 | 0,40 |
| cdn | 8 / 2 | 100k | 0,9999 | 20 | 0,75 |
| waf | 1 | 40k | 0,9999 | 25 | 0,60 |
| load_balancer | 0,5 | 50k | 0,9999 | 25 | 0,20 |
| api_gateway | 4 | 10k | 0,9995 | 10 | 1,00 |
| rate_limiter | 1 | 50k | 0,9995 | 30 | 0 |
| app_server | 12 / 18 | 2.000 | 0,999 | 62 | 0 |
| microservice | 8 / 12 | 2.500 | 0,999 | 62 | 0 |
| serverless | 20 / 25 | 10k | 0,9995 | 0 | 3,50 |
| websocket_gateway | 2 | 10k (× fanOutLimit/10k) | 0,999 | 62 | 0 |
| worker | 40 | 400 (× concorrência/4) | 0,999 | 62 | 0 |
| cache_redis | 0,5 / 0,6 | 100k | 0,999 | 110 | 0 |
| sql_db | 2 / 8 | 5.000 / 1.200 | 0,999 | 190 | 0 |
| nosql_db | 3 / 4 | 10k / 5k | 0,9995 | 150 | 0,25 |
| object_storage | 40 / 60 | 5,5k / 3,5k | 0,9999 | 25 | 0,40 |
| message_queue | 2 / 4 | 10k | 0,9995 | 30 | 0,40 |
| kafka | 3 / 6 | 50k | 0,999 | 220 | 0 |
| pub_sub | 5 | 30k | 0,9995 | 20 | 0,40 |
| notification | 0 | 1.000 | 0,999 | 20 | 0,50 |

### 1.3 Parâmetros do Ultimato (ruleset v1)

| Parâmetro | Valor |
|---|---|
| Carga | `rps(r) = 1.000 × 1,45^(r−1)`, arredondado a 50; leitura 80 %; r10 = 28.350 RPS |
| SLO | disponibilidade 99,5 %, p99 ≤ 300 ms |
| Onda | 60 s; golpes começam em [10, 40) s e duram 20 s |
| Limpa | budget ≤ 100 % ∧ p99 acima do alvo ≤ 6 s ∧ custo ≤ teto |
| Teto | `600 + 0,9 × rps(r)` USD/mês |
| Dano | `min(60, 5⌈(budget% − 100)/25⌉) + min(30, 5⌈s_p99/6⌉) + 5⌈(custo/teto − 1) × 10⌉`; onda limpa cura 5 |
| Maldições / relíquias | 32 / 16 (design.md §6) |

---

## 2. Referências externas por componente

Faixas de ordem de grandeza, preços on-demand us-east-1 em dezembro de 2026. "Instância" = 2 vCPU quando aplicável.

| Componente | Throughput de referência | Latência de referência | Custo de referência | Modos de falha reais | Fontes |
|---|---|---|---|---|---|
| Rede / chamada de banco | — | RTT no mesmo DC ~0,5 ms; mesma zona ~0,1 ms, entre zonas ~0,5 ms; consulta simples em MySQL/Redis/Memcached ~0,5 ms; entre regiões no mesmo continente 25–60 ms, Atlântico 80–100 ms | tráfego entre zonas ~$0,01/GB | perda de pacote → RTO ≥ 200 ms | [1][2] |
| DNS gerenciado | resolvido e **cacheado** pelos resolvers conforme o TTL; consultas ≪ requisições HTTP | 1 resolução por sessão/TTL | $0,50/zona/mês; $0,40 por milhão de **consultas** | SLA de 100 % na zona hospedada | [3] |
| Load balancer L7 | escala sozinho; NGINX em bare metal: ~90k RPS (2 núcleos) a 1,2 M RPS (44 núcleos) com keep-alive; TLS sem reuso é o gargalo (4k–64k handshakes/s) | < 1 ms | $0,0225/h (~$16/mês) + $0,008 por LCU-hora; LCU = 25 conexões novas/s, 3.000 ativas/min, 1 GB/h ou 1.000 avaliações de regra/s | SLA 99,99 % multi-AZ | [4][5][6] |
| CDN | absorve picos na borda | RTT até a borda < RTT até a origem | CloudFront: $0,0075 (HTTP) a $0,0100 (HTTPS) por 10 mil req = **$0,75–1,00/milhão**; saída $0,085/GB após 1 TB; planos fixos de $0 a $1.000/mês (Premium: 500 M req); Cloudflare: planos fixos $0 / $20 / $200 por mês | purge derruba o hit rate; falha regional | [7][8][9] |
| API gateway gerenciado | — | ms | HTTP API $1,00/milhão (até 300 M), REST $3,50/milhão | throttling da conta | [10] |
| Função serverless | escala por concorrência | partida a frio | $0,20/milhão de invocações + duração | cold start | [11] |
| App server (2 vCPU) | **parâmetro de jogo**: 2.000 RPS é plausível para endpoint leve; varia 10× com o trabalho por requisição | p50 10–20 ms típico de serviço com banco | m7g.large $0,0816/h = **$59,57/mês**; reservado 1 ano −27 a −34 %; spot −50 a −60 % | SLA de instância 99,5 %; regional 99,99 % | [12][13] |
| Postgres (2 vCPU, gerenciado) | pgbench em 8 núcleos: ~350k TPS só leitura em memória, ~17–20k TPS leitura/escrita (TPC-B); em 2 vCPU com EBS, milhares de escritas/s | consulta simples ~0,5 ms; commit síncrono ms | db.r6g.large ~$164–190/mês (Single-AZ); Multi-AZ ~2× | failover Multi-AZ **60–120 s**; SLA 99,95 % Multi-AZ, 99,5 % Single-AZ | [14][15][16][13] |
| Redis | `redis-benchmark`: ~70k–180k req/s por núcleo sem pipeline, >1,5 M com pipeline de 16 | p50 sub-ms | cache.r7g.large $0,219/h (~$160/mês); cache.m7g.large ~$115/mês | perda de nó, eviction, stampede | [17][18] |
| Kafka | 2 M escritas/s em 3 máquinas comuns (mensagens pequenas, replicação assíncrona); produção LinkedIn: 13 M msg/s em 1.100 brokers (~12k msg/s por broker em média) | ms | broker = instância + disco | perda de broker, lag de consumidor | [19][20] |
| WebSocket | 2 M conexões TCP num servidor (Erlang/FreeBSD, 2012) | — | — | tempestade de reconexão | [21] |
| Limitador de taxa | contador atômico em Redis (token bucket) | +1 RTT de Redis | — | fail-open × fail-closed | [22] |

Números para o SLO e a fila:

| Tema | Referência | Fonte |
|---|---|---|
| Error budget | SLO 99,9 % → 0,1 % de erros no período; taxa de queima 1 gasta o budget exatamente no fim da janela | [23] |
| Alertas por taxa de queima (SLO 99,9 %, 30 dias) | page: 14,4× em 1 h (2 % do budget) e 6× em 6 h (5 %); ticket: 1× em 3 dias (10 %) | [23] |
| Cauda em fan-out | servidor com p99 de 1 s: 1 req em 100 lenta; com fan-out para 100 servidores, 63 % das requisições lentas; num sistema real, p99 de 10 ms por folha virou 140 ms no p99 do total | [24][25] |
| Fila M/M/1 | `R = S/(1 − ρ)`: em 80 % o tempo é 5× o serviço; em 90 %, 10× | [26] |
| Joelho M/M/c (mín. de R/ρ) | c=1: 0,50; 2: 0,58; 4: 0,67; 8: 0,75; 16: 0,81; 32: 0,86; 64: 0,90; 128: 0,93 (calculado com Erlang C em `curva-fila.py`; mesma definição de joelho de [27]) | [27] |
| Escalabilidade | USL: `C(N) = N / (1 + α(N−1) + βN(N−1))` (contenção α, coerência β) | [28] |
| Retries | retries em várias camadas se multiplicam; usar backoff exponencial com jitter e limitar tentativas | [29] |
| Chaos engineering | Chaos Monkey derruba instâncias aleatórias em produção, no horário comercial | [30] |

---

## 3. Comparação com o motor e valores propostos

### 3.1 Custos (o problema principal do balanceamento hoje)

Medição (`sim-ultimato.mjs tabela`, desenho dimensionado até ρ ≤ 0,7):

| Desenho | Rodada 1: custo / teto | Rodada 10: custo / teto |
|---|---|---|
| inicial (LB → App → SQL) | $857 / $1.500 (0,57) | $21.154 / $26.115 (0,81) |
| + cache | $967 (0,64) | $20.124 (0,77) |
| + cache + **DNS** | $2.005 (**1,34**) | $49.518 (**1,90**) |
| + cache + **CDN** 99 % | $2.521 (**1,68**) | $59.964 (**2,30**) |

Pôr um DNS ou um CDN estoura o teto em qualquer rodada. A causa é o custo por requisição:

| Componente | Motor | Referência | Diagnóstico | Proposta |
|---|---|---|---|---|
| dns | $0,40 por milhão de **requisições** | $0,40 por milhão de **consultas** [3]; resolvers cacheiam por TTL | cobra cada HTTP como uma consulta DNS; a 1.000 RPS são ~$1.000/mês de DNS | **$0/milhão**, fixo $1/mês (zona $0,50 + folga) |
| load_balancer | $0,20/milhão + $25 | ~$16/mês + LCU [4]; com keep-alive, o LCU é dominado por bytes: 1.000 RPS × 2–10 KB = 7–36 GB/h ≈ $0,016–0,08/milhão | 3–10× caro | **$0,05/milhão**, fixo **$20** |
| cdn | $0,75/milhão + $20 | $0,75–1,00/milhão na lista do CloudFront [7]; ≈ $0 por requisição em planos fixos [8][9] | o valor está dentro da faixa, mas o motor não cobra saída de dados da origem, então o CDN só aparece como custo e nunca como economia | **$0,10/milhão** (parâmetro de jogo, entre os dois extremos; testado: com $0,20 o CDN 99 % ainda estoura o teto proposto em 12–18 %, com $0,10 fica em 68–83 %) agora; na leva seguinte, cobrar **saída da origem** (~$0,09/GB) com `avgResponseKb` para o CDN se pagar com resposta grande |
| serverless | $3,50/milhão | $0,20/milhão + duração [11] (o $3,50 é o preço do API Gateway REST [10]) | ~10× caro, mistura dois serviços | **$0,40/milhão** |
| api_gateway | $1,00/milhão + $10 | $1,00/milhão até 300 M e $0,90 depois (HTTP API gerenciado) [10]; autogerenciado (Envoy/NGINX numa instância de ~$60 a ~10k RPS) ≈ $0,002/milhão | o preço do gerenciado está certo, mas o motor modela o gateway com capacidade **por réplica** (10k RPS cada), que é o autogerenciado; a $1/milhão ele era ~90 % da conta da F2 e o desenho ruim sem gateway custava metade do ótimo (MISSOES-V2 §10) | **$0,10/milhão**, fixo **$30 por réplica** (parâmetro de jogo: entre os dois extremos, na ordem do CDN; aplicado na AD-064) |
| app_server | $62 | $59,57 [12] | correto | manter |
| sql_db | $190 | $164–190 [14] | correto | manter |
| cache_redis | $110 | $115–160 [18] | correto (≈ cache.m7g.large) | manter |

Com a proposta (`sim-ultimato.mjs tabela --proposta`), o desenho inicial custa $464 na rodada 1 (0,52 do teto proposto) e $10.126 na 10 (0,69); com cache + DNS, $575 (0,64); com cache + CDN 99 %, $750 (0,83) e $9.903 (0,68); com CDN de hit 60 %, 0,76–0,88. DNS vira custo desprezível e o CDN vira uma escolha que se paga só com hit alto, que é a lição certa.

### 3.2 Capacidade, latência e disponibilidade

| Item | Motor | Referência | Veredito / proposta |
|---|---|---|---|
| SQL 5.000 L / 1.200 E por instância | — | pgbench e EBS [15] | plausível para 2 vCPU; **manter** |
| Redis 100k | — | 70k–180k sem pipeline [17] | **manter** |
| Kafka 50k/broker | — | 12k médio em produção a 2 M/3 máquinas no benchmark [19][20] | dentro da faixa; **manter** |
| WebSocket 10k "RPS" | — | 2 M conexões/servidor [21] | o gargalo real de WS é **conexões abertas e memória**, não RPS. Leva futura: atributo `conexões` por réplica (sugestão de jogo: 100k–500k por réplica) |
| Disponibilidade de instância 0,999 | — | SLA de instância 99,5 % [13] | o SLA é piso contratual; 0,999 é razoável como média; **manter** |
| SQL rf > 1, escrita 0,9999 | — | Multi-AZ 99,95 % [13], failover 60–120 s [16] | **manter**; ajustar a maldição de failover (§6) |
| **Cache em série** | falha do cache vira erro | em cache-aside, a aplicação cai para o banco quando o cache falha (decisão de projeto) | **bug de realismo**: adicionar cache *reduz* a disponibilidade (F1: 99,989 % → 99,872 %; `sim-missoes.mjs`). Proposta: indisponibilidade do cache vira miss (vai ao banco), não erro |
| **Rate limiter** | excesso descartado conta como erro | 429 por política de quota é a resposta correta para tráfego acima do limite [22] | **bloqueia a missão F2**: com limitador global de 8k/s e pico de 20k, a disponibilidade medida é 20 %. Proposta: dividir o ingresso em legítimo e excedente (bots/abuso, parâmetro da missão); 429 sobre excedente sai do SLI; 429 sobre legítimo conta |
| Roteamento por tipo de operação | só leitura/escrita; uma aresta para um store recebe todas as escritas | — | em D1 não dá para dizer "posição vai para o Kafka, pedido vai para o SQL": ligando WS → SQL, 20k escritas/s de posição caem no SQL. Proposta: rótulo de fluxo por aresta (ex.: `posicao`, `pedido`) com fração do tráfego |
| RTT cliente 30 ms, salto 0,5 ms | — | 0,1–0,5 ms dentro da região [1][2] | **manter** |

---

## 4. Curva latência × utilização

### 4.1 O que o motor faz

Já usa M/M/c (Sakasegawa) com teto em ρ = 0,98 e cauda exponencial. Porém `c = réplicas` e `S = latência total do nó (12 ms)`. Isso é inconsistente com a própria capacidade: pela Lei de Little, uma réplica com S = 12 ms e 2.000 RPS tem ~24 requisições em voo, não 1. O efeito é uma espera de 10× a 100× maior que M/M/c com o c coerente (`curva-fila.py`):

| ρ | motor, App ×3 (espera média) | c = 72 (Little), Sakasegawa | c = 72, Erlang C exato |
|---|---|---|---|
| 0,7 | 6,9 ms | 0,01 ms | 0,00 ms |
| 0,8 | 13,3 ms | 0,07 ms | 0,04 ms |
| 0,9 | 33,0 ms | 0,52 ms | 0,48 ms |
| 0,95 | 72,8 ms | 1,89 ms | 1,89 ms |
| 0,98 | 192,7 ms | 6,66 ms | 6,73 ms |

(Sakasegawa e Erlang C batem; a aproximação não é o problema, a entrada é.)

p99 de um App ×2 (`sim-missoes.mjs fila`):

| ρ | motor hoje | opção B (c = vCPU × réplicas = 4, S_cpu = 1 ms, fator de variabilidade 2, cauda base 2,5 × S) |
|---|---|---|
| 0,7 | 67 ms | 34 ms |
| 0,8 | 112 ms | 37 ms |
| 0,9 | 249 ms | 48 ms |
| 0,95 | 524 ms | 71 ms |
| 0,98 | 1.352 ms | 140 ms |

### 4.2 Proposta

- **Opção A (recomendada para a próxima leva): manter a curva** e documentar que ela é estilizada. Ela produz a "zona amarela" entre 70 % e 95 %, que é o que ensina a regra de 70–80 % [26][27]. É pessimista, mas o erro é no sentido seguro. Mudança só de borda: limitar o p99 ao `timeoutMs` do gateway quando houver um (hoje só o timeout de cliente de 30 s corta).
- **Opção B (leva futura, mais realista)**: `c = vCPU × réplicas`, `S_fila = vCPU/μ`, fator de variabilidade de Kingman `(1 + Ca²)/2` e um **fator de rajada intra-onda** (parâmetro de jogo, sugestão 1,2× durante 10 % da onda). Na B, a latência quase não sobe antes da saturação; quem pune ρ alto passa a ser a rajada empurrando ρ > 1 (descarte). É mais fiel, mas muda o feedback do jogo, e por isso precisa de playtest antes.

Nas duas: o rótulo "warn" a partir de 70 % continua correto para c pequeno (joelho 0,58–0,75 para c = 2–8) e conservador para c grande (0,86–0,93 para c = 32–128) [27].

---

## 5. Curva do Ultimato

### 5.1 Sem maldições

- O desenho inicial quebra na rodada 4 (p99, SQL) e na 5 (disponibilidade 69,5 %) (`sim-ultimato.mjs fixo`). Bate com a fixture RG-03.
- Dimensionando até ρ ≤ 0,7, a cada rodada entram 1–3 réplicas de App e, a cada 1–2 rodadas, um shard ou réplica de SQL. O crescimento de 1,45× exige uma decisão por rodada: **manter 1,45**.

### 5.2 Teto de custo

`sim-missoes.mjs teto --proposta` (custos propostos do §3.1):

| r | RPS | ρ ≤ 0,7 com cache | ρ ≤ 0,5 com cache | ρ ≤ 0,7 sem cache | teto antigo | teto proposto `400 + 0,5 × rps` | teto decidido `300 + 0,35 × rps` |
|---|---|---|---|---|---|---|---|
| 1 | 1.000 | $574 (0,64) | $574 | $464 | $1.500 | $900 | $650 |
| 4 | 3.050 | $901 (0,47) | $1.153 (0,60) | $1.171 (0,61) | $3.345 | $1.925 | $1.368 |
| 6 | 6.400 | $1.649 (0,46) | $1.963 (0,55) | $2.869 (0,80) | $6.360 | $3.600 | $2.540 |
| 8 | 13.500 | $3.260 (0,46) | $3.698 (0,52) | $5.240 (0,73) | $12.750 | $7.150 | $5.025 |
| 10 | 28.350 | $9.096 (0,62) | $7.254 | $10.126 (0,69) | $26.115 | $14.575 | $10.223 |

Com os custos novos, o teto antigo sobra demais (o desenho bom usa ~25–35 %). Com `400 + 0,5 × rps`, o desenho bom fica em 46–64 % (ganha o bônus E ≤ 85 %), o desenho sem cache em 52–80 %, e há espaço para relíquias e maldições de Negócio (Auditoria × 0,85). Mas os bots (`ROGUE-BALANCE.md`) mostraram que esse teto quase não segura quem itera na previsão (`greedy` vencia 65 %), e o usuário decidiu **`300 + 0,35 × rps`** (sessão 11): o desenho bom com cache fica em 65–89 % do teto e o sem cache estoura a partir da rodada 6, então o Tesouro volta a pesar na escolha (`greedy` vence 29 %).

### 5.3 Viralizou e dano (bots)

`sim-missoes.mjs bots --proposta` com Viralizou a partir da rodada 3 (golpe de 20 s):

| Estratégia | Viralizou ×2 (grau I hoje) — dano atual | idem — dano proposto | Viralizou ×1,5 — dano proposto |
|---|---|---|---|
| idle | quebra na r4 | quebra na r4 | quebra na r4 |
| greedy ρ ≤ 0,7 | 80 + 80 → **quebra na r4** | 50 + 47 + 63 → quebra na r5 | ferida nas r6–r10, **termina com 4** |
| greedy ρ ≤ 0,55 | 80 + 65 → quebra na r4 | 50 + 40 + 63 → quebra na r5 | **limpa até o fim** |

Leitura: um golpe ×2 exige headroom ≥ 2× o tempo todo, e um greedy que mantém 45 % de folga ainda morre em duas ondas. Para uma maldição **comum de perigo 2**, isso é forte demais e contradiz a meta do design.md §7.2 ("nenhuma maldição isolada causa > 40 de dano em textbook no grau I"). Com ×1,5 no grau I, o greedy de 70 % termina por um fio e o de 55 % passa limpo, que é exatamente a curva desejada ("greedy passa da rodada 6, raramente vence").

Propostas:
- **Viralizou: I = ×1,5, II = ×2, III = ×3.** O ×5 fica só no evento do Desastre e numa maldição única de rodada ≥ 8. Referência de ordem de grandeza: em eventos ao vivo, picos de publicação chegam a ~2–2,4× a média diária [20] (escritas; leituras sobem menos, porque são cacheáveis).
- **Dano de budget logarítmico na taxa de queima** (§6).
- **Tolerância do p99**: os primeiros 6 s acima do alvo não contam no dano (hoje 1 s acima já custa 5).

---

## 6. SLO, error budget e dano em termos de SRE

O motor já faz a conta certa: `budget = (1 − SLO) × requisições da onda`, e `budgetUsedPct / 100` é exatamente a **taxa de queima** da onda [23]. O que muda é a escala do dano:

| Taxa de queima | Leitura SRE (SLO 30 dias) [23] | Dano atual | Dano proposto `min(60, round(15 × log2(queima)))` |
|---|---|---|---|
| ≤ 1× | dentro do orçamento | 0 | 0 |
| 1,5× | — | 10 | 9 |
| 2× | — | 20 | 15 |
| 4× | — | **60 (satura)** | 30 |
| 6× | page lento (6 h) | 60 | 39 |
| 10× | — | 60 | 50 |
| 14,4× | page rápido (1 h) | 60 | 58 |
| ≥ 16× | incidente | 60 | 60 |

Hoje o dano satura em 4× e não distingue um tropeço de um incidente. Na proposta, o teto de 60 cai perto do limiar de page rápido do Google SRE (14,4×), e cada dobra da queima custa 15. Isso também dá uma frase de UI honesta: "queimou o orçamento 6× mais rápido que o permitido (nível de acordar alguém)".

Outras notas:
- **Ruído de base.** Com `a = 0,999` por hop, o desenho sem redundância vive em 99,86–99,89 % (22–28 % do budget por onda, sem incidente nenhum). É um piso estilizado, não um processo de falhas no tempo; está ok como "ruído", mas a UI deve chamá-lo de "risco médio do desenho", não de erros reais.
- **Contrato de SLA (99,9 %)** obriga redundância no SQL (o caminho sem rf fica em 99,89 %). Bom ensino: manter.
- **Frasco de error budget (× 1,5)** equivale a afrouxar o SLO de 99,5 % para 99,25 %; com dano logarítmico, vale ~9 de dano evitado por onda ruim. Coerente com a regra do §8.

---

## 7. Realismo das maldições

| Maldição | Efeito hoje | Realidade | Veredito / ajuste |
|---|---|---|---|
| Viralizou | ×2 / ×3 / ×5 | flash crowds existem; picos de evento de 2–2,4× a média [20] | **×1,5 / ×2 / ×3** (§5.3) |
| Failover do primário | erro 5 % + capacidade 0,5 por 20 s | failover Multi-AZ: **60–120 s sem escrita** [16]; leituras em réplica seguem | **escritas 100 % falham** por 10 / 20 / 40 s (golpe escalado), leituras intactas; fila no caminho de escrita absorve (contramedida já descrita) |
| Réplica atrasada | réplicas não servem leitura + 0,2 % erro | lag gera leitura velha, não erro; a app manda leitura ao primário | capacidade 1/rf está certa; trocar o erro de 0,2 % por "inconsistência" (pontua, não fere) |
| Corrupção silenciosa | 8 % de erro sem redundância | corrupção silenciosa não dá erro na hora; é perda de dado detectada depois | renomear para **"Disco degradado"** (erro + lentidão) ou mover para pontuação de durabilidade |
| Índice esquecido | serviço ×3 (I ×2) | scan completo pode ser 10–1000× mais lento | **manter** (subdramatizado por jogabilidade); a descrição deve dizer "na vida real é pior" |
| Partida a frio | serviço ×4 | cold start de centenas de ms sobre ~20 ms quentes [11] | ×4 é brando; **manter** por jogabilidade |
| Avalanche no cache | hit 0 por 20 s no cache alvo | thundering herd real depois de flush/restart | **manter** |
| Nó de cache perdido | cache some, leitura vai ao banco | idem, **sem erro** | correto só depois do ajuste do cache em série (§3.2) |
| Purge do CDN | hit 0 por 20 s | o hit rate volta aos poucos, não de uma vez | **manter** |
| Enxame de bots | ingresso ×1,5 (×1,1 com limitador/WAF) | plausível | **manter**; depende do ajuste do rate limiter (§3.2) para o limitador ser "bom" |
| Tempestade de retries | retryMax ≥ 3 | retries em camadas multiplicam carga [29] | **manter** |
| Peering ruim | +80 ms (II +200) | Atlântico 80–100 ms, Pacífico 160–180 ms [2] | **manter** |
| Conexão instável | 20 % de erro no alvo | alto, mas é golpe de 20 s | **manter** |
| Queda de instância, vizinho barulhento, zumbi, vazamento | capacidade/serviço no alvo | modos de falha clássicos; Chaos Monkey existe para isso [30] | **manter** |
| Zona fora do ar | `az_failure` (perde 1/3) | coerente com 3 AZs | **manter** |
| Região inteira caiu | `dc_failure` 10 s | raro, catastrófico | **manter** como única de rodada ≥ 8 |
| Auditoria de custos, SLO de latência, Contrato de SLA, Fornecedor exclusivo | regras de economia | — | **manter** |

---

## 8. Diretrizes de balanceamento para buffs

Unidade de medida: **uma rodada de crescimento = +45 % de carga**. Regras:

1. **Nenhum buff vale mais que ~1 rodada de crescimento**: ≤ +45 % de capacidade efetiva no componente que ele toca, ou ≤ 45 % de redução de custo numa família.
2. **Buff de capacidade global ≤ +20 %** (como o Anel de autoscaling), porque se aplica a vários nós ao mesmo tempo.
3. **Desconto de custo ≤ o que existe no mundo real**: reservado 1 ano −27 a −34 % [12] → `reserved` × 0,7 está no limite; nada abaixo de × 0,6.
4. **Afrouxar o SLO ≤ um "nove" pela metade**: × 1,5 no budget é o máximo (99,5 % → 99,25 %).
5. **Imunidade só a maldição de perigo ≤ 2**, nunca a "Zona fora do ar" ou "Região inteira caiu".
6. **Cura ≤ 25** de Integridade por item.
7. **Buff que ignora uma lei física é proibido** (ex.: banco sem custo de escrita, latência abaixo do RTT).
8. **Verificação**: rodar `sim-missoes.mjs bots` com e sem o buff; a rodada da quebra do greedy ρ ≤ 0,7 não pode avançar mais que 1.

Checagem das 16 relíquias: todas passam. As que encostam no limite são `reserved` (× 0,7, regra 3) e `budget_flask` (× 1,5, regra 4).

### Números de guardanapo por missão (o que o jogador deve internalizar)

Constantes gerais: 1 dia ≈ 10⁵ s; 1 milhão/dia ≈ 12/s; pico ≈ 2–3× a média; RTT dentro do DC ~0,5 ms, entre continentes 80–180 ms [1][2]; cache sub-ms, banco ~ms; 1 instância de 2 vCPU ≈ $60/mês [12].

| Missão | Conta que destrava o desenho | Número que decide |
|---|---|---|
| F1 Encurtador | 100 M links/dia ÷ 10⁵ ≈ 1.160 escritas/s; leitura 10× ≈ 11.600/s; 100 M/dia × 365 × 5 anos ≈ 180 bi links × ~500 B ≈ 90 TB (conta nossa; o tamanho médio do registro é suposição) | 1.160 escritas/s ≈ 1 primário SQL perto do limite (1.200 no motor) → shard ou NoSQL; leituras saem do cache |
| F2 API com picos | base 5.000/s × pico 4 = 20.000/s; 1 App ≈ 2.000/s → 10 réplicas no pico, contra 3 na base | ou paga 10 réplicas sempre, ou limita (8k/s) + fila + cache; 429 ≠ 5xx |
| M1 Chat | 50 M DAU × 40 msg ÷ 10⁵ ≈ 20–23 mil msg/s; conexões simultâneas ≈ 10–20 % do DAU = 5–10 M | conexões, não RPS: 5–10 M ÷ 100k–500k por réplica de WS = 10–100 réplicas |
| M2 Feed | 300k leituras/s ÷ 6k posts/s = 50:1 [20]; fan-out de 6k posts × 100 seguidores = 600k escritas/s em timeline | pull custa 50× nas leituras; push custa 100× nas escritas; celebridade (10 M seguidores) quebra o push → híbrido |
| D1 Entregas | 100k entregadores ÷ 4 s = 25k posições/s; 300 pedidos/s | 25k escritas/s = ~20 primários SQL (motor: 25 shards) contra 1 Redis; pedido no SQL com réplica (1 primário basta) |

Medição no motor (desenhos dimensionados até ρ ≤ 0,7, custos propostos; `sim-missoes.mjs missoes --proposta`):

| Missão | Desenho ingênuo | Desenho bom |
|---|---|---|
| F1 | sem cache: App ×10, SQL 3 shards rf3, $4.004 | cache + SQL rf2: $3.274, 99,989 %, p99 65 ms; com CDN 80 %: $5.025, mas headroom 2,04× contra 1,57× (o CDN compra folga para o "link viralizou", não economia) |
| F2 | sem limite: App ×15, SQL 7 shards rf3, $7.532 para aguentar o pico | limitador global 8k/s: **20 % de disponibilidade** no motor atual (bloqueio, §3.2) |
| M1 | sem cache de presença: $30.219, 99,94 % | com cache: $23.695; o gargalo é o Worker (42 réplicas) |
| M2 | pull: App ×219 + NoSQL 45 shards, $258.454 | push + Redis 95 % + Kafka: **$71.231** (3,6× mais barato), 100 %, p99 61 ms |
| D1 | posição no SQL: 25 shards, $13.977 | WS → Kafka → Worker → Redis geo: $8.843, p99 45 ms |

M2 é a melhor demonstração de trade-off dos 5: a diferença de 3,6× no custo aparece sozinha no motor. F2 e D1 dependem das mudanças de motor do §3.2 para a solução "certa" ser a vencedora.

---

## 9. Fontes

1. Jeff Dean / P. Norvig, "Latency Numbers Every Programmer Should Know" (versão de referência): https://gist.github.com/jboner/2841832 ; versão interativa por ano (C. Scott): https://colin-scott.github.io/personal_website/research/interactive_latency.html
2. S. Eskildsen, *napkin-math* (medições 2026 em AWS/GCP, latência, banda e custo): https://github.com/sirupsen/napkin-math
3. Amazon Route 53, preços: https://aws.amazon.com/route53/pricing/
4. Elastic Load Balancing, preços (ALB/NLB, LCU): https://aws.amazon.com/elasticloadbalancing/pricing/
5. NGINX, *Sizing Guide for Deploying NGINX Plus on Bare Metal Servers* (2019): https://www.f5.com/pdf/deployment-guide/Sizing-Guide-for-Deploying-NGINX-Plus-on-Bare-Metal-Servers-2019-11-09.pdf
6. NGINX, "Sizing Guide: How We Tested": https://www.f5.com/company/blog/nginx/nginx-plus-sizing-guide-how-we-tested
7. Amazon CloudFront, preço pay-as-you-go: https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/
8. Amazon CloudFront, planos de preço fixo: https://aws.amazon.com/cloudfront/pricing/
9. Cloudflare, planos: https://www.cloudflare.com/plans/
10. Amazon API Gateway, preços: https://aws.amazon.com/api-gateway/pricing/
11. AWS Lambda, preços: https://aws.amazon.com/lambda/pricing/
12. Preço do m7g.large (on-demand, reservado, spot): https://instances.vantage.sh/aws/ec2/m7g.large e https://calculator.holori.com/aws/ec2/m7g.large
13. AWS, SLAs (EC2 instância 99,5 % / região 99,99 %; RDS Multi-AZ 99,95 % / Single-AZ 99,5 %): https://aws.amazon.com/ec2-sla/ e https://builder.aws.com/content/3KPIdrMbWaZJrWsXnmY0YpuUYaA/understanding-aws-service-level-agreements-slas-a-practical-guide-for-builders
14. Preço do db.r6g.large (RDS PostgreSQL): https://www.bytebase.com/dbcost/rds/instance/db.r6g.large.md
15. OpenBenchmarking, pgbench PostgreSQL 16 (Ryzen 7 PRO 7840U, 8 núcleos): https://openbenchmarking.org/result/2309163-NE-PGBENCHPR45
16. AWS, "Failing over a Multi-AZ DB instance" (60–120 s): https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html
17. Redis, "Redis benchmark": https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/benchmarks/
18. Preço do cache.r7g.large: https://instances.vantage.sh/aws/elasticache/cache.r7g.large ; cache.m7g.large: https://calculator.holori.com/aws/elasticache/cache.m7g.large
19. J. Kreps, "Benchmarking Apache Kafka: 2 Million Writes Per Second (On Three Cheap Machines)": https://engineering.linkedin.com/kafka/benchmarking-apache-kafka-2-million-writes-second-three-cheap-machines
20. LinkedIn, "Running Kafka At Scale": https://engineering.linkedin.com/kafka/running-kafka-scale ; picos de publicação (5k/s médios, 12k em pico) e 300k QPS de timeline: https://highscalability.com/the-architecture-twitter-uses-to-deal-with-150m-active-users/ e https://blogs.vmware.com/tanzu/?p=8709
21. WhatsApp, "1 million is so 2011": https://blog.whatsapp.com/1-million-is-so-2011
22. Stripe, "Scaling your API with rate limiters": https://stripe.com/blog/rate-limiters
23. Google, *The Site Reliability Workbook*, "Alerting on SLOs": https://sre.google/workbook/alerting-on-slos/ ; *SRE Book*, "Service Level Objectives": https://sre.google/sre-book/service-level-objectives/
24. J. Dean e L. A. Barroso, "The Tail at Scale", CACM 56(2), 2013: https://cacm.acm.org/research/the-tail-at-scale/
25. A. Colyer, resumo de "The Tail at Scale": https://blog.acolyer.org/2015/01/15/the-tail-at-scale/
26. J. D. Cook, utilização de servidor e fila (M/M/1): https://www.johndcook.com/blog/2009/01/30/server-utilization-joel-on-queuing/
27. C. Millsap, "Thinking Clearly About Performance, Part 2", CACM 2010 (definição de joelho): https://cacm.acm.org/practice/thinking-clearly-about-performance-part-2/
28. N. Gunther, "How to Quantify Scalability" (USL): https://www.perfdynamics.com/Manifesto/USLscalability.html
29. Amazon Builders' Library, "Timeouts, retries, and backoff with jitter": https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter
30. Netflix, "The Netflix Simian Army": https://netflixtechblog.com/the-netflix-simian-army-16e57fbab116 ; ACM Queue, "The Antifragile Organization": https://queue.acm.org/detail.cfm?id=2499552
31. M. Kleppmann, *Designing Data-Intensive Applications* (2017), caps. 1 (percentis, fan-out) e 5–6 (replicação, particionamento).

---

## 10. Mudanças propostas para a leva de implementação

Em ordem de impacto. Números do Ultimato entram como **ruleset v2** (nunca mudar o v1 no lugar: o replay de corridas antigas depende dele).

| # | Mudança | Onde | De → para | Por quê |
|---|---|---|---|---|
| 1 | Custo do DNS por requisição | `component-profiles.ts` | $0,40/M → **$0/M** (fixo $1) | consultas ≪ requisições; hoje DNS estoura o teto [3] |
| 2 | Custo do LB | idem | $0,20/M + $25 → **$0,05/M + $20** | LCU com keep-alive [4] |
| 3 | Custo do CDN | idem | $0,75/M → **$0,10/M** | parâmetro de jogo entre a lista do CloudFront e planos fixos [7][8][9] |
| 4 | Custo do serverless | idem | $3,50/M → **$0,40/M** | Lambda [11]; $3,50 é o preço do API Gateway REST [10] |
| 4b | Custo do API Gateway | idem | $1/M + $10 → **$0,10/M + $30/réplica** | capacidade por réplica = autogerenciado; a $1/M dominava a F2 (§3.1) |
| 5 | Teto do Ultimato | `rogue/rules.ts` (v2) | `600 + 0,9 × rps` → `400 + 0,5 × rps` → **`300 + 0,35 × rps`** | `400 + 0,5` deixava o desenho bom em 46–64 % do teto (§5.2) e o `greedy` vencia 65 %; decisão do usuário (sessão 11): `300 + 0,35`, `greedy` em 29 % (`ROGUE-BALANCE.md`). O v2 mudou no lugar porque o Ultimato nunca foi jogado no ar |
| 6 | Viralizou por grau | catálogo de maldições (v2) | ×2 / ×3 / ×5 → **×1,5 / ×2 / ×3** | ×2 no grau I mata o greedy de 55 % (§5.3) |
| 7 | Dano de budget | `rogue/score.ts` (v2) | linear, satura em queima 4× → **`min(60, round(15 × log2(queima)))`** | alinha com 14,4× do SRE [23] |
| 8 | Dano de p99 | idem | `5⌈s/6⌉` → **`5⌈(s − 6)/6⌉` para s > 6** | coerente com a tolerância de 6 s da onda limpa |
| 9 | Cache indisponível vira miss | `request-paths.ts` | erro → **leitura vai ao banco** | cache-aside; hoje adicionar cache reduz disponibilidade |
| 10 | 429 de excesso fora do SLI | `traffic-flow.ts` + missão F2 | descarte do limitador = erro → **tráfego legítimo × excedente; só 429 em legítimo conta** | sem isso a missão F2 não tem solução vencedora [22] |
| 11 | Failover do primário | maldição (v2) | erro 5 % + cap 0,5 → **escritas 100 % fora por 10 / 20 / 40 s** | RDS 60–120 s [16] |
| 12 | Rótulo de fluxo por aresta | schema + `traffic-flow.ts` | só leitura/escrita → **fração de tráfego por fluxo nomeado** | necessário em D1 (posição × pedido) |
| 13 | Conexões no WebSocket | perfil + config `ws` | só RPS → **+ conexões por réplica** (100k–500k, parâmetro de jogo) | gargalo real de M1/D1 [21] |
| 14 | Curva de fila | `queueing.ts` | manter (opção A); limitar p99 ao `timeoutMs` do gateway | §4.2; opção B só depois de playtest |
| 15 | Saída de dados da origem | `evaluate-simulation.ts` | — → **~$0,09/GB × avgResponseKb** | faz o CDN se pagar com resposta grande (leva seguinte) |

Mudanças 1–4 alteram custos dos modos atuais (missões, Laboratório): as fixtures de custo (`problems/budget-fixtures.ts`) precisam ser re-medidas no mesmo commit.

**Aplicado (AD-064, 2026-12-05):** itens 1–4 e 4b no motor; tetos das 5 fichas e das 3 arquivadas re-medidos (MISSOES-V2 §10: F2 $4.000, M1 $57.000, M2 $108.500, D1 $20.000, Bolsa leve da F1 $3.800). Item 11 já existia nas missões como `primary_failover` (10/20/40 s sem escrita). Itens 9, 10, 12 e 13 entraram na AD-063, e o cache em série agora repassa escritas ao banco (write-through quando o cache é o único caminho, write-around quando o App também escreve no banco). Itens 5–8 esperam o ruleset v2 do Ultimato (`libs/shared/src/rogue` ainda não existe); 14 e 15 continuam propostos. Achado da re-medição: na F1 o banco à força custa só ~11 % a mais que o desenho com cache (LB e App iguais nos dois; um banco à força mais enxuto, 3 × RF 2, sai $3.439 e levaria a Bolsa leve); por isso a Bolsa leve passou a exigir cache no caminho de leitura (decisão do usuário); o item 15 (saída de dados) faria o cache também ganhar no custo. Mudanças 9 e 10 alteram a disponibilidade de desenhos existentes: rodar `realistic-simulation.test.ts` e revisar os limites de "aprovado" das missões.
