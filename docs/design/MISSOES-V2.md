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
