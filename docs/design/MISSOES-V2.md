# Missões v2: propósito e missão específica

Status: **proposta · 2026-12-05**. Nada disto foi implementado. Lê junto com `CANVAS-V2.md` (painel Missão, §1.5 e §6), `FEATURES-V2.md` (Diagnóstico do dia), `.specs/features/roguelike/` (Ultimato) e `.specs/STATE.md` (AD-014, AD-015, AD-016, AD-027, AD-036, AD-040, AD-043, AD-051, AD-053, AD-054, AD-056).

Mockups: `mockups/missoes/*.html`, gerados por `python3 docs/design/tools/missoes/build.py` a partir do template do canvas v2 (`tools/canvas-v2/page.html`). O desenho, o HUD e as folhas são os do canvas v2; o build troca só o painel Missão e a folha Missão do mobile.

**Todos os números de carga, latência, custo e tempo deste documento são provisórios: balancear com `BALANCEAMENTO.md`** (outra tarefa está medindo agora). Onde aparece "(prov.)", vale a mesma regra.

Nomes: modo roguelike = **Ultimato**; o modo/aba de injeção de falhas (antes "Caos") = **Desastre**.

---

## 0. A ideia em uma frase

Hoje a missão diz **o que** construir (um texto de briefing e uma lista de requisitos) e só no fim, depois de Submeter, diz se ficou bom. A v2 dá a cada missão **um objetivo que se mede na tela** e **3 a 5 metas que o próprio jogo checa enquanto você desenha**, todas derivadas do `ArchitectureGraph` e da simulação, nunca de IA. O jogador sempre sabe qual é a próxima coisa a fazer, vê a meta virar quando acerta e, se travar, recebe uma dica que aponta a direção sem dar a resposta.

---

## 1. O que existe hoje (levantamento)

### 1.1 Catálogo

27 missões em `libs/shared/src/problems/` (`url-shortener.ts`, `easy.ts`, `medium.ts`, `hard.ts`; cópia EN em `copy-en.ts`) mais o laboratório livre (`sandbox.ts`, `__sandbox__`). Cada `Problem` tem: empresa, título, dificuldade, `description`, `metrics` (DAU, RPS de leitura/escrita, armazenamento), `constraints`, `tags`, `suggestedRequirements`, `orderInTrack`, `estimatedMinutes`, `rubric` (componentes esperados, padrões críticos, erros comuns, anti-padrões, regras de config, checklist de escala) e, em 4 missões, `costBudget` (AD-051).

| # | id | Empresa | Dif. | Tags | Teto (AD-051) |
|---|---|---|---|---|---|
| 1 | `url-shortener` | Bit.ly | fácil (tutorial) | hashing, cache, kv | — |
| 2 | `rate-limiter` | Stripe | fácil | token-bucket, redis, api-gateway | $3.550 soft @ 900/100 RPS |
| 3 | `pastebin` | Pastebin | fácil | blob-storage, kv, read-heavy | $3.350 soft @ 1.500/30 |
| 4 | `unique-id-gen` | Twitter / X | fácil | snowflake, coordination | — |
| 5 | `distributed-cache` | Meta | fácil | cache, consistent-hash | — |
| 6 | `notification-system` | Uber | fácil | queue, multi-channel | — |
| 7 | `key-value-store` | Amazon | fácil | cap-theorem, sharding | — |
| 8 | `chat-system` | WhatsApp | médio | websockets, sharding | — |
| 9 | `news-feed` | Meta / X | médio | fan-out, ranking | — |
| 10 | `search-autocomplete` | Google | médio | trie, cache | — |
| 11 | `instagram` | Instagram | médio | cdn, fan-out | — |
| 12 | `google-drive` | Google Drive | médio | sync, chunking | — |
| 13 | `yelp-nearby` | Yelp | médio | geospatial, search | — |
| 14 | `hotel-booking` | Booking.com | médio | transactions, inventory | — |
| 15 | `youtube` | YouTube | médio | cdn, transcoding | $8.450 soft @ 3.000/60 |
| 16 | `uber-ride` | Uber | médio | geospatial, realtime | — |
| 17 | `tiktok-feed` | TikTok | médio | cdn, ml-ranking | — |
| 18 | `netflix-streaming` | Netflix | difícil | cdn, abr | — |
| 19 | `ticketmaster` | Ticketmaster | difícil | queues, inventory | $2.750 hard @ 2.000/200 |
| 20 | `google-maps` | Google Maps | difícil | geospatial, graph | — |
| 21 | `google-docs` | Google Docs | difícil | crdt, websockets | — |
| 22 | `stripe-payments` | Stripe | difícil | ledger, idempotency | — |
| 23 | `zoom-conference` | Zoom | difícil | webrtc, sfu | — |
| 24 | `doordash-delivery` | DoorDash | difícil | dispatch, state-machine | — |
| 25 | `distributed-kafka` | LinkedIn | difícil | kafka, exactly-once | — |
| 26 | `s3-storage` | AWS | difícil | erasure-coding, object-storage | — |
| 27 | `distributed-lock` | Google | difícil | consensus, raft | — |

### 1.2 Fluxo atual

`client/src/session/phase-machine.ts`: **briefing → requisitos → canvas → resultado**.

1. **Briefing** (`ui/briefing-panel.ts`): texto, métricas, restrições.
2. **Requisitos** (`ui/requirements-panel.ts`, AD-007): o jogador escreve ou clica sugestões, funcionais e não funcionais.
3. **Canvas**: desenha, configura, simula (AD-040, AD-045), vê achados (`analyzeTopology`), capacidade (`findHeadroom`, AD-043), custo e teto (AD-051), Desastre e Incidente (AD-037, AD-054). Na v2 do canvas, o briefing e os requisitos voltam no painel **Missão** (abas Problema · Aprender · Referência) com "2 de 4 cobertos".
4. **Submeter → juízes**: rubrica estrutural determinística primeiro (AD-027: componentes esperados ausentes viram blocker, anti-padrões, regras de config, teto), depois o dual-LLM (AD-006) que não pode limpar blocker estrutural; cobertura de requisitos derivada do grafo (AD-036); veredito por AD-016 (PASS ≥ 80 sem blocker crítico, PARTIAL ≥ 70 sem blocker).
5. **Resultado** (AD-050): selo, nota, "Próxima missão", XP.

### 1.3 Tutorial

- `client/src/guided/guided-mode.ts`: só o Encurtador de URL (AD-014). 13 passos fixos (`briefing`, `requirements`, `place_client` … `connect_app_db`, `submit`, `complete`), avançados por ação do jogador (`component_placed`, `edge_created`), com holofote num seletor.
- `client/src/ui/hints-panel.ts`: 3 dicas contextuais, só para o Encurtador, resolvidas quando um tipo de componente aparece. As outras 26 missões não têm dica nenhuma.

### 1.4 XP e conquistas (AD-053)

`libs/shared/src/progress`: XP base 100/200/350 × nota (PARTIAL × 0,6, FAIL 0); Speedrun +25 % / +50 %; +10 % com custo ≤ 85 % do teto; só a melhora sobre o `bestXp` conta; incidente S–D + postmortem; 13 conquistas (`first_seal`, `no_spof`, `light_purse`, `act_1..3`, `swift`, `flawless`, `cartographer`, `survivor`, `scribe`, `chaos_tamer`, `polyglot`); níveis Fibonacci × 100. Os Atos do Quadro de missões são as dificuldades (Ato I = fáceis).

### 1.5 O que falta (por que o jogador se perde)

1. **Nenhum objetivo mensurável dentro do canvas.** A missão diz "100.000 RPS de leitura", o slider vai até 80.000 e não há um "você chegou". A única régua é a nota depois de Submeter.
2. **Os números do enunciado são de entrevista, não de jogo.** 1.000.000 RPS no Rate Limiter não cabe no motor nem no slider; só as 4 missões com teto têm uma carga de referência jogável.
3. **Requisitos cobertos ≠ próximo passo.** "2 de 4 cobertos" diz o que falta, não o que fazer agora, e depende do texto que o próprio jogador escreveu.
4. **Dica só no tutorial.** 26 missões sem nenhuma orientação durante o desenho.
5. **Sem "agora você acertou".** Nada celebra um acerto no meio do caminho; o retorno vem todo no fim.
6. **Cinco missões não podem passar hoje.** A rubrica de `google-drive` (`metadata_db`), `tiktok-feed` (`ml_service`), `zoom-conference` (`media_server`, `signaling_server`, `turn_server`), `s3-storage` (`metadata_db`) e `distributed-lock` (`consensus_service`) exige tipos que **não existem** em `ComponentType` nem no Grimório. A rubrica estrutural trata componente esperado ausente como blocker (`evaluate-structural-rubric.ts`), então essas missões terminam sempre em FAIL. A seção 3 propõe o mapeamento; até lá elas ficam marcadas "em reforma" na trilha.

---

## 2. Anatomia de uma missão v2

Toda missão tem os mesmos oito campos, nesta ordem no painel:

| Campo | O que é | Regra |
|---|---|---|
| **Pedido** (fantasia) | 1–2 frases de um cliente fictício do mundo do Grimório, com a empresa real como referência ("no molde da Stripe") | Fala de um problema concreto, não de lore. Sem "épico", sem profecia. Máx. 220 caracteres |
| **Ensina** (conceito-alvo) | 1 conceito principal + até 2 de apoio | Cada missão tem um conceito que nenhuma anterior da trilha tinha como principal |
| **Objetivo** | Uma frase com números: carga, p99, disponibilidade, custo | Medido no motor, na **carga da missão** (escala de jogo, cabe no slider), com as configurações de carga do jogador descartadas, como o teto do AD-051 já faz |
| **Metas** (3–5) | Passos em ordem didática, cada um com título curto, "como saber" e valor ao vivo | Predicado declarativo sobre grafo, achados, simulação, custo ou Desastre determinístico (§6). Nunca IA |
| **Bônus** (até 3 estrelas) | Metas opcionais que pedem o passo além | Mesmo tipo de predicado; uma delas costuma ser "aguenta o Desastre X" |
| **Dicas** | 3 níveis por meta | 1 = pergunta sobre o conceito · 2 = onde olhar (escola, componente, config) · 3 = a forma da solução, sem números nem desenho completo |
| **Vitória** | Objetivo ✓ + todas as metas ✓ + veredito PASS ou PARTIAL | As metas são condição necessária, o juiz continua sendo a régua (AD-016, AD-027) |
| **Recompensa** | XP do AD-053 + estrelas + o que libera na trilha | Estrela vale XP fixo uma vez só |

### 2.1 Regras das metas

- **Checadas sempre, mostradas em ordem.** Toda mudança no desenho (debounce de 250 ms) reavalia todas as metas e o objetivo. A **meta atual** é a primeira não cumprida. Cumprir uma meta fora de ordem vale: ela fica marcada e a seta pula para a próxima aberta.
- **Uma meta cumprida pode voltar.** Se o jogador apaga o Redis, "Contador compartilhado" desmarca, sem som nem celebração; a celebração só toca a primeira vez em cada tentativa.
- **Metas de prova** usam o motor numa condição fixa, sem exigir que o jogador mexa no slider: "num pico de 5×" roda `evaluateSimulation` com o Desastre `traffic_surge` aplicado à carga da missão, em segundo plano. É puro e barato (o `findHeadroom` já faz 28 avaliações por mudança).
- **Toda meta tem um valor ao vivo**, mesmo antes de cumprir: "App Server a 192 % no pico · precisa ficar abaixo de 100 %". O jogador vê se está chegando perto.
- **Toda meta usa só tipos que existem no Grimório.** Missões com tipo faltando ficam em reforma (§1.5, item 6).
- **Nenhuma meta depende do texto dos requisitos** do jogador. Os requisitos continuam no painel (aba Problema) e no juiz (AD-036), mas a checklist não muda conforme o que ele escreveu.

### 2.2 Dicas

- Três níveis por meta, abertos um de cada vez, só pela meta atual. Abrir o nível 2 exige ter aberto o 1.
- **Modelos por tipo de predicado** (abaixo) cobrem as metas comuns; cada missão escreve à mão só as dicas da **meta-chave** (a que mais trava, marcada ⚑ nas fichas). Isso tira ~300 textos do trabalho de autoria e mantém a voz consistente.
- Dica não tira XP no Praticar. Ter aberto o nível 3 em alguma meta tira só a estrela "sem dicas" quando a missão tiver esse bônus. No **Speedrun** as dicas ficam desligadas (as metas continuam visíveis: são o placar, não ajuda).
- O nível 2 pode ter um botão **Mostrar no canvas** (seleciona o nó ou abre a escola no Grimório). O nível 3 nunca mostra o desenho pronto.

| Predicado | Nível 1 (pergunta) | Nível 2 (onde olhar) | Nível 3 (forma) |
|---|---|---|---|
| `hasType` | "O que no seu desenho guarda/faz {papel}?" | "Procure na escola {escola} do Grimório." | "Um {tipo} faz esse papel; ligue-o a {vizinho}." |
| `edge` / `path` | "Por onde passa uma requisição de {origem} até {destino}?" | "Siga as setas a partir de {origem}: falta um elo depois de {último nó do caminho}." | "Ligue {de} → {para}." |
| `pathVia` (todo caminho passa por X) | "Existe algum jeito de chegar em {destino} sem passar por {X}?" | "Veja a seta {nó que fura}: ela pula {X}." | "Faça {X} ficar entre {antes} e {destino}, e tire a ligação direta." |
| `config` | "Que configuração de {nó} muda {efeito}?" | "Abra Configurar em {nó} e olhe {campo}." | "Com {campo} {direção}, a meta passa; teste e olhe o valor ao vivo." |
| `replicas` / `noFinding SPOF` | "Se {nó} cair, o que acontece com quem depende dele?" | "Achados aponta {nó} como ponto único." | "Mais de uma réplica de {nó}, ou uma réplica de leitura, resolve." |
| `metric` (capacidade) | "Qual nó satura primeiro quando a carga sobe?" | "A linha de status do HUD diz o gargalo: {gargalo}." | "Ou o {gargalo} ganha réplicas, ou parte do tráfego deixa de chegar nele (cache, fila, limite)." |
| `metric` (p99) | "Onde a requisição passa mais tempo?" | "Métricas mostra a latência por nó; {nó mais lento} domina." | "Tire {nó mais lento} do caminho quente ou faça ele ficar menos cheio." |
| `metric` (custo) | "O que está caro e quase parado?" | "Inspetor mostra réplicas com carga abaixo de 30 %: {nós}." | "Reduza réplicas ociosas ou troque por um componente mais barato no mesmo papel." |
| `underDisaster` | "O que acontece com {alvo} quando {desastre}?" | "Ligue {desastre} no modo Desastre e veja quem fica vermelho." | "Quem assume quando {alvo} falha? Redundância ou um caminho alternativo." |

Os `{campos}` vêm do grafo e da avaliação no momento da dica, então a dica fala do desenho do jogador, não de um desenho ideal.

### 2.3 Objetivo, vitória e o juiz

- O **objetivo** é a frase de topo do painel, com três medidores (capacidade/carga, p99/meta, custo/teto). Ele é calculado com o mesmo caminho do AD-051 (`evaluateCostBudget` + `findHeadroom` na carga de referência), generalizado para missões sem teto.
- **Submeter continua sempre liberado.** Errar e ler o veredito ensina. Com metas abertas, o diálogo de envio diz "Faltam 2 metas: Contador compartilhado, Segure a enxurrada. Enviar mesmo assim?".
- **Missão concluída (selo)** = veredito PASS ou PARTIAL **e** objetivo + metas ✓ no grafo submetido. Se o juiz der PASS com uma meta aberta (o LLM foi generoso), a missão fica "aprovada pelo conselho, metas pendentes" e não sela; isso só pode acontecer se a meta checa algo que a rubrica não checa, e cada caso vira ajuste de rubrica.
- As metas **não substituem** a rubrica estrutural: a rubrica pune (blocker/major), as metas guiam. A task M-03 escreve um teste por missão garantindo que o desenho de referência passa em todas as metas e na rubrica.

### 2.4 Recompensa

- **Selo**: XP do AD-053, sem mudança.
- **Estrela**: +15 % do XP base da dificuldade, uma vez por estrela (fácil 15, médio 30, difícil 52) (prov.). Entra como linha `star` no `XpLine` e respeita a regra "só a melhora conta".
- **Conquistas novas** (propostas): `constellation` (3 estrelas em 5 missões, 75 XP) e `unaided` (selar 5 missões sem abrir dica nível 3, 50 XP).
- **Desbloqueio**: o que a missão abre na trilha (§5), mostrado no resultado: "Liberou: Fila com veneno e Gerador de ID".

---

## 3. Fichas das 27 missões

### 3.0 Como ler as fichas

Notação curta dos predicados (o modelo completo está na §6):

| Notação | Significa |
|---|---|
| `has(T)` · `has(T, n)` | existe nó do tipo T (pelo menos n) |
| `edge(A→B)` | aresta direta de um nó A para um nó B |
| `reach(A⇒B)` | existe caminho de A até B |
| `via(A⇒B : X)` | **todo** caminho de A até B passa por X |
| `cfg(T.campo op v)` | config de algum nó T (ou de todos, com `∀`) |
| `reps(T ≥ n)` | réplicas do nó T |
| `no(CÓDIGO @ T)` | `analyzeTopology` não aponta o achado CÓDIGO (opcionalmente só em nós T) |
| `m(métrica op v)` | métrica do motor **na carga da missão**: `cap` (fator do `findHeadroom`), `p99`, `p99r`/`p99w` (leitura/escrita), `disp`, `custo`, `util[T]`, `drop[T]`, `lag[T]`, `hit` |
| `sob(D @ alvo){…}` | o mesmo, com o Desastre D do catálogo (`failure-catalog.ts`) aplicado ao alvo |
| `client_*`, `store_*`, `cache_*` | grupos: clientes; `sql_db`/`nosql_db`/`object_storage`; `cache_redis`/`cdn` |

"Carga da missão" é a escala de jogo (cabe no slider de 500 a 80.000 RPS); o enunciado continua com os números de entrevista, que a ficha cita no Pedido quando ajudam. ⚑ marca a meta-chave, a única com dicas escritas à mão; as outras usam os modelos da §2.2. Tudo marcado (prov.) é para balancear com `BALANCEAMENTO.md`.

### 3.1 Ato I

#### 1 · Encurtador de URL · `url-shortener` · fácil · tutorial
- **Pedido:** Cartório dos Atalhos (no molde do Bit.ly): "Nossos endereços são enormes. Queremos um código curto que leve ao original, e rápido, mesmo quando um link viraliza."
- **Ensina:** cache-aside numa carga de leitura pesada · apoio: balanceador, armazenamento persistente.
- **Objetivo:** aguentar 3.000 RPS (99 % leitura) com p99 ≤ 60 ms e disponibilidade ≥ 99,9 % (prov.).
- **Metas:**
  1. Quem pede — `has(client_*)`
  2. Porta de entrada — `edge(client_* → load_balancer)` e `edge(load_balancer → app_server)`
  3. Onde mora o link — `reach(app_server ⇒ store_*)`
  4. ⚑ Lembrar o que é lido — `has(cache_redis)` e `no(CACHE_OFF_PATH)` e `cfg(cache_redis.hitRate ≥ 80)`
  5. Aguentar o viral — `m(cap ≥ 1)` e `m(p99 ≤ 60)`
- **Bônus:** ★ sem ponto único no caminho de leitura `no(SPOF @ load_balancer, app_server, cache_redis)` · ★ custo ≤ $900/mês (prov.) · ★ aguenta `sob(cache_stampede @ cache_redis){ m(disp ≥ 99,5) }`
- **Dicas ⚑:** 1) "De cada 100 acessos, 99 só leem. Precisa ir no banco toda vez?" 2) "A escola Dados tem algo que guarda resposta recente na memória." 3) "Um Cache entre o App Server e o banco, com taxa de acerto alta, tira a maioria das leituras do banco."
- **Tutorial:** as metas 1–4 substituem os 13 passos de `guided-mode.ts`. No modo guiado, o nível 3 de cada meta abre sozinho e o holofote aponta a runa ou a porta certa; ao cumprir, o holofote some. O resto do painel é igual ao das outras missões, então quem termina o tutorial já sabe ler qualquer missão.
- **Recompensa:** selo + 100 XP; libera Rate Limiter e Pastebin.

#### 2 · Rate Limiter · `rate-limiter` · fácil
- **Pedido:** Tesouraria de Arkam (no molde da Stripe): "Um script está esgotando nossa API. Limite cada chave, sem punir os honestos e sem contar em dobro entre servidores."
- **Ensina:** contador compartilhado e descarte de excesso (429) · apoio: gateway na borda, Redis.
- **Objetivo:** aguentar 1.000 RPS (90 % leitura) com p99 ≤ 50 ms, disponibilidade ≥ 99,9 % e custo ≤ $3.550/mês (teto atual, AD-051).
- **Metas:**
  1. Porta de entrada — `edge(client_* → api_gateway)`
  2. Contar antes de gastar — `via(client_* ⇒ app_server : rate_limiter)`
  3. Contador compartilhado — `edge(rate_limiter → cache_redis)`
  4. ⚑ Segure a enxurrada — `sob(traffic_surge){ m(util[app_server] < 1) e m(drop[rate_limiter] > 0) }`
- **Bônus:** ★ custo ≤ 85 % do teto · ★ contador sem ponto único `no(SPOF @ cache_redis)` · ★ aguenta `sob(connection_flap @ cache_redis){ m(disp ≥ 99,9) }`
- **Dicas ⚑:** 1) "Num pico de 5×, quem passou do limite deveria chegar no App Server?" 2) "Abra Configurar no Rate Limiter e olhe o limite por segundo." 3) "O limite total tem que caber no que as réplicas do App Server atendem; o que passar disso vira 429 antes de chegar nelas."
- **Recompensa:** selo + 100 XP; libera Cache que mente (nova). É o exemplo dos mockups.

#### 3 · Pastebin · `pastebin` · fácil
- **Pedido:** Copistas do Arquivo (no molde do Pastebin): "Gente cola textos e compartilha o link. Quase ninguém escreve, todo mundo lê, e os textos vencem sozinhos."
- **Ensina:** separar conteúdo grande (blob) de metadados · apoio: TTL, cache na frente.
- **Objetivo:** 1.530 RPS (98 % leitura) com p99 ≤ 80 ms e custo ≤ $3.350/mês (teto atual).
- **Metas:**
  1. Onde mora o texto — `reach(app_server ⇒ object_storage)`
  2. Onde mora o índice — `reach(app_server ⇒ sql_db|nosql_db)` sem `forbidden: paste-in-sql-rows` (anti-padrão da rubrica)
  3. ⚑ Leitura barata — `has(cache_redis)` e `no(CACHE_OFF_PATH)` e `cfg(cache_redis.hitRate ≥ 80)`
  4. Limpeza sozinha — `reach(* ⇒ worker)` ligado ao armazenamento (job de expiração)
- **Bônus:** ★ custo ≤ 85 % do teto · ★ `m(p99r ≤ 30)` · ★ aguenta `sob(instance_crash @ app_server){ m(disp ≥ 99,9) }`
- **Dicas ⚑:** 1) "O mesmo texto é lido milhares de vezes. Onde ele poderia ficar mais perto?" 2) "Um Cache precisa estar no caminho entre o App Server e o armazenamento, não solto." 3) "App Server consulta o Cache primeiro; só o que errar vai ao armazenamento."
- **Recompensa:** selo + 100 XP; libera Sistema de notificações.

#### 4 · Gerador de ID distribuído · `unique-id-gen` · fácil
- **Pedido:** Ordem dos Selos (no molde do X): "Cada mensagem precisa de um número único e em ordem de tempo, gerado em vários servidores sem perguntar a um banco."
- **Ensina:** coordenação sem ponto central (Snowflake) · apoio: escala horizontal sem estado.
- **Objetivo:** 10.000 RPS de escrita com p99 ≤ 20 ms (prov.).
- **Metas:**
  1. Servidores que geram — `reps(app_server ≥ 2)` e `cfg(∀ app_server.stateless = true)`
  2. ⚑ Sem ida ao banco por ID — `não reach(app_server ⇒ sql_db|nosql_db)` no caminho de escrita
  3. Distribuir quem pede — `has(load_balancer)` antes dos App Servers
  4. Aguentar — `m(cap ≥ 1)` e `m(p99 ≤ 20)`
- **Bônus:** ★ `no(SPOF)` · ★ aguenta `sob(instance_crash @ app_server){ m(disp ≥ 99,9) }`
- **Dicas ⚑:** 1) "Se cada ID pede um número ao banco, quem vira o gargalo?" 2) "Olhe a seta App Server → banco: ela está no caminho de cada ID." 3) "Cada servidor monta o ID com relógio + número da máquina + contador local; o banco sai do caminho."
- **Observação:** o motor não modela relógio nem colisão; a missão ensina a forma (sem ida ao banco), e o juiz LLM avalia a explicação nas notas de implementação.
- **Recompensa:** selo + 100 XP; libera Cache distribuído.

#### 5 · Cache distribuído · `distributed-cache` · fácil
- **Pedido:** Guilda da Memória (no molde da Meta): "Nosso cache único não aguenta mais. Espalhe as chaves por vários nós sem que um nó novo apague tudo."
- **Ensina:** espalhar chaves (hash consistente) e proteger de avalanche · apoio: LRU.
- **Objetivo:** 20.000 RPS (98 % leitura) com p99 ≤ 15 ms (prov.).
- **Metas:**
  1. Vários nós de cache — `reps(cache_redis ≥ 3)` ou `has(cache_redis, 3)`
  2. Distribuir — `has(load_balancer)` com `cfg(load_balancer.algorithm = consistent_hash)` (valor novo no `LbAlgorithm`; hoje só há `round_robin`, `least_conn`, `ip_hash`)
  3. Despejo certo — `cfg(cache_redis.eviction = lru)`
  4. ⚑ Avalanche contida — `sob(cache_stampede @ cache_redis){ m(util[store_*] < 1) }`
- **Bônus:** ★ `m(hit ≥ 95)` · ★ custo ≤ teto (prov.) · ★ `no(SPOF @ load_balancer)`
- **Dicas ⚑:** 1) "Se todo o cache esvaziar de uma vez, o que acontece com o banco atrás?" 2) "Veja a utilização da origem com Avalanche no cache ligada no modo Desastre." 3) "A origem precisa aguentar a onda de erros, ou só uma requisição por chave pode ir buscar (singleflight)."
- **Recompensa:** selo + 100 XP; libera Key-Value Store.

#### 6 · Sistema de notificações · `notification-system` · fácil
- **Pedido:** Correio dos Corvos (no molde da Uber): "Avisos por push, e-mail e SMS. Quem pede o aviso não pode esperar a entrega."
- **Ensina:** fila desacoplando produtor e consumidor · apoio: worker por canal.
- **Objetivo:** 4.000 RPS de escrita com p99 de aceite ≤ 50 ms e fila sem crescer (prov.).
- **Metas:**
  1. ⚑ Aceitar e enfileirar — `via(app_server ⇒ worker : message_queue)`
  2. Quem entrega — `edge(message_queue → worker)` e `reach(worker ⇒ notification)`
  3. Fila que esvazia — `m(lag[message_queue] ≤ 5 s)` e `no(QUEUE_BACKLOG)`
  4. Aceite rápido — `m(p99w ≤ 50)`
- **Bônus:** ★ `cfg(worker.dlq = true)` · ★ `cfg(notification.dedupeWindowSec ≥ 60)` · ★ aguenta `sob(traffic_surge){ m(lag[message_queue] ≤ 60 s) }`
- **Dicas ⚑:** 1) "Quem pede o aviso precisa esperar o SMS chegar?" 2) "A escola Mensageria tem quem guarda pedidos pra depois." 3) "App Server publica na Message Queue e responde; Workers consomem da fila e entregam."
- **Recompensa:** selo + 100 XP; libera Fila com veneno (nova).

#### 7 · Key-Value Store · `key-value-store` · fácil
- **Pedido:** Cofres de Amazônia (no molde da Amazon): "Guardar bilhões de pares chave-valor, sempre de pé, mesmo perdendo um cofre."
- **Ensina:** particionar e replicar (quórum) · apoio: CAP.
- **Objetivo:** 15.000 RPS (80 % leitura) com p99 ≤ 25 ms e disponibilidade ≥ 99,95 % (prov.).
- **Metas:**
  1. Armazém distribuído — `has(nosql_db)` com `cfg(nosql_db.shardCount ≥ 3)`
  2. Rotear pra partição certa — `edge(load_balancer → *)` antes do `nosql_db`
  3. ⚑ Cópias — `reps(nosql_db ≥ 3)` e `cfg(nosql_db.consistency = quorum)` (o `NosqlDbConfig` não tem fator de replicação; réplicas fazem esse papel)
  4. Aguentar — `m(cap ≥ 1)` e `m(disp ≥ 99,95)`
- **Bônus:** ★ `no(CONSISTENCY_RISK)` · ★ aguenta `sob(az_failure){ m(disp ≥ 99,9) }` · ★ `no(HOT_PARTITION)`
- **Dicas ⚑:** 1) "Se um cofre cai, onde está a cópia daquela chave?" 2) "Réplicas do NoSQL e, em Configurar, a consistência." 3) "Três cópias, e ler/escrever em maioria (quórum), garante que leitura e escrita se encontram."
- **Recompensa:** selo + 100 XP; com 5 selos do Ato I abre o Ato II.

### 3.2 Ato II

#### 8 · Chat em tempo real · `chat-system` · médio
- **Pedido:** Sussurros de Vel (no molde do WhatsApp): "Mensagens instantâneas entre duas pessoas, e quem está offline recebe quando voltar."
- **Ensina:** conexão persistente + entrega offline · apoio: histórico particionado.
- **Objetivo:** 10.000 RPS com p99 de entrega ≤ 150 ms (prov.).
- **Metas:**
  1. Conexão aberta — `edge(client_* → websocket_gateway)`
  2. ⚑ Quem está offline — `reach(app_server ⇒ message_queue)` e consumidor ligado
  3. Histórico particionado — `has(nosql_db)` com `cfg(nosql_db.shardCount ≥ 4)`
  4. Aguentar — `m(cap ≥ 1)` e `m(p99 ≤ 150)`
- **Bônus:** ★ `no(SPOF @ websocket_gateway)` · ★ `cfg(websocket_gateway.fanOutLimit ≥ 500)` (prov.) · ★ aguenta `sob(instance_crash @ websocket_gateway)`
- **Dicas ⚑:** 1) "Se o destinatário está desconectado, onde a mensagem espera?" 2) "Mensageria: algo que segura até alguém consumir." 3) "O App Server publica numa fila por destinatário; quando ele reconecta, o gateway entrega o que acumulou."
- **Recompensa:** selo + 200 XP.

#### 9 · News Feed · `news-feed` · médio
- **Pedido:** Mural da Cidade (no molde do feed da Meta/X): "Cada um vê as postagens de quem segue, na hora. Alguns têm milhões de seguidores."
- **Ensina:** fan-out na escrita vs na leitura (híbrido) · apoio: timeline em cache.
- **Objetivo:** 11.000 RPS (90 % leitura) com p99 de leitura ≤ 100 ms (prov.).
- **Metas:**
  1. Timeline pronta — `has(cache_redis)` no caminho de leitura do feed
  2. ⚑ Espalhar sem travar — `via(app_server ⇒ worker : message_queue)` no caminho de escrita
  3. Grafo social guardado — `reach(app_server ⇒ nosql_db)`
  4. Aguentar — `m(cap ≥ 1)` e `m(p99r ≤ 100)`
- **Bônus:** ★ `m(hit ≥ 90)` · ★ `no(QUEUE_BACKLOG)` · ★ aguenta `sob(traffic_surge)`
- **Dicas ⚑:** 1) "Quando alguém posta, quem precisa saber? Isso deve acontecer antes de responder?" 2) "O fan-out é trabalho de fundo: Mensageria + Worker." 3) "Postar grava e publica na fila; Workers escrevem nas timelines em cache. Contas gigantes ficam de fora e são lidas na hora."
- **Recompensa:** selo + 200 XP.

#### 10 · Autocomplete · `search-autocomplete` · médio
- **Pedido:** Oráculo das Letras (no molde do Google): "A cada letra digitada, as dez sugestões mais buscadas, em menos que um piscar."
- **Ensina:** cache na borda para respostas iguais · apoio: estrutura de prefixo, atualização fora do caminho.
- **Objetivo:** 20.000 RPS (99 % leitura) com p99 ≤ 40 ms (prov.).
- **Metas:**
  1. ⚑ Resposta na borda — `edge(client_* → cdn)` e `cfg(cdn.hitRate ≥ 80)`
  2. Prefixos quentes em memória — `has(cache_redis)` atrás do App Server
  3. Atualizar fora do caminho — `reach(* ⇒ worker)` sem estar em `via(client ⇒ app_server)`
  4. Rápido — `m(p99 ≤ 40)`
- **Bônus:** ★ `cfg(cdn.ttlSeconds ≥ 300)` · ★ custo ≤ teto (prov.) · ★ aguenta `sob(high_latency)`
- **Dicas ⚑:** 1) "Quantas pessoas digitam 'pre' por segundo? Elas recebem a mesma resposta?" 2) "Escola Borda." 3) "Uma CDN na frente responde prefixos populares sem chegar no App Server."
- **Recompensa:** selo + 200 XP.

#### 11 · Instagram · `instagram` · médio
- **Pedido:** Galeria Viva (no molde do Instagram): "Fotos postadas aos milhões, vistas aos bilhões, com miniaturas prontas."
- **Ensina:** mídia em object storage + CDN + processamento assíncrono.
- **Objetivo:** 15.000 RPS (90 % leitura) com p99 de leitura ≤ 80 ms (prov.).
- **Metas:**
  1. Onde mora a foto — `reach(app_server ⇒ object_storage)`
  2. ⚑ Entregar da borda — `via(client_* ⇒ object_storage : cdn)` no caminho de leitura
  3. Miniaturas depois — `reach(* ⇒ worker)` a partir de uma fila
  4. Aguentar — `m(cap ≥ 1)` e `m(p99r ≤ 80)`
- **Bônus:** ★ `cfg(cdn.hitRate ≥ 90)` · ★ `cfg(worker.dlq = true)` · ★ aguenta `sob(traffic_surge)`
- **Dicas ⚑:** 1) "Uma foto viral é baixada do mesmo lugar por todo mundo?" 2) "Escola Borda: CDN entre o cliente e o armazenamento." 3) "Leitura de mídia passa pela CDN; só o que ela não tem vai ao object storage."
- **Recompensa:** selo + 200 XP.

#### 12 · Armazenamento em nuvem · `google-drive` · médio · **em reforma**
- **Pedido:** Baú Compartilhado (no molde do Google Drive): "Arquivos grandes que sincronizam entre aparelhos e retomam o envio se a conexão cair."
- **Ensina:** metadados separados de blocos + envio em partes.
- **Bloqueio:** a rubrica exige `metadata_db`, que não existe. **Proposta:** trocar por `sql_db` com `accessPattern` qualquer e um novo campo opcional de papel `role: 'metadata'` (ou simplesmente aceitar `sql_db|nosql_db` na rubrica).
- **Objetivo:** 6.000 RPS (70 % leitura) com p99 de metadados ≤ 60 ms (prov.).
- **Metas:**
  1. Blocos no armazém — `reach(app_server ⇒ object_storage)`
  2. ⚑ Índice à parte — `reach(app_server ⇒ sql_db|nosql_db)` e os dois armazenamentos distintos
  3. Avisar outros aparelhos — `reach(app_server ⇒ message_queue|pub_sub)`
  4. Aguentar — `m(cap ≥ 1)`
- **Bônus:** ★ `cfg(object_storage.replication = multi_region)` · ★ `no(SINGLE_PRIMARY)` · ★ aguenta `sob(disk_failure @ sql_db)`
- **Dicas ⚑:** 1) "Listar uma pasta precisa abrir os arquivos?" 2) "O nome, tamanho e versão de cada arquivo podem morar num banco pequeno." 3) "Blocos no object storage; quem é dono de quê e qual a versão, num banco separado."
- **Recompensa:** selo + 200 XP.

#### 13 · Busca por proximidade · `yelp-nearby` · médio
- **Pedido:** Mapa das Tavernas (no molde do Yelp): "Os lugares abertos num raio de 2 km, ordenados por nota."
- **Ensina:** índice espacial (geohash) num motor de busca · apoio: cache de áreas populares.
- **Objetivo:** 10.000 RPS (95 % leitura) com p99 ≤ 120 ms (prov.).
- **Metas:**
  1. ⚑ Índice que entende lugar — `reach(app_server ⇒ search_engine)`
  2. Áreas quentes — `has(cache_redis)` no caminho de leitura
  3. Busca com fôlego — `cfg(search_engine.replicaCount ≥ 2)`
  4. Aguentar — `m(cap ≥ 1)` e `m(p99 ≤ 120)`
- **Bônus:** ★ `m(hit ≥ 70)` · ★ `cfg(search.shardCount ≥ 2)` · ★ aguenta `sob(instance_crash @ search_engine)`
- **Dicas ⚑:** 1) "Calcular a distância de todos os lugares do mundo a cada busca escala?" 2) "Dados: Search Engine sabe filtrar por região." 3) "Indexe por geohash no Search Engine e calcule distância só no punhado que caiu na célula."
- **Recompensa:** selo + 200 XP.

#### 14 · Reserva de hotel · `hotel-booking` · médio
- **Pedido:** Estalagens do Reino (no molde do Booking.com): "Dois viajantes não podem ficar com o mesmo quarto, e a reserva segura o quarto enquanto pagam."
- **Ensina:** transação com consistência forte no inventário · apoio: reserva temporária (TTL).
- **Objetivo:** 5.000 RPS (90 % leitura) com p99 de escrita ≤ 120 ms (prov.).
- **Metas:**
  1. Inventário transacional — `reach(app_server ⇒ sql_db)` com `cfg(sql_db.consistency = strong)`
  2. ⚑ Escrever num lugar só — `cfg(sql_db.topologyRole = primary)` recebe todas as escritas (nenhuma escrita em réplica)
  3. Busca sem pesar no primário — `has(cache_redis)` ou `sql_db` réplica de leitura no caminho de leitura
  4. Aguentar — `m(cap ≥ 1)` e `m(p99w ≤ 120)`
- **Bônus:** ★ `no(SINGLE_PRIMARY)` (réplica pronta pra assumir) · ★ `m(util[sql_db primary] ≤ 0,7)` · ★ aguenta `sob(instance_crash @ sql_db)`
- **Dicas ⚑:** 1) "Se duas cópias do banco aceitam a mesma reserva ao mesmo tempo, quem ganha?" 2) "Configurar no SQL: papel do nó e acesso." 3) "Todas as reservas vão ao primário; réplicas e cache só servem busca."
- **Recompensa:** selo + 200 XP.

#### 15 · Streaming de vídeo · `youtube` · médio
- **Pedido:** Teatro das Lanternas (no molde do YouTube): "Vídeos enviados o dia todo, convertidos em várias qualidades e assistidos sem travar."
- **Ensina:** pipeline assíncrono de transcodificação + CDN.
- **Objetivo:** 3.060 RPS (98 % leitura) com p99 de leitura ≤ 80 ms e custo ≤ $8.450/mês (teto atual).
- **Metas:**
  1. Enviar e guardar — `reach(app_server ⇒ object_storage)`
  2. ⚑ Converter sem travar o envio — `via(app_server ⇒ worker : message_queue)`
  3. Assistir pela borda — `via(client_* ⇒ object_storage : cdn)` e `cfg(cdn.hitRate ≥ 90)`
  4. Metadados à parte — `reach(app_server ⇒ sql_db|nosql_db)`
  5. Aguentar dentro do teto — `m(cap ≥ 1)` e `m(custo ≤ teto)`
- **Bônus:** ★ custo ≤ 85 % · ★ `no(QUEUE_BACKLOG)` · ★ aguenta `sob(traffic_surge){ m(disp ≥ 99,5) }`
- **Dicas ⚑:** 1) "Converter um vídeo leva minutos. Quem enviou precisa esperar com a página aberta?" 2) "Mensageria + Worker." 3) "O envio grava o original e publica um pedido; Workers convertem e gravam cada qualidade."
- **Recompensa:** selo + 200 XP.

#### 16 · Motoristas próximos · `uber-ride` · médio
- **Pedido:** Carruagens de Aluguel (no molde da Uber): "Mostrar os carros perto do passageiro e atualizar a posição a cada poucos segundos."
- **Ensina:** posição volátil em memória + atualização em tempo real.
- **Objetivo:** 20.000 RPS (60 % escrita: posições) com p99 ≤ 100 ms (prov.).
- **Metas:**
  1. Canal ao vivo — `edge(client_* → websocket_gateway)`
  2. ⚑ Posição em memória — `reach(app_server ⇒ cache_redis)` recebe as escritas de posição, não o SQL
  3. Eventos da corrida — `reach(app_server ⇒ message_queue)`
  4. Aguentar — `m(cap ≥ 1)` e `m(util[sql_db] < 0,7)` se houver SQL
- **Bônus:** ★ `no(SPOF @ cache_redis)` · ★ `no(SPOF @ websocket_gateway)` · ★ aguenta `sob(network_partition)`
- **Dicas ⚑:** 1) "Uma posição de 3 s atrás ainda vale alguma coisa? Precisa durar pra sempre?" 2) "O SQL está recebendo todas as posições: veja a utilização dele." 3) "Posições vão a um Cache (geohash por chave); o banco guarda só a corrida."
- **Recompensa:** selo + 200 XP.

#### 17 · Feed de vídeos curtos · `tiktok-feed` · médio · **em reforma**
- **Pedido:** Praça dos Bufões (no molde do TikTok): "Um vídeo atrás do outro, escolhido pro gosto de cada um, começando na hora."
- **Ensina:** recomendação fora do caminho de entrega + CDN.
- **Bloqueio:** a rubrica exige `ml_service`, que não existe. **Proposta:** aceitar `microservice` com nota de implementação "ranking", ou criar o tipo `ml_service` na escola Computação.
- **Objetivo:** 25.000 RPS (99 % leitura) com p99 ≤ 80 ms (prov.).
- **Metas:** 1) Vídeos na borda `via(client ⇒ object_storage : cdn)` · 2) ⚑ Ranking à parte `reach(app_server ⇒ microservice)` com cache das listas `has(cache_redis)` · 3) Moderação depois `reach(* ⇒ worker)` via fila · 4) `m(cap ≥ 1)` e `m(p99 ≤ 80)`
- **Bônus:** ★ `cfg(cdn.hitRate ≥ 95)` · ★ `m(hit ≥ 90)` · ★ aguenta `sob(instance_crash @ microservice)` com feed ainda servido do cache
- **Dicas ⚑:** 1) "Calcular a recomendação a cada deslizar é necessário?" 2) "Um serviço próprio de ranking, com o resultado guardado em Cache." 3) "O ranking roda num serviço separado e grava listas prontas; o App Server só lê a lista."
- **Recompensa:** selo + 200 XP; com 5 selos do Ato II (e Tempestade de retries) abre o Ato III.

### 3.3 Ato III

#### 18 · Netflix, streaming adaptativo · `netflix-streaming` · difícil
- **Pedido:** Companhia dos Espelhos (no molde da Netflix): "Filmes inteiros em qualidade que se ajusta à conexão, perto de cada casa."
- **Ensina:** CDN de borda com escada de qualidades · apoio: pipeline de conversão.
- **Objetivo:** 40.000 RPS (99 % leitura) com p99 ≤ 60 ms e disponibilidade ≥ 99,95 % (prov.).
- **Metas:** 1) Escada de qualidades `via(app_server ⇒ worker : message_queue)` gravando em `object_storage` · 2) ⚑ Borda perto de casa `cfg(cdn.edgeRegions ≥ 5)` e `cfg(cdn.hitRate ≥ 95)` · 3) Origem protegida `m(util[object_storage] < 0,5)` · 4) `m(cap ≥ 1)` e `m(disp ≥ 99,95)`
- **Bônus:** ★ custo ≤ teto (prov.) · ★ aguenta `sob(az_failure)` · ★ aguenta `sob(cache_stampede @ cdn){ m(util[object_storage] < 1) }`
- **Dicas ⚑:** 1) "De onde sai o vídeo pra quem mora longe da origem?" 2) "Configurar na CDN: regiões e acerto." 3) "Muitas regiões e acerto alto: a origem quase não vê o tráfego de exibição."
- **Recompensa:** selo + 350 XP.

#### 19 · Venda de ingressos · `ticketmaster` · difícil
- **Pedido:** Arena dos Arautos (no molde da Ticketmaster): "Abriu a venda, meio reino entrou junto. Ninguém pode comprar um assento que não existe."
- **Ensina:** sala de espera (fila) + inventário com consistência forte · apoio: reserva com TTL.
- **Objetivo:** 2.200 RPS (90 % leitura) com p99 ≤ 200 ms e custo ≤ $2.750/mês (teto atual, **hard**).
- **Metas:**
  1. ⚑ Sala de espera — `via(client_* ⇒ app_server : message_queue)` no caminho de compra e `cfg(message_queue.durability = disk)`
  2. Inventário que não mente — `cfg(sql_db.consistency = strong)` e escritas só no primário
  3. Particionar o inventário — `cfg(sql_db.shardCount ≥ 2)`
  4. Segurar o assento — `has(cache_redis)` (reserva temporária) no caminho de compra
  5. Dentro do teto — `m(cap ≥ 1)` e `m(custo ≤ teto)`
- **Bônus:** ★ custo ≤ 85 % · ★ aguenta `sob(traffic_surge){ m(disp ≥ 99,5) }` · ★ `no(SPOF @ message_queue)`
- **Dicas ⚑:** 1) "Se todo mundo chega ao mesmo tempo no App Server, o que acontece com os primeiros?" 2) "Mensageria segura gente na ordem de chegada; configure durabilidade." 3) "Os compradores entram numa fila durável; o App Server admite no ritmo que o inventário aguenta."
- **Recompensa:** selo + 350 XP.

#### 20 · Google Maps · `google-maps` · difícil
- **Pedido:** Cartógrafos Reais (no molde do Google Maps): "O mapa em qualquer zoom, a rota mais curta, e a busca de endereços."
- **Ensina:** conteúdo pré-calculado na borda (tiles) · apoio: busca, rota pré-processada.
- **Objetivo:** 40.000 RPS (99 % leitura) com p99 ≤ 80 ms (prov.).
- **Metas:** 1) ⚑ Tiles na borda `via(client ⇒ object_storage : cdn)` com `cfg(cdn.ttlSeconds ≥ 3600)` · 2) Endereços `reach(app_server ⇒ search_engine)` · 3) Rotas quentes `has(cache_redis)` · 4) `m(cap ≥ 1)` e `m(p99 ≤ 80)`
- **Bônus:** ★ `cfg(cdn.hitRate ≥ 95)` · ★ rota pré-processada por Worker `reach(* ⇒ worker)` · ★ aguenta `sob(high_latency)`
- **Dicas ⚑:** 1) "O pedaço de mapa da Avenida Paulista no zoom 15 muda a cada segundo?" 2) "Borda + armazenamento de objetos, com TTL longo." 3) "Gere os tiles antes, guarde no object storage e sirva pela CDN."
- **Recompensa:** selo + 350 XP.

#### 21 · Edição colaborativa · `google-docs` · difícil
- **Pedido:** Scriptorium (no molde do Google Docs): "Vários escribas no mesmo pergaminho, vendo as letras uns dos outros, sem perder nada."
- **Ensina:** difusão de operações em tempo real + log de operações.
- **Objetivo:** 15.000 RPS (50/50) com p99 ≤ 100 ms (prov.).
- **Metas:** 1) Canal ao vivo `edge(client_* → websocket_gateway)` · 2) ⚑ Log de operações `reach(app_server ⇒ message_queue|kafka)` antes do armazenamento · 3) Documento persistido `reach(* ⇒ nosql_db)` · 4) `m(cap ≥ 1)` e `m(p99 ≤ 100)`
- **Bônus:** ★ `no(SPOF @ websocket_gateway)` · ★ `cfg(kafka.partitionCount ≥ 4)` · ★ aguenta `sob(connection_flap @ websocket_gateway)`
- **Dicas ⚑:** 1) "Se duas pessoas digitam na mesma linha, em que ordem as letras entram?" 2) "Um log ordenado de operações (Mensageria) antes de gravar." 3) "Toda edição vira uma operação num log por documento; o servidor aplica em ordem e difunde."
- **Observação:** OT/CRDT não é modelado; o juiz LLM avalia a explicação nas notas.
- **Recompensa:** selo + 350 XP.

#### 22 · Sistema de pagamentos · `stripe-payments` · difícil
- **Pedido:** Banco do Selo Duplo (no molde da Stripe): "Cobrar uma vez, mesmo que o cliente aperte três vezes, e nunca perder um centavo no livro."
- **Ensina:** idempotência + livro contábil imutável · apoio: webhook com retentativa.
- **Objetivo:** 8.000 RPS (50/50) com p99 de escrita ≤ 200 ms e disponibilidade ≥ 99,95 % (prov.).
- **Metas:** 1) Porta autenticada `edge(client_* → api_gateway)` com `cfg(api_gateway.authRequired = true)` · 2) ⚑ Chave de idempotência `reach(app_server ⇒ cache_redis)` antes do `sql_db` · 3) Livro forte `cfg(sql_db.consistency = strong)` e `cfg(sql_db.replicationFactor ≥ 2)` · 4) Webhooks depois `via(app_server ⇒ worker : message_queue)` com `cfg(worker.dlq = true)` · 5) `m(disp ≥ 99,95)`
- **Bônus:** ★ `no(SINGLE_PRIMARY)` · ★ aguenta `sob(instance_crash @ sql_db)` · ★ `cfg(api_gateway.retryMax ≤ 2)` (retentativa contida)
- **Dicas ⚑:** 1) "O cliente apertou 'pagar' de novo porque a tela travou. Como o servidor sabe que é o mesmo pedido?" 2) "Algo rápido que lembra 'esta chave já foi processada'." 3) "Cada cobrança traz uma chave; o App Server confere no Cache antes de gravar e devolve a resposta salva se já existir."
- **Recompensa:** selo + 350 XP.

#### 23 · Videoconferência · `zoom-conference` · difícil · **em reforma**
- **Bloqueio:** a rubrica exige `media_server`, `signaling_server`, `turn_server`. **Proposta:** criar a escola "Mídia" (ou entrar em Tráfego) com os três tipos, perfis no `component-profiles.ts` e runas; até lá a missão fica fora da trilha.
- **Pedido:** Conselho à Distância (no molde do Zoom): "Reuniões de vídeo com dezenas de rostos, atravessando qualquer rede."
- **Ensina:** SFU, sinalização e travessia de NAT.
- **Metas (com os tipos novos):** 1) Sinalização `edge(client → signaling_server)` · 2) ⚑ Mídia por SFU `edge(client → media_server)` e `não edge(client → client)` · 3) Rede difícil `has(turn_server)` · 4) `m(cap ≥ 1)` com `reps(media_server ≥ 2)`
- **Dicas ⚑:** 1) "Com 20 pessoas, cada uma mandando vídeo pra 19, quanto sobe da sua conexão?" 2) "Um servidor no meio que recebe uma vez e repassa." 3) "Cada participante manda um fluxo ao SFU; o SFU encaminha a cada um só o que ele precisa."
- **Recompensa:** selo + 350 XP.

#### 24 · Delivery de comida · `doordash-delivery` · difícil
- **Pedido:** Mensageiros da Feira (no molde da DoorDash): "Pedido feito, cozinha avisada, entregador escolhido, cliente acompanhando no mapa."
- **Ensina:** máquina de estados por eventos + despacho · apoio: tempo real.
- **Objetivo:** 12.000 RPS (70 % leitura) com p99 ≤ 150 ms (prov.).
- **Metas:** 1) ⚑ Eventos do pedido `reach(app_server ⇒ message_queue)` com consumidor `worker` · 2) Posição viva `reach(* ⇒ cache_redis)` · 3) Acompanhar `edge(client_* → websocket_gateway)` · 4) `m(cap ≥ 1)` e `no(QUEUE_BACKLOG)`
- **Bônus:** ★ `cfg(worker.dlq = true)` · ★ `no(SPOF @ message_queue)` · ★ aguenta `sob(traffic_surge)` (hora do almoço)
- **Dicas ⚑:** 1) "'Pedido aceito', 'saiu da cozinha', 'entregue': quem precisa saber de cada um?" 2) "Mensageria: cada mudança de estado vira um evento." 3) "O App Server publica a transição; despacho, notificação e rastreio consomem do mesmo fluxo."
- **Recompensa:** selo + 350 XP.

#### 25 · Message queue distribuída · `distributed-kafka` · difícil
- **Pedido:** Rio dos Registros (no molde do Kafka/LinkedIn): "Um fluxo de eventos que nunca perde nada, em ordem por chave, lido por muitos grupos."
- **Ensina:** log particionado e replicado · apoio: grupos de consumo.
- **Objetivo:** 30.000 RPS de escrita com atraso de consumo ≤ 5 s (prov.).
- **Metas:** 1) Log particionado `has(kafka)` com `cfg(kafka.partitionCount ≥ 8)` · 2) ⚑ Não perder nada `cfg(kafka.replicationFactor ≥ 3)` · 3) Grupos de consumo `has(worker, 2)` lendo do mesmo `kafka` · 4) `m(lag[kafka] ≤ 5 s)` e `no(QUEUE_BACKLOG)`
- **Bônus:** ★ retenção longa em `object_storage` · ★ aguenta `sob(instance_crash @ kafka)` · ★ `no(HOT_PARTITION)`
- **Dicas ⚑:** 1) "Se o nó líder de uma partição morre, quem tem as últimas mensagens?" 2) "Configurar no Kafka: fator de replicação." 3) "Três cópias por partição, e o líder só confirma depois que as réplicas sincronizadas gravaram."
- **Recompensa:** selo + 350 XP.

#### 26 · Object storage · `s3-storage` · difícil · **em reforma**
- **Bloqueio:** `metadata_db` (ver missão 12). Mesma proposta.
- **Pedido:** Grande Armazém (no molde do S3): "Guardar qualquer coisa, de qualquer tamanho, e não perder mesmo se um galpão pegar fogo."
- **Ensina:** dados e metadados separados + durabilidade entre zonas.
- **Metas:** 1) Metadados à parte `reach(app_server ⇒ sql_db|nosql_db)` · 2) ⚑ Durável entre zonas `cfg(object_storage.replication = multi_region)` e aguenta `sob(az_failure){ m(disp ≥ 99,9) }` · 3) Distribuir `has(load_balancer)` · 4) `m(cap ≥ 1)`
- **Dicas ⚑:** 1) "Se uma zona inteira some, onde estão os pedaços do arquivo?" 2) "Configurar no Object Storage: replicação." 3) "Espalhe os dados por regiões (ou por partes com paridade) e mantenha o índice num banco replicado."
- **Recompensa:** selo + 350 XP.

#### 27 · Lock distribuído · `distributed-lock` · difícil · **em reforma**
- **Bloqueio:** `consensus_service` não existe. **Proposta:** criar o tipo na escola Dados (perfil: 3 a 5 réplicas, escrita lenta, consistência forte).
- **Pedido:** Guardiões da Chave (no molde do Chubby): "Só um servidor por vez pode mexer num recurso, mesmo com rede caindo."
- **Ensina:** consenso, lease e fencing token.
- **Metas:** 1) Serviço de consenso `has(consensus_service)` com `reps ≥ 3` (ímpar) · 2) ⚑ Lease com prazo (config nova `leaseTtlSec`) · 3) `no(SPOF)` · 4) aguenta `sob(network_partition){ no write em dois líderes }` (exige o motor saber de líder)
- **Dicas ⚑:** 1) "Se o dono do lock trava e nunca devolve, quem libera?" 2) "O lock precisa de prazo." 3) "Lease com TTL renovado por batimento; quem perde o prazo perde o lock, e um número crescente (fencing) barra o atrasado."
- **Recompensa:** selo + 350 XP.
