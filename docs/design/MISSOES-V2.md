# Missões v2: cinco missões, muito bem feitas

Status: **fichas implementadas · 2026-12-05** (M-04..M-08: `libs/shared/src/missions/fichas/`, catálogo de 5, medições no §10). Painel, Estimativa, progresso e Quadro novos ainda não (outra leva). Lê junto com `CANVAS-V2.md` (painel Missão), `FEATURES-V2.md` (Diagnóstico do dia), `.specs/features/roguelike/` (Ultimato) e `.specs/STATE.md` (AD-006, AD-014, AD-015, AD-016, AD-027, AD-036, AD-051, AD-053, AD-054).

Mockups: `mockups/missoes/painel-missao.html` (painel Missão, desktop e mobile) e `mockups/missoes/trilha.html` (as cinco missões no Quadro). Gerados por `python3 docs/design/tools/missoes/build.py`, que reaproveita o template do canvas v2 (`tools/canvas-v2/page.html`) e troca só o painel e a folha Missão.

**Números.** As escalas de entrevista vêm de `ENTREVISTAS.md` §7 e as contas e medições de `BALANCEAMENTO.md` §8, com os custos propostos em BALANCEAMENTO §10 (DNS $0/milhão, LB $0,05/milhão + $20, CDN $0,10/milhão, serverless $0,40/milhão) e duas regras novas do motor que as missões **pressupõem**: Cache indisponível vira miss (§10 item 9) e 429 de excedente fica fora do SLI (§10 item 10). Capacidades: as de `component-profiles.ts` (App Server 2.000 RPS por réplica, SQL 5.000 leituras e 1.200 escritas, Worker 400, WebSocket Gateway 10.000 RPS, Cache 100.000). Os números de p99, tetos e desenhos de referência foram medidos na task M-08 e **re-medidos** (§10) depois que os preços de BALANCEAMENTO §10 itens 1–4 e o novo preço do API Gateway entraram no motor (AD-064).

Nomes: modo roguelike = **Ultimato**; a aba de injeção de falhas = **Desastre**. Missões têm **tipo real + nome fantasia** (§0.2): o tipo ("Encurtador de links") vem sempre primeiro e em destaque; o nome fantasia ("Atalhos do Escriba") dá o tema. Nenhuma marca real no nome, no pedido nem no enunciado. No texto pode aparecer "como os apps de mensagem que você usa".

---

## 0. A decisão em uma frase

O jogo passa de 27 missões para **5**: duas fáceis, duas médias, uma difícil. Cada uma tem um objetivo que se mede na tela, de 4 a 6 metas que o próprio jogo checa enquanto você desenha (predicados sobre o `ArchitectureGraph` e a simulação, nunca IA), dicas escritas à mão para **toda** meta, três desenhos de referência e perguntas de entrevistador jogáveis. Menos missões, mas nenhuma em que o jogador fique sem saber o próximo passo.

### 0.1 Por que estas cinco

Três listas públicas de preparação para entrevista, consultadas em 2026-12-05, concordam no núcleo: encurtador de links e limitador de taxa abrem quase toda lista como as perguntas mais universais e de escopo mais fechado; chat e feed aparecem como as médias clássicas; corridas e entregas por aplicativo fecham a lista como as mais difíceis das comuns (uma delas classifica "muito difícil"; outra põe o feed como médio e corridas como difícil). Fontes: [Design Gurus, 30 perguntas por dificuldade](https://designgurus.substack.com/p/30-system-design-interview-questions), [Design Gurus, top 10 de 2025](https://designgurus.substack.com/p/top-10-system-design-interview-questions), [Hello Interview, lista por dificuldade](https://www.hellointerview.com/learn/system-design/in-a-hurry/how-to-prepare). A pesquisa completa está em `docs/design/ENTREVISTAS.md` e confirma a proposta com dois ajustes, já aplicados aqui: **F2 vira "API que aguenta picos" com o limitador dentro** (o limitador sozinho é pequeno para o canvas, e assim a missão ensina também fila, cache e a diferença entre recusar o abuso com 429 e cair) e **D1 vira "app de entregas"** (pedido com estado, dinheiro e atribuição sem duplicidade; posições continuam no centro). A ordem é linear, F1 → F2 → M1 → M2 → D1: o chat introduz conexão longa e fila, que o feed reusa. Os números de escala de cada ficha são os de ENTREVISTAS §7 e BALANCEAMENTO §8, e as medições de custo citadas nos desenhos de referência vêm de BALANCEAMENTO §8 (custos propostos, desenho dimensionado até 70 % de uso).

| # | Missão | Dif. | Conceito principal | Conceitos de apoio | Não repete |
|---|---|---|---|---|---|
| F1 | **Encurtador de links** · Atalhos do Escriba | fácil (tutorial) | cache numa carga de leitura pesada | balanceador, ID curto, banco | — |
| F2 | **API que aguenta picos** · Portão da Cidadela | fácil | descarte de carga: limitar (429) em vez de cair | contador compartilhado, fila que absorve pico, retentativa com espera, SLO | cache volta como **contador**, não como acelerador |
| M1 | **Chat em tempo real** · Correio dos Corvos | médio | conexão persistente e entrega | pub/sub entre gateways, presença, fila offline, histórico particionado | primeira vez com estado de conexão e fila |
| M2 | **Feed de publicações** · Mural do Vilarejo | médio | fan-out na escrita × na leitura | timeline em cache, ranking, conta gigante | fila volta como **multiplicador de escrita**, cache como **resultado pronto** |
| D1 | **App de entregas** · Caravanas do Reino | difícil | posição volátil + pedido consistente + atribuição sem duplicidade | índice geográfico, idempotência, fila entre serviços, Multi-AZ | junta tudo, e acrescenta consistência forte e geo |

Juntas, cobrem o que mais cai: estimativa, cache, balanceamento, limite, tempo real, fila, fan-out, particionamento, consistência, idempotência e resiliência a pico.

### 0.2 Nomes e apresentação

Cada missão tem dois nomes, com papéis diferentes. O **tipo real** diz o problema de entrevista e é o que o jogador precisa entender à primeira vista. O **nome fantasia** dá o tema do Grimório e é secundário. Os ids internos não mudam.

| # | Tipo real (PT · EN) | Nome fantasia (PT · EN) | id |
|---|---|---|---|
| F1 | **Encurtador de links** · URL shortener | Atalhos do Escriba · Scribe's Shortcuts | `url-shortener` |
| F2 | **API que aguenta picos** · Rate limiter | Portão da Cidadela · Citadel Gate | `rate-limiter` |
| M1 | **Chat em tempo real** · Chat system | Correio dos Corvos · Raven Post | `chat-system` |
| M2 | **Feed de publicações** · News feed | Mural do Vilarejo · Village Board | `news-feed` |
| D1 | **App de entregas** · Food delivery app | Caravanas do Reino · Kingdom Caravans | `delivery-app` |

Nomes aprovados pelo usuário em 2026-12-05. Os tipos EN seguem o termo que os guias de entrevista em inglês usam no título da pergunta ("Design a …"), conferido em 2026-12-05:

- URL shortener: título do cap. 8 de *System Design Interview* (Alex Xu), "Design a URL Shortener" ([sumário](https://www.slideshare.net/SyeedAbrarZaoad1/system-design-257856989)), e 1º item do [top 10 da Design Gurus](https://designgurus.substack.com/p/top-10-system-design-interview-questions).
- Rate limiter (era "Spike-proof API", que ninguém usa): cap. 4 do Alex Xu, "Design a Rate Limiter", e o curso da [Exponent](https://www.tryexponent.com/blog/rate-limiter-system-design). O tipo PT continua mais largo de propósito (§0.1); em EN fica o nome que o dev procura.
- Chat system (era "Real-time chat"): cap. 12 do Alex Xu, "Design a Chat System" ([sumário](https://www.slideshare.net/SyeedAbrarZaoad1/system-design-257856989)).
- News feed: cap. 11 do Alex Xu, "Design a News Feed System"; o "system" cai por ser rótulo curto.
- Food delivery app (era "Delivery app"): "food delivery app like Uber Eats or DoorDash" na [Exponent](https://www.tryexponent.com/courses/software-engineering/system-design-interviews/design-uber-eats) e em [techinterview.org](https://www.techinterview.org/post/3233460523/system-design-food-delivery/). Nos mockups eles moram num lugar só, o dicionário `MISSIONS` de `tools/missoes/build.py`; trocar lá e rodar o build atualiza trilha, cabeçalho do canvas e painel.

**Regra de apresentação.** Em todo lugar onde o nome fantasia aparece (trilha do Quadro, cabeçalho do canvas, painel e folha Missão, cartas e telas de seleção, resultado, landing se citar a missão), o tipo real aparece junto, **antes** do nome fantasia, em **negrito** e na cor `--g-kind`. O nome fantasia vem depois, em peso normal e cor neutra (`--g-ash` ou `--g-dust`). Onde só cabe um nome (aviso curto, "Sele … para abrir", Diagnóstico do dia, Ultimato), fica o tipo real.

- Token: **`--g-kind: #e3c27a`** (osso dourado), em `mockups/grimoire.css`. Contraste: 11,6:1 em `--g-abyss`, 11,1:1 em `--g-crypt`, 10,4:1 em `--g-stone`, 9,6:1 em `--g-stone-hi` (AA e AAA para texto de qualquer tamanho).
- Não é o roxo ametista (reservado a seleção, foco, link e XP) nem o `--g-unique` das estrelas (#c8a15a, mais escuro e apagado): o tipo lê como rótulo, não como recompensa.
- Classe nos mockups: `.mq-kind`. No client, `mission.kind` (texto PT/EN, §7) com o mesmo token.
- Leitor de tela: a ordem do DOM é a mesma da tela (tipo, depois nome), então o anúncio começa pelo problema real.

**Tom.** Leve, de reino e grimório (escriba, cidadela, corvos, vilarejo, caravanas), nada sombrio. O pedido continua falando de um problema concreto em até 280 caracteres (§2.2); a ambientação entra numa frase, o resto é o requisito.

---

## 1. O que existe hoje (levantamento)

### 1.1 Catálogo e código

- 27 missões em `libs/shared/src/problems/` (`url-shortener.ts`, `easy.ts`, `medium.ts`, `hard.ts`; cópia EN em `copy-en.ts`) mais o laboratório livre (`sandbox.ts`, `__sandbox__`). Cada `Problem` (`schema/problem.ts`) tem `company`, `title`, `difficulty`, `description`, `metrics`, `constraints`, `tags`, `suggestedRequirements`, `orderInTrack`, `estimatedMinutes`, `rubric` e, em 4 missões, `costBudget` (AD-051: `rate-limiter`, `pastebin`, `youtube`, `ticketmaster`).
- O campo `company` carrega a marca real em todas as 27, e o título de algumas também. É isso que a v2 tira.
- Cinco missões não passam hoje: a rubrica de `google-drive`, `tiktok-feed`, `zoom-conference`, `s3-storage` e `distributed-lock` exige tipos que não existem em `ComponentType` (`metadata_db`, `ml_service`, `media_server`, `signaling_server`, `turn_server`, `consensus_service`), e `evaluate-structural-rubric.ts` trata componente esperado ausente como blocker. Todas saem na v2.
- Testes que fixam o catálogo: `problems/catalog.test.ts` (`toHaveLength(27)`), `structural-depth.test.ts`, `budget-fixtures.ts`, e ~30 testes do client que usam `url-shortener`, `rate-limiter`, `chat-system` ou `news-feed` como fixture (nenhum depende de uma missão que sai, exceto `uber-ride`/`doordash-delivery` nos testes de catálogo).

### 1.2 Fluxo atual

`client/src/session/phase-machine.ts`: **briefing → requisitos → canvas → resultado**.

1. **Briefing** (`ui/briefing-panel.ts`): texto, métricas, restrições.
2. **Requisitos** (`ui/requirements-panel.ts`, AD-007): o jogador escreve ou clica sugestões.
3. **Canvas**: desenha, configura, simula (AD-040, AD-045), vê achados (`analyzeTopology`), capacidade (`findHeadroom`, AD-043), custo e teto (AD-051), Desastre e Incidente (AD-037, AD-054). No canvas v2, briefing e requisitos voltam no painel **Missão** (abas Problema · Aprender · Referência, "2 de 4 cobertos").
4. **Submeter → juízes**: rubrica estrutural determinística (AD-027), depois o juiz duplo de LLM (AD-006), que não limpa blocker estrutural; cobertura de requisitos pelo grafo (AD-036); veredito AD-016 (PASS ≥ 80 sem blocker crítico, PARTIAL ≥ 70 sem blocker).
5. **Resultado** (AD-050): selo, nota, "Próxima missão", XP.

### 1.3 Tutorial

- `client/src/guided/guided-mode.ts`: só o encurtador (AD-014). 13 passos fixos avançados por evento (`component_placed`, `edge_created`) com holofote num seletor.
- `client/src/ui/hints-panel.ts`: 3 dicas, só no encurtador, resolvidas quando um tipo aparece. As outras 26 não têm dica.

### 1.4 XP e conquistas (AD-053)

`libs/shared/src/progress`: XP base 100/200/350 × nota (PARTIAL × 0,6, FAIL 0); Speedrun +25 %/+50 %; +10 % com custo ≤ 85 % do teto; só a melhora sobre `bestXp` conta; incidente S–D + postmortem; 13 conquistas; níveis Fibonacci × 100. `totalXp` soma o `bestXp` de **todo** registro em `quests`, exista a missão ou não. `act_1..3` são calculadas na hora com `listProblems()` por dificuldade ("todas as fáceis em PASS").

### 1.5 Por que o jogador se perde

1. Nenhum objetivo mensurável no canvas: a régua é a nota depois de Submeter.
2. Os números do enunciado são de entrevista (1.000.000 RPS) e não cabem no slider (500 a 80.000).
3. "2 de 4 requisitos cobertos" diz o que falta, não o que fazer agora, e depende do texto que o próprio jogador escreveu.
4. Dica só no tutorial.
5. Nada celebra um acerto no meio do caminho.
6. 27 missões com qualidade desigual, cinco que nem passam, e a sensação de "por onde eu começo?".

---

## 2. Anatomia de uma missão v2

### 2.1 O fluxo novo

**Pedido → Estimativa → Requisitos → Desenho (com metas ao vivo) → Prova (simulação + Desastre) → Submeter → Juízes → Perguntas do entrevistador.**

| Etapa | O que o jogador faz | O que muda em relação a hoje |
|---|---|---|
| **Pedido** | lê 2–3 frases do cliente fictício e os números de entrevista | briefing mais curto; marca real sai |
| **Estimativa** (nova) | responde 3 contas de guardanapo guiadas, com campo numérico | o resultado **é** a carga da missão; ensina a passar de "usuários por dia" para RPS |
| **Requisitos** | escolhe/escreve funcionais e não funcionais | igual (AD-007, AD-036); as sugestões vêm da ficha |
| **Desenho** | desenha com a checklist de metas aberta no painel Missão | novo: meta atual, valor ao vivo, dica em 3 níveis, celebração |
| **Prova** | simula na carga da missão e liga os Desastres da ficha | metas de prova rodam sozinhas em segundo plano; o jogador vê "aguenta o pico" virar |
| **Submeter → juízes** | envia | igual; o diálogo avisa metas abertas |
| **Perguntas do entrevistador** (nova) | depois do selo, até 3 variações jogáveis ("e se 10×?") | cada pergunta muda a carga ou liga um Desastre e tem predicado próprio; valem XP uma vez |

A Estimativa pode ser pulada ("Usar os números prontos"); pular só tira a estrela de bônus ligada a ela, quando houver. Ela aceita a resposta dentro de **meia ordem de grandeza** (entre ⅓× e 3× do valor esperado) e, errando, mostra a conta passo a passo; não bloqueia o jogo.

### 2.2 Campos de cada missão

| Campo | O que é | Regra |
|---|---|---|
| **Pedido** | 2–3 frases do cliente fictício | Fala de um problema concreto. Máx. 280 caracteres. Sem "épico", sem profecia |
| **Ensina** | 1 conceito principal + até 3 de apoio | O principal não foi principal em nenhuma missão anterior |
| **Requisitos** | funcionais e não funcionais com números | Os não funcionais têm número: RPS, p99, disponibilidade, custo |
| **Estimativa** | 3 perguntas guiadas | O resultado da 1ª ou 2ª é a carga da missão |
| **Objetivo** | uma frase com números | Medido na carga da missão, com as configurações de carga do jogador descartadas (como o teto do AD-051 já faz) |
| **Metas** (4–6) | passos em ordem didática | Predicado declarativo (§9). Nunca IA |
| **Bônus** (3 estrelas) | o passo além | Mesmo tipo de predicado |
| **Dicas** | 3 níveis **por meta**, todas escritas à mão | 1 = pergunta · 2 = onde olhar · 3 = a forma, sem números nem desenho completo |
| **Referências** | desenhos ruim · ok · ótimo, com por quê | Ficam no painel depois da primeira submissão (CANVAS-V2) |
| **Armadilhas** | o que costuma derrubar em entrevista | Viram texto do Mentor quando o grafo cai nelas |
| **Desastres** | 2–3 eventos específicos da missão | Do catálogo (`failure-catalog.ts`) com nome e alvo da missão; evento novo marcado "(novo)" |
| **Perguntas do entrevistador** | 3 variações jogáveis | Cada uma tem predicado e XP |
| **Juízes** | o que a rubrica estrutural pune e o que o LLM avalia | A rubrica tem só tipos que existem |
| **Recompensa** | XP, estrelas, desbloqueio, conquista | §3 |

### 2.3 Regras das metas

- **Checadas sempre, mostradas em ordem.** Toda mudança no desenho (debounce de 250 ms) reavalia metas e objetivo. A **meta atual** é a primeira não cumprida. Cumprir fora de ordem vale.
- **Uma meta pode voltar a abrir.** Apagou o Cache, a meta desmarca em silêncio; a celebração só toca na primeira vez de cada tentativa.
- **Metas de prova** rodam o motor numa condição fixa sem o jogador mexer no slider: "no pico de 5×" roda `evaluateSimulation` com `traffic_surge` aplicado à carga da missão, em segundo plano. É puro e barato (o `findHeadroom` já faz 28 avaliações por mudança).
- **Toda meta mostra um valor ao vivo**, mesmo aberta: "App Server a 192 % no pico · precisa ficar abaixo de 100 %".
- **Só tipos e campos que existem.** Onde a ficha pede campo novo, está marcado "(campo novo)" e entra nas tasks.
- **Nenhuma meta depende do texto dos requisitos.** Os requisitos continuam no painel e no juiz (AD-036).

### 2.4 Dicas

- Três níveis por meta, abertos um de cada vez e só na meta atual. O nível 2 pode ter **Mostrar no canvas** (seleciona o nó ou abre a escola no Grimório). O nível 3 nunca mostra o desenho pronto.
- Com só 5 missões, **toda meta tem dica escrita à mão** (≈ 75 textos por idioma). Os `{campos}` entre chaves vêm do grafo do jogador na hora ("Veja a seta **Rate Limiter → App Server**").
- Dica não tira XP nem estrela. Abrir o nível 3 conta só para a conquista `unaided` (§3.4). No Speedrun as dicas ficam desligadas; as metas continuam visíveis (são placar, não ajuda).
- **Empurrão quando parado**: 90 s sem mudança no grafo, com a meta atual aberta e o painel Missão visível, o botão **Pedir dica** brilha uma vez e aparece embaixo dele, em cinza, "Travou? A primeira dica é só uma pergunta." Nunca abre a dica sozinho, não repete na mesma meta e não aparece no Speedrun nem com `prefers-reduced-motion` (aí só o texto).

### 2.5 Objetivo, vitória e o juiz

- O **objetivo** é a frase de topo do painel, com três medidores: capacidade (fator do `findHeadroom` na carga da missão), p99 e custo (contra o teto, quando houver). Mesmo caminho do AD-051 (`evaluateCostBudget` + `findHeadroom`), generalizado para missão sem teto.
- **Submeter sempre liberado.** Com metas abertas: "Faltam 2 metas: Contador compartilhado, Segure o pico. Enviar mesmo assim?".
- **Selo** (AD-067, regra única em resultado, Quadro, desbloqueio e conquistas: `isSealed` em `libs/shared/src/progress/seal.ts`) = veredito **PASS** (nota ≥ 80) **e** objetivo + todas as metas cumpridas no mesmo envio. PARTIAL nunca sela. Faltando só as metas (com PASS) ou só o PASS (com todas as metas), o resultado diz "Quase selado" e lista o que falta: pontos até 80, o PASS, o objetivo, as metas pelo nome. PASS com meta aberta é sinal de rubrica frouxa e vira ajuste.
- As metas **não substituem** a rubrica: a rubrica pune, as metas guiam. Um teste por missão garante que o desenho "ótimo" passa em todas as metas, estrelas e rubrica, que o "ok" passa nas metas e não em todas as estrelas, e que o "ruim" falha no que a ficha diz.

---

## 3. Recompensa, trilha e desbloqueios

### 3.1 XP

- **Missão** (AD-067): metade do XP do AD-053 (100 fácil · 200 médio · 350 difícil × nota, PARTIAL × 0,6) é fixa e a outra metade é proporcional ao objetivo + metas cumpridos no envio (linha `goals`). Sem nenhuma meta, metade do XP; com todas, o XP cheio. Quest sem metas (Arquivo) segue a conta antiga.
- **Estrela**: +15 % do XP base, uma vez por estrela (15 · 30 · 52), decidido; implementação na M-09. Linha `star` no `XpLine`; respeita "só a melhora conta".
- **Pergunta do entrevistador**: +10 % do XP base por pergunta, uma vez (10 · 20 · 35), decidido; implementação na M-09. Linha `followUp`.
- **Estimativa certa** sem pular: +5 XP fixos uma vez por missão, decidido; implementação na M-09. Linha `estimate`.
- Teto por missão: fácil 100 + 45 + 30 + 5 = 180; médio 200 + 90 + 60 + 5 = 355; difícil 350 + 156 + 105 + 5 = 616. As cinco somam ≈ 1.690 XP antes de conquistas.

### 3.2 Trilha

```
 F1 Encurtador de links ──► F2 API que aguenta picos ──► M1 Chat em tempo real ──► M2 Feed de publicações ──► D1 App de entregas
    Atalhos do Escriba         Portão da Cidadela           Correio dos Corvos        Mural do Vilarejo          Caravanas do Reino
   (tutorial guiado)
```

| Missão | Abre quando | Libera ao selar |
|---|---|---|
| F1 | sempre | F2 · **Diagnóstico do dia** · Desastre fora das missões (no laboratório) |
| F2 | F1 selada | M1 |
| M1 | F2 selada | M2 |
| M2 | M1 selada | D1 |
| D1 | M2 selada | conquista `act_3`; Perguntas do entrevistador "modo maratona" (as 15 em sequência) |

- Trilha linear, como ENTREVISTAS §7 recomenda: o chat introduz conexão longa e fila, e o feed reusa as duas para o fan-out. Uma trilha só também é o jeito mais simples de o jogador nunca perguntar "qual eu faço agora?".
- Missão bloqueada mostra o que falta ("Sele a **API que aguenta picos** para abrir") e o que ela ensina, nunca um cadeado mudo.
- O **Laboratório livre** (`__sandbox__`) fica sempre aberto.
- "Próxima missão" no resultado sempre aponta para uma missão aberta e não selada; depois da D1, aponta para as Perguntas do entrevistador pendentes ou para o Ultimato.

### 3.3 Ultimato e Diagnóstico do dia

- **Ultimato** é um modo de jogo aberto desde o início (AD-067, decisão do autor; antes abria com F2 selada). Landing e Quadro mostram "Missões" e "Ultimato" lado a lado, com o mesmo peso. Ao entrar numa corrida nova aparece por ~5 s um aviso que não bloqueia: é o modo mais divertido e o preferido do autor, mas quem está começando pode empacar nas primeiras rodadas, e as Missões são um bom treino (botão "Treinar nas Missões"). A maldição continua mirando só peça que existe no canvas do jogador. Os capítulos do Ultimato não dependem das missões; ele continua sem escolher missão (seed `?ultimato=`).
- **Diagnóstico do dia** abre com F1 selada e sorteia o desenho quebrado **só entre as missões que o jogador já selou**, partindo do desenho "ok" ou "ótimo" da ficha com uma falha plantada (réplica a menos, cache fora do caminho, fila sem consumidor, limite alto demais). Assim o sintoma é sempre de algo que ele já viu. Com F1 só, o diagnóstico é sempre do encurtador; quem selou as 5 pega qualquer uma. A semente diária continua a do Ultimato do dia.
- Cada ficha (§4) lista, em **Desastres**, os eventos que o Diagnóstico pode plantar naquela missão.

### 3.4 Conquistas

Continuam as 13 (nenhuma some nem é revogada). Mudanças:

- `act_1`, `act_2`, `act_3` passam a significar "selar as 2 fáceis", "as 2 médias", "a difícil" (o cálculo por `listProblems()` já faz isso sozinho com o catálogo novo).
- Novas (propostas): `constellation` (todas as estrelas de uma missão, 50 XP), `full_sky` (todas as 15 estrelas, 150 XP), `unaided` (selar as 5 sem abrir dica nível 3, 75 XP), `interviewer` (as 15 perguntas do entrevistador, 100 XP), `veteran` (ter selo em alguma missão do arquivo; só para quem jogou antes da v2, 25 XP).

---

## 4. Fichas das cinco missões

### Onde o código difere das fichas abaixo

As fichas implementadas (`libs/shared/src/missions/fichas/*.ts`) são a fonte de verdade dos predicados. Diferenças em relação ao texto abaixo, todas para a ficha ser medível no motor:

- **Valores ao vivo**: alguns textos ficaram neutros quando o predicado não tem número (ex.: F2 meta 2), e outros mostram o uso do nó em vez de RPS (ex.: F1 meta 2 "Banco a 52 % da capacidade").
- **F1**: estrela Bolsa leve = objetivo cumprido e custo ≤ $8.800; estrela do cache frio exige um Cache no canvas; o ok usa SQL em 3 partições × 3 réplicas e cumpre 1–3 e 5.
- **F2**: pico = `bot_swarm` ×4 (decisão no §F2); estrela Bolsa leve exige também segurar o pico; estrela Sem tempestade usa `instance_slow @ app_server` (com o contador falhando aberto, oscilar o Cache não derruba ninguém); o contador é a seta Rate Limiter → Cache.
- **M1**: meta 1 usa `reach(cliente ⇒ WebSocket)` (aceita LB na frente); objetivo inclui teto de custo; Sem ponto único usa réplicas de Pub/Sub e gateway (o motor não aponta SPOF nesses tipos).
- **M2**: meta 2 mede `via` só no fluxo de leitura; conta gigante com 120 milhões de mensagens (decisão no §M2); ranking fora do caminho = alimentado por fila/Worker e fora do fluxo de leitura do cliente.
- **D1**: almoço ×2 e 99,9 % (decisão no §D1); Sem ponto único no dinheiro usa réplicas de microservice/Worker e `replicationFactor ≥ 2` em todo SQL; pergunta 3 usa `instance_crash @ worker` e fila de erro.

### 4.0 Notação

| Notação | Significa |
|---|---|
| `has(T)` · `has(T, n)` | existe nó do tipo T (pelo menos n nós) |
| `edge(A→B)` | aresta direta de A para B |
| `reach(A⇒B)` | existe caminho de A até B |
| `via(A⇒B : X)` | **todo** caminho de A até B passa por X |
| `cfg(T.campo op v)` | config de algum nó T (`∀` = de todos) |
| `reps(T ≥ n)` | réplicas do nó T |
| `no(CÓDIGO @ T)` | `analyzeTopology` não aponta CÓDIGO (opcionalmente só em T) |
| `m(métrica op v)` | métrica do motor na carga da missão: `cap` (fator do `findHeadroom`), `p99`, `p99r`, `p99w`, `disp`, `custo`, `util[T]`, `drop[T]`, `lag[T]`, `err` |
| `sob(D @ alvo){…}` | o mesmo, com o Desastre D aplicado |
| `client_*`, `store_*` | `client_web`/`client_mobile`; `sql_db`/`nosql_db`/`object_storage` |

"Carga da missão" é a da Estimativa, já em escala de jogo. Todas as metas usam só tipos do Grimório atual.

---

### F1 · Encurtador de links — Atalhos do Escriba

`url-shortener` (id mantido) · fácil · **tutorial guiado** · 20 min (12 no Speedrun)

**Pedido.** "Sou o Escriba do reino. Os endereços dos pergaminhos são enormes e ninguém consegue repassá-los. Quero transformar cada um num selo curto que leve ao endereço original, e rápido, mesmo quando um link corre o reino inteiro."

**Ensina.** Cache numa carga de leitura pesada · apoio: balanceador na frente, ID curto, onde guardar o link.

**Requisitos** (sugestões do painel).
- Funcionais: criar link curto a partir de um longo · redirecionar o código para o original · (opcional) validade do link.
- Não funcionais: 100 milhões de links novos por dia · 10 leituras por escrita · redirecionamento com p99 ≤ 80 ms · disponibilidade ≥ 99,9 % · código com no máximo 7 caracteres.

**Estimativa de guardanapo.**
1. "100 milhões de links novos por dia. Quantas **escritas por segundo**?" → 100.000.000 ÷ 86.400 ≈ **1.160/s**. Dica embutida: "um dia tem uns 100 mil segundos".
2. "Cada link é lido 10 vezes mais do que é criado. Quantas **leituras por segundo**?" → **11.600/s**. **Carga da missão: ~12.800 RPS, 90 % leitura.**
3. "Em 5 anos, com ~500 bytes por link, quanto espaço?" → 100 mi × 365 × 5 ≈ 180 bilhões × 500 B ≈ **90 TB**. Comentário depois: "não cabe num banco só, e 1.160 escritas/s já encostam no limite de um primário SQL do jogo (1.200): vai precisar particionar ou usar NoSQL". E a conta extra já resolvida: 62⁷ ≈ 3,5 trilhões de códigos de 7 caracteres, bem mais que os 180 bilhões de links.

**Objetivo.** Aguentar **12.800 RPS (91 % leitura) com p99 ≤ 80 ms e disponibilidade ≥ 99,9 %**. Medido (M-08): ótimo p99 66 ms, ok 62 ms; sem teto de custo.

**Metas.**

| # | Meta | Predicado | Valor ao vivo |
|---|---|---|---|
| 1 | **Quem pede** | `has(client_*)` | "Nenhum cliente no canvas" / ✓ |
| 2 | **Onde mora o link** | `reach(client_* ⇒ app_server)` e `reach(app_server ⇒ sql_db\|nosql_db)` e `m(util[sql_db\|nosql_db] < 1)` só nas escritas | "Banco recebe 1.160 escritas/s de 1.200 possíveis" |
| 3 | **Porta de entrada** | `via(client_* ⇒ app_server : load_balancer)` e `reps(app_server ≥ 2)` | "1 réplica atrás do balanceador · precisa de 2" |
| 4 | **Lembrar o que é lido** ⚑ | `has(cache_redis)` e `no(CACHE_OFF_PATH)` e `cfg(cache_redis.hitRate ≥ 80)` | "Banco recebe 11.600 leituras/s · com cache cairia para ~2.300" |
| 5 | **Aguentar o link espalhado** | `m(cap ≥ 1)` e `m(p99 ≤ 80)` e `m(disp ≥ 99,9)` | "Aguenta 6.000 de 12.800 RPS · gargalo: App Server" |

**Dicas.**

| Meta | 1 · pergunta | 2 · onde olhar | 3 · a forma |
|---|---|---|---|
| 1 | "Quem vai clicar no link curto?" | "Escola Cliente, no topo do Grimório." | "Um Web Client no canvas é o começo de toda requisição." |
| 2 | "Depois que o servidor recebe o código, onde ele procura o endereço original? E 1.160 links novos por segundo cabem num banco só?" | "Escola Dados: algo que guarde o par código → endereço. Configurar no banco: partições." | "Ligue Cliente → App Server → um banco com mais de uma partição (ou um NoSQL)." |
| 3 | "Se o único App Server reiniciar, o que acontece com quem está clicando?" | "Escola Tráfego tem quem divida as requisições." | "Um Load Balancer na frente de duas ou mais réplicas do App Server." |
| 4 ⚑ | "De cada 100 cliques, 99 só leem. Precisa ir ao banco toda vez?" | "Escola Dados tem algo que guarda resposta recente na memória. Ele precisa ficar **no caminho** entre {App Server} e {banco}." | "Um Cache entre o App Server e o banco, com taxa de acerto alta, tira a maioria das leituras do banco." |
| 5 | "Qual peça satura primeiro quando a carga chega a 12.800?" | "A linha de status diz o gargalo: {gargalo}." | "Ou {gargalo} ganha réplicas, ou parte do tráfego deixa de chegar nele." |

**Bônus.**
- ★ **Sem ponto único** no caminho de leitura: `no(SPOF @ load_balancer, app_server, cache_redis)`.
- ★ **Bolsa leve**: objetivo cumprido e `m(custo ≤ 8800)` (medido: ótimo $8.604, ok sem cache $8.991; com os preços atuais o LB por requisição é ~77 % da conta, por isso a margem é curta).
- ★ **Aguenta o cache esfriar**: `sob(cache_stampede @ cache_redis){ m(disp ≥ 99,5) }`.

**Referências.**

| Nível | Desenho | Por quê |
|---|---|---|
| Ruim | Cliente → App Server ×1 → SQL | Aguenta 2.000 RPS de 12.800. Um servidor só é ponto único. Toda leitura vai ao banco, que já está no limite só com as escritas. |
| Ok | Cliente → LB → App Server ×10 → SQL em 3 partições com réplicas | Aguenta, mas à força: o banco serve todas as leituras e custa ~$4.000/mês (BALANCEAMENTO §8, "sem cache"). Cumpre metas 1–3 e 5, falha a 4 e a estrela de custo. |
| Ótimo | Cliente → LB → App Server ×9 → Cache (acerto 90 %) → SQL em 2 partições com réplica | ~$3.270/mês, 99,99 %, p99 ~65 ms; 9 em 10 cliques param no cache. ID gerado no App Server (base62 de um contador por faixa), sem consulta extra ao banco. Com CDN de 80 % a folga sobe de 1,6× para 2×: é a resposta para "o link viralizou", não economia. |

**Armadilhas comuns de entrevista.** Gerar o código com hash do endereço e ignorar colisão · usar um contador central no banco para cada código (vira gargalo e ponto único) · esquecer que a carga é de leitura e otimizar a escrita · responder 302 × 301 sem pensar (301 deixa o navegador guardar e você perde a contagem de cliques) · cache solto, sem estar no caminho.

**Desastres da missão.**
- **Link espalhado**: `traffic_surge` (5× na leitura).
- **O escriba esquece tudo**: `cache_stampede @ cache_redis` (o cache esfria e toda leitura vai ao banco).
- **Servidor reinicia**: `instance_crash @ app_server`.
- Diagnóstico do dia planta: cache fora do caminho · App Server com 1 réplica · acerto do cache em 20 %.

**Perguntas do entrevistador.**
1. **"E se 10×?"** — carga 128.000 RPS, avaliada em segundo plano (acima do slider). Passa com `m(cap ≥ 1)` e `m(p99 ≤ 120)`. Ensina que cache, CDN e réplicas escalam a leitura e que a escrita pede mais partições.
2. **"E se um link famoso receber metade de todo o tráfego?"** — liga `traffic_surge` só em leitura; passa com `m(util[sql_db] < 0,7)`. Ensina chave quente e por que o cache aguenta.
3. **"E se o cache cair?"** — `instance_crash @ cache_redis`; passa com `m(disp ≥ 99,5)` e `m(util[sql_db] < 1)`. Ensina que o cache acelera, mas o banco tem que sobreviver sem ele (réplica de leitura ou réplica do cache).

**Juízes.**
- Rubrica estrutural: esperados `client_web|client_mobile`, `load_balancer`, `app_server`, `cache_redis`, `sql_db|nosql_db`. Anti-padrões: cache fora do caminho (`CACHE_OFF_PATH`) é major; App Server sem réplica é minor.
- LLM: como o código é gerado e por que não colide · 301 × 302 · onde o cache entra e qual a política de expiração · o que acontece no clique de um código inexistente.

**Tutorial.** As 5 metas **são** o tutorial: substituem os 13 passos de `guided-mode.ts`. No modo guiado, a dica nível 3 da meta atual abre sozinha e o holofote aponta a runa ou a porta certa; ao cumprir, o holofote some e a próxima meta abre. A Estimativa vem com as contas preenchidas, o jogador só confirma. O painel é o mesmo das outras missões, então quem termina o tutorial já sabe ler qualquer missão.

**Recompensa.** Selo + 100 XP · estrelas 15 XP cada · libera F2 e o Diagnóstico do dia · conquista `first_seal`.

---

### F2 · API que aguenta picos — Portão da Cidadela

`rate-limiter` (id mantido) · fácil · 25 min (15 no Speedrun)

**Pedido.** "A API da Cidadela fica atrás de um portão só. Na abertura da feira a multidão quadruplica em segundos, e parte dela são robôs. Queremos o portão de pé: quem abusa recebe 'volte depois', quem usa direito nem percebe."

**Ensina.** Descarte de carga: limitar (429) em vez de cair (5xx) · apoio: contador compartilhado entre servidores, fila que absorve o pico, retentativa com espera crescente, SLO e orçamento de erro.

**Requisitos.**
- Funcionais: limitar requisições por chave de API numa janela · responder 429 com `Retry-After` acima do limite · pedidos que podem esperar (relatórios, extratos) entram numa fila em vez de serem recusados · regras por plano.
- Não funcionais: 5.000 req/s de base e picos de 4× em segundos · parte do tráfego vem de robôs · verificação do limite com p99 ≤ 10 ms · nunca contar em dobro entre servidores · disponibilidade ≥ 99,9 % **para o tráfego legítimo** (429 de excedente não conta como erro) · custo dentro do teto (AD-051, re-medido).

**Estimativa.**
1. "A base é 5.000 req/s e o pico é 4×. Quanto é o **pico**?" → **20.000/s**. **Carga da missão: 5.000 RPS de base (90 % leitura); a meta 4 testa o pico de 20.000.**
2. "Um App Server atende ~2.000/s. Quantas **réplicas** na base e no pico?" → **3 e 10**. Comentário: "ou você paga 10 réplicas o tempo todo para usar 3, ou limita o abuso e põe na fila o que pode esperar".
3. "Um contador por chave, ~50 bytes, 10 milhões de chaves. Quanta **memória**?" → **~500 MB**. Comentário: "cabe com folga num Cache só; o difícil não é memória, é todo servidor ver o mesmo número".

**Objetivo.** Na base, **5.000 RPS com p99 ≤ 100 ms**; no pico de 4×, **disponibilidade ≥ 99,9 % para o legítimo** e o App Server abaixo de 100 %; custo até **$18.500/mês** (teto soft, 1,25× o ótimo medido de $14.847; p99 do ótimo 75 ms).

Depende de duas mudanças do motor (BALANCEAMENTO §10, itens 9 e 10): **429 de excedente fica fora do SLI** (sem isso, limitar derruba a disponibilidade no motor e a missão não tem solução vencedora) e **Cache indisponível vira miss** (sem isso, pôr cache reduz a disponibilidade). A carga da missão separa tráfego legítimo (80 %) de excedente (20 %, robôs): `excessShare: 0,2`.

**Decisão (M-05): o pico das metas 4 e 5 é o `bot_swarm` ×4, não `traffic_surge` com `excessShare` calibrado.** No enxame, tudo acima da base vem de poucas chaves, e só um limite **por chave** recusa esse excedente com 429 sem tocar no legítimo (que segue fora do SLI). Com `traffic_surge` ×4 e 20 % de excedente, o legítimo também quadruplicaria e a lição viraria "compre App Server", o oposto do que a missão ensina. O pico legítimo ×4 continua existindo como o Desastre "Abertura da feira". Consequência: o limite global (`scope: global`) não passa na meta 4, e a dica nível 2 aponta o escopo do limite, não o número.

**Metas.**

| # | Meta | Predicado | Valor ao vivo |
|---|---|---|---|
| 1 | **Porta de entrada** | `edge(client_* → api_gateway)` | ✓ / "Cliente fala direto com o App Server" |
| 2 | **Contar antes de gastar** | `via(client_* ⇒ app_server : rate_limiter)` | "1 caminho pula o Rate Limiter: {seta}" |
| 3 | **Contador compartilhado** ⚑ | `edge(rate_limiter → cache_redis)` e (`reps(rate_limiter ≥ 2)` ou `reps(api_gateway ≥ 2)`) e `cfg(rate_limiter.scope = user)` | "2 limitadores, cada um contando sozinho" |
| 4 | **Segure o pico** | `sob(traffic_surge ×4){ m(util[app_server] < 1) e m(drop[rate_limiter] > 0) e m(disp ≥ 99,9) }` | "No pico: App Server a 250 % · ninguém recebe 429" |
| 5 | **O que pode esperar, espera** | `via(app_server ⇒ worker : message_queue)` para escritas e `sob(traffic_surge ×4){ m(lag[message_queue] ≤ 30 s) }` | "No pico, extratos competem com pagamentos no App Server" |
| 6 | **Dentro do teto** | `m(cap ≥ 1)` e `m(p99 ≤ 100)` e `m(custo ≤ teto)` | "$9.800 / $8.000" |

**Dicas.**

| Meta | 1 · pergunta | 2 · onde olhar | 3 · a forma |
|---|---|---|---|
| 1 | "Por onde a requisição de um mercador entra no seu sistema?" | "Escola Tráfego: quem fica na borda e confere a chave." | "Cliente → API Gateway; o resto fica atrás dele." |
| 2 | "Existe algum jeito de chegar ao App Server sem ser contado?" | "Veja a seta {seta que fura}: ela pula o Rate Limiter." | "Rate Limiter entre o Gateway e o App Server, sem ligação direta por fora." |
| 3 ⚑ | "Com dois limitadores, cada um contando sozinho, quantas requisições uma chave consegue fazer?" | "Escola Dados: algo rápido que os dois possam incrementar ao mesmo tempo. E em Configurar, o limite é por quem?" | "Todos os limitadores incrementam o mesmo contador por chave num Cache; o número é um só." |
| 4 | "No pico de 4×, quem passou do limite deveria chegar ao App Server?" | "Configurar no Rate Limiter: limite por segundo." | "O limite total tem que caber no que as réplicas do App Server atendem; o que passar vira 429 antes de chegar nelas." |
| 5 | "Um extrato pedido agora precisa ficar pronto agora?" | "Escola Mensageria + um Worker." | "Pedidos que podem esperar vão para uma fila; Workers consomem no ritmo que dá, e o pico vira atraso de segundos, não erro." |
| 6 | "O que está caro e quase parado na base?" | "O Inspetor mostra réplicas abaixo de 30 % de uso: {nós}." | "Dimensione para a base com folga; limite e fila protegem o pico, você não precisa pagar o pico inteiro." |

**Bônus.**
- ★ **Bolsa leve**: custo ≤ 85 % do teto (já dá +10 % de XP pelo AD-053).
- ★ **Contador sem ponto único**: `no(SPOF @ cache_redis)`.
- ★ **Sem tempestade**: `cfg(api_gateway.retryMax ≤ 2)` e `sob(connection_flap @ cache_redis){ m(disp ≥ 99,9) }`.

**Referências.**

| Nível | Desenho | Por quê |
|---|---|---|
| Ruim | Cliente → LB → App Server ×15 → SQL em 7 partições | Aguenta o pico pagando por ele o dia inteiro: ~$7.500/mês (BALANCEAMENTO §8, "sem limite"). Robôs são atendidos como clientes. |
| Ok | Cliente → Gateway → Rate Limiter ×2 → App Server ×4 → SQL; limitadores → Cache | Conta certo e limita o pico. Mas tudo é síncrono: no pico o extrato disputa o App Server com o pagamento, e o Cache único derruba a contagem se cair. Cumpre 1–4 e 6, falha a 5. |
| Ótimo | Cliente → Gateway ×2 → Rate Limiter ×2 (limite global ~8.000/s, por chave) → App Server ×4; limitadores → Cache com réplica; escritas adiáveis → Fila → Worker ×2 | No pico, robôs recebem 429, extratos atrasam alguns segundos e o resto passa. Uma réplica do Cache impede que uma queda abra a porteira. |

**Armadilhas.** Limite por servidor em vez de global · ler e depois escrever o contador (corrida; o certo é incremento atômico) · não dizer o que fazer quando o Cache cai (falhar aberto deixa o abuso passar, fechado derruba os honestos) · janela fixa e a rajada na virada do minuto · responder 500 em vez de 429 (o cliente tenta de novo na hora e piora) · retentativa sem espera nem limite.

**Desastres.**
- **Abertura da feira**: `traffic_surge` (×4).
- **Enxame de robôs**: `traffic_surge` concentrado em 1 % das chaves (parâmetro novo do evento): só passa quem limita por chave.
- **Cofre do contador oscila**: `connection_flap @ cache_redis`.
- Diagnóstico planta: seta que pula o limitador · limite acima da capacidade do App Server · dois Caches separados · Gateway com 5 tentativas.

**Perguntas do entrevistador.**
1. **"E se os clientes tentarem de novo na hora?"** (tempestade de retries) — liga `instance_slow @ app_server` com `api_gateway.retryMax` do jogador; passa com `m(disp ≥ 99,5)`. Ensina espera crescente com variação aleatória e limite de tentativas.
2. **"E se o Cache cair de vez?"** — `instance_crash @ cache_redis`; passa com `m(disp ≥ 99)`. Ensina falhar aberto ou fechado (o juiz LLM avalia a justificativa nas notas).
3. **"E se 10×?"** — 50.000 de base, 200.000 no pico (em segundo plano). Passa com `sob(traffic_surge ×4){ m(util[app_server] < 1) }`. Ensina que o limitador escala barato; quem custa é o que está atrás dele.

**Juízes.**
- Rubrica: esperados `api_gateway`, `rate_limiter`, `cache_redis`, `app_server`. Anti-padrões: caminho que pula o limitador (major); limitador sem contador compartilhado com 2+ réplicas (major). Teto soft do AD-051 mantido, re-medido.
- LLM: balde de fichas × janela deslizante · limite por chave × global · incremento atômico · 429 × 5xx e cabeçalhos `Retry-After` · retentativa com espera · comportamento com o Cache fora.

**Recompensa.** Selo + 100 XP · estrelas 15 XP · libera M1 e o **Ultimato** · `act_1` (com F1).

---

### M1 · Chat em tempo real — Correio dos Corvos

`chat-system` (id mantido) · médio · 35 min (20 no Speedrun)

**Pedido.** "O Correio dos Corvos quer trocar os corvos por mensagens instantâneas, como os apps de mensagem que você usa. Conversa entre duas pessoas e em grupo, aviso de 'online', e quem está desconectado recebe tudo quando voltar."

**Ensina.** Conexão persistente e entrega · apoio: roteamento entre gateways (pub/sub), presença com prazo, fila para quem está offline, histórico particionado.

**Requisitos.**
- Funcionais: mensagem 1:1 e em grupo (até 100 pessoas) · entrega para quem está offline ao reconectar · status online/visto por último · histórico da conversa.
- Não funcionais: 50 milhões de usuários por dia · entrega com p99 ≤ 200 ms para quem está online · nenhuma mensagem perdida · ordem preservada dentro da conversa.

**Estimativa.**
1. "50 milhões de usuários, 40 mensagens por dia cada. Quantas **mensagens por segundo**?" → 2 bilhões ÷ 86.400 ≈ **23.000/s**. **Carga da missão: 23.000 RPS, 50/50 (enviar e entregar).**
2. "De 10 % a 20 % estão conectados ao mesmo tempo. Quantas **conexões abertas**?" → **5 a 10 milhões**. Comentário: "aqui o gargalo é conexão, não RPS: com 100 a 500 mil conexões por gateway, são de 10 a 100 gateways só para manter as portas abertas" (depende de conexões por réplica no WebSocket, BALANCEAMENTO §10 item 13).
3. "Cada mensagem tem ~200 bytes. Quanto **histórico por dia**?" → 2 bi × 200 B ≈ **400 GB/dia**. Comentário: "em um ano, ~150 TB: precisa particionar, e por conversa, para a ordem ficar junta".

**Objetivo.** Aguentar **23.000 RPS (50/50) e 5 milhões de conexões com p99 ≤ 200 ms, nenhum nó acima de 70 % e custo até $68.500/mês** (teto soft, 1,25× o ótimo de $54.748; p99 do ótimo 76 ms). As conexões usam `concurrentUsers` e `ws.connectionsPerReplica` (padrão 100 mil; o ótimo usa 250 mil × 30 réplicas).

**Metas.**

| # | Meta | Predicado | Valor ao vivo |
|---|---|---|---|
| 1 | **Porta sempre aberta** | `edge(client_* → websocket_gateway)` e `m(util[websocket_gateway] < 1)` contando conexões | "5 mi de conexões, gateways aguentam 1 mi" |
| 2 | **Achar o destinatário** ⚑ | `reach(app_server ⇒ pub_sub)` e `reach(pub_sub ⇒ websocket_gateway)` | "Gateway A não tem como avisar o Gateway B" |
| 3 | **Quem está online** | `reach(app_server\|websocket_gateway ⇒ cache_redis)` | "Presença guardada em lugar nenhum" |
| 4 | **Quem está offline recebe depois** | `reach(app_server ⇒ message_queue)` e `edge(message_queue → worker)` e `reach(worker ⇒ notification)` | "Mensagem para offline se perde" |
| 5 | **Histórico que cresce** | `reach(app_server ⇒ nosql_db)` e `cfg(nosql_db.model = wide_column)` e `m(util[nosql_db] < 1)` | "1 partição recebe 11.500 escritas/s" |
| 6 | **Aguentar a conversa** | `m(cap ≥ 1)` e `m(p99 ≤ 200)` e `no(QUEUE_BACKLOG)` | "Aguenta 14.000 de 23.000 · gargalo: Worker" |

**Dicas.**

| Meta | 1 · pergunta | 2 · onde olhar | 3 · a forma |
|---|---|---|---|
| 1 | "Se o celular tiver que perguntar 'tem mensagem nova?' a cada segundo, quantas perguntas inúteis são?" | "Escola Tráfego tem quem mantenha uma conexão aberta com cada cliente. Veja quantas conexões cada réplica segura." | "Cliente → WebSocket Gateway, com réplicas suficientes para as conexões abertas." |
| 2 ⚑ | "Ana está ligada no gateway 1 e Bia no gateway 2. Como a mensagem de Ana chega a Bia?" | "Escola Mensageria: algo que entrega a mesma mensagem a quem estiver inscrito." | "O App Server publica num Pub/Sub por conversa; cada gateway assina as conversas de quem está ligado nele." |
| 3 | "Como o app sabe que alguém sumiu se a pessoa só fechou o celular?" | "Escola Dados: algo rápido onde cada conexão renova um registro com prazo." | "Cada gateway renova 'online' num Cache com prazo curto; quem não renova vira 'visto por último'." |
| 4 | "Se Bia está desconectada, onde a mensagem espera?" | "Escola Mensageria + um Worker que cuide de quem está fora." | "Mensagem para offline vai a uma fila; um Worker manda o aviso por push e o histórico entrega o resto quando ela volta." |
| 5 | "400 GB por dia num banco só: quanto tempo até encher?" | "Configurar no NoSQL: modelo e número de partições." | "Coluna larga, particionado pela conversa: tudo de uma conversa fica junto e em ordem." |
| 6 | "Qual peça satura primeiro com 23.000 mensagens por segundo?" | "Linha de status: {gargalo}." | "Dê fôlego a {gargalo} (réplicas ou partições), ou tire trabalho dele." |

**Bônus.**
- ★ **Sem ponto único** em gateway, pub/sub e presença: `no(SPOF @ websocket_gateway, pub_sub, cache_redis)`.
- ★ **Grupo grande**: `cfg(websocket_gateway.fanOutLimit ≥ 100)` e `m(p99 ≤ 150)` e um Pub/Sub no canvas.
- ★ **Gateway cai, ninguém perde nada**: `sob(instance_crash @ websocket_gateway){ m(disp ≥ 99,5) }`.

**Referências.**

| Nível | Desenho | Por quê |
|---|---|---|
| Ruim | Cliente → LB → App Server → SQL; o cliente pergunta a cada segundo | Cada usuário online gera uma requisição por segundo mesmo sem mensagem: milhões de perguntas inúteis. O SQL recebe 11.500 escritas/s de 1.200. A mensagem espera a próxima pergunta. |
| Ok | Cliente → WebSocket → App Server → NoSQL; presença no banco; offline: Fila → Worker → Notificação | Entrega em tempo real **se** os dois estiverem no mesmo gateway; sem pub/sub, o gateway 1 não acha quem está no 2. Presença no banco custa ~$30.200/mês (BALANCEAMENTO §8, "sem cache de presença"). Cumpre 1, 4, 5, 6; falha 2 e 3. |
| Ótimo | Cliente → LB → WebSocket (réplicas pelas conexões) → App Server → Pub/Sub → gateways; presença no Cache com prazo; histórico em NoSQL de coluna larga por conversa; offline: Fila → Workers → Notificação | ~$23.700/mês; a mensagem acha o destinatário em qualquer gateway, presença expira sozinha. O próximo gargalo é o Worker de offline (BALANCEAMENTO mediu 42 réplicas): bom gancho para a pergunta 1. |

**Armadilhas.** Perguntar de tempos em tempos (polling) em vez de conexão aberta · esquecer que os usuários estão em gateways diferentes · guardar presença no banco principal (milhões de escritas inúteis) · prometer "exatamente uma vez" sem dizer como (o certo é pelo menos uma vez + ID da mensagem para descartar repetida) · ordem global em vez de ordem por conversa · grupo grande enviado como N mensagens 1:1 sem limite.

**Desastres.**
- **Gateway cai**: `instance_crash @ websocket_gateway` (todos os clientes dele reconectam ao mesmo tempo).
- **Rede oscila**: `connection_flap @ websocket_gateway`.
- **Festival na praça** (pico de grupo): `traffic_surge` (5×).
- Diagnóstico planta: sem pub/sub · presença no SQL · NoSQL com 1 partição · fila sem consumidor.

**Perguntas do entrevistador.**
1. **"E se um gateway cair e 1 milhão de pessoas reconectar ao mesmo tempo?"** (tempestade de reconexões) — `instance_crash @ websocket_gateway` seguido de `traffic_surge` só em conexões; passa com `m(disp ≥ 99,5)`. Ensina reconexão com espera aleatória e folga de gateways.
2. **"E se um grupo tiver 5.000 pessoas?"** — liga `traffic_surge` ×2 (o motor não tem surto só no pub/sub); passa com `m(lag[pub_sub] ≤ 5 s)`. Ensina que grupo grande é fan-out e prepara a M2.
3. **"E se a pessoa usar celular e computador ao mesmo tempo?"** — exige que o registro de presença seja por aparelho e o histórico seja a fonte de verdade: `reach(websocket_gateway ⇒ nosql_db)` para sincronizar. O juiz LLM avalia como o "lido" é sincronizado.

**Juízes.**
- Rubrica: esperados `websocket_gateway`, `app_server`, `pub_sub|message_queue|kafka`, `nosql_db`, `cache_redis`. Anti-padrões: cliente sem conexão persistente (major); presença em `sql_db` (minor); histórico em banco sem partição (major).
- LLM: como a mensagem acha o gateway do destinatário · garantia de entrega e descarte de repetida · ordem por conversa · presença com prazo · o que acontece quando um gateway cai.

**Recompensa.** Selo + 200 XP · estrelas 30 XP · libera M2.

---

### M2 · Feed de publicações — Mural do Vilarejo

`news-feed` (id mantido) · médio · 35 min (20 no Speedrun)

**Pedido.** "O Mural do Vilarejo é onde todo mundo posta e acompanha quem segue. Ao abrir, cada pessoa quer ver as publicações mais interessantes de quem ela segue, na hora. O problema: o Bardo Real tem 10 milhões de seguidores."

**Ensina.** Fan-out na escrita × na leitura (e o híbrido) · apoio: timeline pronta em cache, ranking fora do caminho, conta gigante.

**Requisitos.**
- Funcionais: publicar texto (e imagem) · ver a timeline com as publicações de quem segue · ordem por relevância, com as recentes primeiro · seguir e deixar de seguir.
- Não funcionais: ~300 mil leituras de timeline por segundo contra ~6 mil publicações por segundo · abrir a timeline com p99 ≤ 150 ms · uma publicação aparece para os seguidores em até 5 s · contas com milhões de seguidores não podem travar o sistema.

**Estimativa.**
1. "São ~300 mil leituras de timeline por segundo e ~6 mil publicações por segundo. Qual a **proporção**?" → **50:1**. Comentário: "montar a timeline na hora de ler (pull) multiplica o custo da leitura, que é a operação mais comum".
2. "Cada pessoa tem, em média, 100 seguidores. Se cada publicação for copiada para a timeline de cada seguidor (push), quantas **escritas de timeline por segundo**?" → 6.000 × 100 = **600.000/s**. Comentário: "a escrita parecia pequena; o fan-out multiplica por 100".
3. "O Bardo tem 10 milhões de seguidores. Quantas escritas gera **uma** publicação dele?" → **10 milhões**. É o gancho da meta 4.

**Carga da missão**: a escala do enunciado, **306.000 RPS** (detalhe no bloco abaixo). A versão anterior rodava a 1/10 (30.000 leituras/s + 600 publicações/s, fan-out de 100×) porque 300 mil passava do slider; ficou superada com o controle log aprovado. As proporções, que são o que a missão ensina, são as mesmas.

> **Aprovado pelo usuário em 2026-12-05: M2 na escala real.** O controle de tráfego do HUD vira logarítmico até **1.000.000 RPS** (marcas 1k · 10k · 100k · 1M; o campo numérico continua aceitando o valor exato, `CANVAS-V2.md` §HUD). Com isso a M2 roda no número do enunciado em vez de 1/10:
> - Carga: **306.000 RPS** (300.000 leituras de timeline + 6.000 publicações/s), fan-out 100× = **600.000 escritas de timeline/s** na aresta Fila → Worker.
> - Objetivo: p99 de leitura ≤ 150 ms e fila escoando em 5 s continuam; o teto de custo sai de $9.000 e passa a ser medido na escala cheia (BALANCEAMENTO §8 mediu o push com cache e Kafka em ~$71 mil/mês; com os preços atuais o ótimo mediu **$205.780** e o teto ficou em **$257.000**, M-08). A estrela "Híbrido" pede a meta 4 com custo ≤ 83 % do teto ($213.310).
> - `celebrity_post` usa a amplificação real (10.000.000×), sem a versão de jogo de 1.000.000×.
> - A pergunta do entrevistador 1 ("E se for a escala cheia?") perde o sentido; vira **"E se 10×?"** a 3.060.000 RPS em segundo plano (acima do slider, como a F1 já faz).
> - O jogador vê no HUD o mesmo número que leu no pedido e fez na Estimativa, que é o motivo da mudança.
>
> **O motor aguenta?** Verificado em `libs/shared/src/simulation` em 2026-12-05: a simulação é **analítica**. `propagate` (`traffic-flow.ts`) faz uma passada em ordem topológica, O(nós + arestas); a latência é uma distribuição de no máximo 48 faixas (`latency-distribution.ts`); a fila é a fórmula fechada de M/M/c (`queueing.ts`). Nada itera por requisição, então o custo de avaliar **não cresce com o RPS**. `findHeadroom` cresce ×4 a partir de 1 e depois faz 28 bissecções: ~10 avaliações de crescimento a 1M contra ~9 a 80 mil, diferença desprezível. O que precisa mudar ou ser checado com RPS alto:
> 1. `TRAFFIC_TIER_RPS` (`component-profiles.ts`, máximo 80.000) e o slider de 5 posições de `client/src/ui/sim-controls.ts`: é o próprio controle que a mudança troca; `trafficTierForRps` passa a ser só legado de grafos antigos.
> 2. `CEILING_RPS = 5_000_000` em `headroom.ts`: com 1M no HUD, "sobra N×" para em 5× e o pico de 5× fica no limite. Subir para 20.000.000 (o custo é 1 avaliação a mais).
> 3. `formatRps` (`sim-controls.ts`) e `formatEdgeRps` (`svg-edges.ts`) não têm "M": 1.000.000 vira "1000k RPS" e 6.000.000 na aresta vira "6000k/s". Precisa de "1M RPS" / "6M/s" (e "1 mi" em PT).
> 4. `normalizeSimulation` corta `rps`, `readRps` e `writeRps` em 10.000.000: cabe 1M e o pico de 5× (5M); a pergunta "E se 10×?" da M2 (3,06M) também cabe.
> 5. Réplicas por nó vão até 10.000 (`normalize-graph.ts`). Worker a 400/s por réplica precisa de ~2.150 réplicas para 600 mil/s a 70 % (cabe), e a pergunta 10× (6 milhões/s) só fecha com `concurrency` alta (até 8×, 3.200/s por réplica, ~1.900 réplicas). Vale um número de réplicas legível no Inspetor ("×2.150").
> 6. `rate_limiter.limitPerSec` e `fanOutLimit` são cortados em 1.000.000: com o HUD em 1M, um limite global acima disso não é configurável. Não afeta a F2 (5.000 de base), só o laboratório livre.
> 7. Custos ficam na casa de dezenas de milhares por mês. `formatUsd` (`judge/evaluate-cost-budget.ts`) escreve o número inteiro ("$89.000 / $71.400" na bolsa do teto): cabe, mas a bolsa e o medidor de Custo do painel ficam mais largos; abreviar ("$71 mil") só se a revisão visual pedir.
> 8. `landing/stage-graph.ts` tem `STAGE_MAX_RPS = 80_000`: é só a cena da landing, não precisa acompanhar.

**Objetivo.** Aguentar **306.000 RPS com p99 de leitura ≤ 150 ms, fila de fan-out escoando em até 5 s (com a conta gigante) e custo ≤ $257.000/mês** (medido: ótimo $205.780, p99 de leitura 50 ms; pull $377.533, 1,8× mais caro com os preços atuais).

**Decisão (M-05): a conta gigante é medida pelo requisito de 5 s.** O motor espalha `celebrity_post` numa janela de 60 s; 10 milhões em 60 s são só 167 mil escritas/s, que cabem na folga de Workers dimensionados a 70 % e deixariam a meta 4 sem efeito. A ficha usa 120 milhões de mensagens (10 milhões entregues em 5 s = 2 milhões/s) e assim só o híbrido, ou Workers para 2,6 milhões/s, cumpre a meta.

Para o fan-out existir no motor, a carga da missão leva um **fator de amplificação** na aresta Fila → Worker (campo novo: `workload.fanOut`, também usado pela D1; é o "rótulo de fluxo por aresta" de BALANCEAMENTO §10 item 12).

**Metas.**

| # | Meta | Predicado | Valor ao vivo |
|---|---|---|---|
| 1 | **Guardar o que foi postado** | `reach(app_server ⇒ nosql_db\|sql_db)` | "Publicação não é guardada em lugar nenhum" |
| 2 | **Timeline pronta** | `has(cache_redis)` no caminho de leitura (`via(client_* ⇒ nosql_db\|sql_db : cache_redis)` para leitura) e `cfg(cache_redis.hitRate ≥ 85)` | "Abrir a timeline faz 100 consultas ao banco" |
| 3 | **Espalhar sem travar quem posta** ⚑ | `via(app_server ⇒ worker : message_queue\|kafka)` e `edge(worker → cache_redis)` | "Quem posta espera 100 escritas antes de ver 'publicado'" |
| 4 | **A conta gigante** | `sob(celebrity_post){ m(lag[message_queue\|kafka] ≤ 5 s) }` (Desastre novo, abaixo) | "Publicação do Bardo: fila com 6 min de atraso" |
| 5 | **Aguentar o vilarejo** | `m(cap ≥ 1)` e `m(p99r ≤ 150)` e `no(QUEUE_BACKLOG)` e `m(custo ≤ 9000)` | "Workers a 140 % · fila crescendo" |

A meta 4 é cumprida de dois jeitos que o motor reconhece: (a) mais Workers e partições até a fila escoar em 5 s (caro), ou (b) o **híbrido**: um caminho de leitura direto `reach(app_server ⇒ nosql_db)` marcado "contas gigantes" (aresta com rótulo `celebrity`, campo novo de intenção na aresta) que tira essas contas do fan-out. O caminho (b) custa menos e dá a estrela 2.

**Dicas.**

| Meta | 1 · pergunta | 2 · onde olhar | 3 · a forma |
|---|---|---|---|
| 1 | "Quando alguém publica, onde aquilo fica guardado de vez?" | "Escola Dados: um banco que aguente muita escrita pequena." | "App Server → um banco para as publicações." |
| 2 | "Montar a timeline juntando 100 pessoas na hora de abrir: quantas consultas são?" | "Escola Dados: algo que guarde a timeline de cada pessoa já pronta." | "Uma lista de IDs por pessoa num Cache; abrir a timeline lê uma lista só." |
| 3 ⚑ | "Quando alguém publica, quem precisa saber? Isso tem que acontecer antes de responder 'publicado'?" | "Escola Mensageria + um Worker: trabalho de fundo." | "Publicar grava e põe na fila; Workers copiam o ID para a timeline de cada seguidor no Cache." |
| 4 | "Copiar uma publicação para 10 milhões de timelines é sempre a melhor ideia?" | "Ligue **Publicação de conta gigante** no Desastre e veja a fila." | "Contas gigantes ficam fora do fan-out: suas publicações são buscadas na hora de ler e misturadas à timeline pronta." |
| 5 | "O que cresce mais rápido quando o vilarejo inteiro posta: leitura ou escrita?" | "Métricas: atraso da fila e uso dos Workers." | "Workers e partições para o fan-out normal; o híbrido para os gigantes; cache para a leitura." |

**Bônus.**
- ★ **Leitura de raio**: `m(p99r ≤ 80)` e `cfg(cache_redis.hitRate ≥ 95)`.
- ★ **Híbrido**: meta 4 cumprida e `m(custo ≤ 213310)` (83 % do teto), que só o caminho (b) alcança.
- ★ **Ranking fora do caminho**: `has(microservice)` alimentado por fila ou Worker, sem estar em `via(client_* ⇒ cache_redis)` (o ranking calcula antes; quem lê só lê).

**Referências.**

| Nível | Desenho | Por quê |
|---|---|---|
| Ruim | Cliente → LB → App Server → NoSQL; timeline montada com uma consulta por pessoa seguida (pull) | Cada leitura vira 100 consultas. Para aguentar, BALANCEAMENTO mediu 219 App Servers e 45 partições de NoSQL (~$258 mil/mês na escala cheia). Publicação rápida, leitura caríssima. |
| Ok | Cliente → LB → App Server → Cache de timeline (95 %) → NoSQL; publicar → Kafka → Workers → Cache (push) | 3,6× mais barato e p99 ~61 ms. Mas a conta gigante entope a fila: 10 milhões de escritas atrasam todo mundo minutos. Cumpre 1, 2, 3; falha 4. |
| Ótimo | O "ok" + Kafka particionado + Workers dimensionados para a média + caminho de leitura para contas gigantes + serviço de ranking que reordena a lista pronta | Escrita barata para quase todos, leitura direta para poucos; a fila escoa em segundos; ranking não pesa na leitura. |

**Armadilhas.** Escolher só fan-out na escrita ou só na leitura sem citar a conta gigante · guardar a publicação inteira em cada timeline (guarde o ID) · ranking calculado na hora de abrir · esquecer de tirar da timeline quando alguém deixa de seguir · paginação por número de página (use cursor).

**Desastres.**
- **Publicação de conta gigante** (novo, `celebrity_post`): uma escrita com amplificação 10.000.000× (escala real, com o controle log aprovado) na aresta de fan-out, por 60 s simulados. Implementação: variação de `traffic_surge` só na aresta Fila → Worker.
- **Cache de timeline esfria**: `cache_stampede @ cache_redis`.
- **Noite de festa**: `traffic_surge` (5×).
- Diagnóstico planta: fan-out síncrono no App Server · cache fora do caminho de leitura · Worker único.

**Perguntas do entrevistador.**
1. **"E se for a escala cheia?"** — 306.000 RPS em segundo plano (10× a carga da missão). Passa com `m(cap ≥ 1)` e `no(QUEUE_BACKLOG)`. Ensina que o fan-out cresce junto com a leitura e que o custo do push se paga.
2. **"E se metade das publicações tiver imagem?"** — exige `reach(app_server ⇒ object_storage)` e `via(client_* ⇒ object_storage : cdn)`. Ensina mídia fora do banco, servida pela borda.
3. **"E se a timeline tiver que ser em ordem de relevância, não de tempo?"** — exige o serviço de ranking alimentado fora do caminho (estrela 3 vira obrigatória). Ensina pré-calcular.

**Juízes.**
- Rubrica: esperados `app_server`, `cache_redis`, `nosql_db|sql_db`, `message_queue|kafka`, `worker`. Anti-padrões: fan-out síncrono (App Server escrevendo direto em N timelines sem fila: major); cache fora do caminho de leitura (major).
- LLM: escrita × leitura × híbrido e onde fica o corte · o que a timeline guarda (IDs) · ranking · paginação por cursor · deixar de seguir.

**Recompensa.** Selo + 200 XP · estrelas 30 XP · libera D1 · `act_2` (com M1).

---

### D1 · App de entregas — Caravanas do Reino

`delivery-app` (id novo) · difícil · 50 min (30 no Speedrun)

**Pedido.** "As Caravanas do Reino entregam comida e encomendas pela capital. O cliente faz o pedido, a cozinha aceita, a caravana livre mais próxima é chamada, todo mundo acompanha no mapa e o pagamento fecha no fim. Na hora do almoço tudo acontece junto. Ninguém pode pagar duas vezes, e um pedido não pode ir para duas caravanas."

**Ensina.** Posição em alta frequência fora do banco relacional + pedido com consistência forte + atribuição sem duplicidade · apoio: índice geográfico em memória, idempotência, fila entre serviços, Multi-AZ.

**Requisitos.**
- Funcionais: caravaneiro envia posição a cada 4 s · cliente vê caravanas e o pedido no mapa · pedido passa por estados (feito, aceito pela cozinha, caravana chamada, a caminho, entregue, cancelado) · atribuir a caravana livre mais próxima · cobrar no fim.
- Não funcionais: 100 mil caravaneiros online no pico · ~300 pedidos por segundo no almoço · achar caravana com p99 ≤ 300 ms · um pedido nunca vai para duas caravanas · cobrança exatamente uma vez · disponibilidade ≥ 99,9 % no caminho do pedido.

**Estimativa.**
1. "100 mil caravaneiros mandam a posição a cada 4 segundos. Quantas **posições por segundo**?" → **25.000/s**.
2. "Um primário SQL do jogo aguenta ~1.200 escritas/s. Quantos primários para as posições?" → **~20** (o motor pede 25 partições). Comentário: "contra um Cache só. A posição de 4 s atrás já não vale nada: não precisa de banco relacional".
3. "300 pedidos por segundo, cada um com ~6 mudanças de estado. Quantos **eventos de pedido por segundo**?" → **~1.800/s**. Comentário: "pouco perto das posições, mas cada um mexe com dinheiro e não pode errar". **Carga da missão: ~28.000 RPS (25.000 posições + 3.000 leituras de mapa e pedidos), dois fluxos com regras diferentes.**

**Objetivo.** Aguentar **28.000 RPS com p99 ≤ 300 ms, disponibilidade ≥ 99,9 % no almoço de sexta (2×) com filas escoando em até 10 s**; custo ≤ **$29.000/mês** (teto soft, 1,25× o ótimo de $23.049; p99 do ótimo 84 ms).

**Decisão (M-05): o almoço da meta 6 é `traffic_surge` ×2.** A carga da missão já é o almoço (~300 pedidos/s); o ×2 é o almoço de sexta, o pico de 2–3× sobre a média de BALANCEAMENTO §8. Os 99,95 % do rascunho viraram 99,9 %: o motor limita a disponibilidade de um nó de réplica única a 99,9 %, e o objetivo mede o sistema inteiro, não só o pedido. Os dois fluxos são `workload.flows` (posição 25/28, só escrita, entra pelo WebSocket; pedido 3/28, 40 % leitura, entra por Gateway/LB/App Server).

Depende de **fluxo nomeado por aresta** (BALANCEAMENTO §10 item 12: posição × pedido) e **conexões por réplica no WebSocket** (item 13).

**Metas.**

| # | Meta | Predicado | Valor ao vivo |
|---|---|---|---|
| 1 | **Posição ao vivo** | `edge(client_* → websocket_gateway)` e `reach(websocket_gateway ⇒ cache_redis)` no fluxo `posição` e `não reach(websocket_gateway ⇒ sql_db)` no fluxo `posição` | "25.000 posições/s indo ao SQL (capacidade 1.200)" |
| 2 | **Achar por perto** ⚑ | `reach(app_server\|microservice ⇒ cache_redis)` com `cfg(cache_redis.geoIndex = true)` (campo novo) | "Busca por proximidade varre as 100 mil caravanas" |
| 3 | **Um pedido, uma caravana** | `reach(app_server ⇒ microservice)` (atribuição) e `reach(microservice ⇒ sql_db)` com `cfg(sql_db.consistency = strong)` | "Atribuição grava em lugar eventual: duas caravanas no mesmo pedido" |
| 4 | **Estados do pedido em eventos** | `reach(microservice\|app_server ⇒ kafka\|message_queue)` e `edge(kafka\|message_queue → worker)` e `reach(worker ⇒ notification)` | "Mudanças de estado só no banco: cozinha e cliente não são avisados" |
| 5 | **Cobrar uma vez só** | um `sql_db` de pagamentos distinto do de pedidos (`distinct(sql_db ≥ 2)`) e `reach(worker ⇒ sql_db)` e `cfg(worker.dlq = true)` | "Pagamento sem fila de erro: cobrança falhada some" |
| 6 | **Hora do almoço** | `sob(traffic_surge){ m(disp ≥ 99,9) e m(lag[kafka\|message_queue] ≤ 10 s) }` e `m(cap ≥ 1)` | "No almoço: WebSocket a 230 %" |

**Dicas.**

| Meta | 1 · pergunta | 2 · onde olhar | 3 · a forma |
|---|---|---|---|
| 1 | "Uma posição de 4 segundos atrás ainda vale alguma coisa? Precisa durar para sempre?" | "O SQL está recebendo todas as posições: veja o uso dele." | "Posições chegam por conexão aberta e vão para um Cache, que guarda só a última de cada caravana." |
| 2 ⚑ | "Para achar as caravanas a 2 km, precisa medir a distância até todas as 100 mil?" | "Configurar no Cache: índice geográfico." | "Divida o mapa em células (geohash ou hexágonos); busque só nas células vizinhas e meça a distância desse punhado." |
| 3 | "Dois pedidos saem ao mesmo tempo e a mesma caravana é a mais próxima dos dois. Quem fica com ela?" | "Um serviço só para a atribuição, e no banco dele, Configurar: consistência." | "A atribuição reserva a caravana numa transação forte; o segundo pedido recebe a próxima caravana livre." |
| 4 | "'Aceito', 'a caminho', 'entregue': quem precisa saber de cada um?" | "Escola Mensageria: cada mudança vira um evento." | "Quem muda o estado publica o evento; cozinha, notificação, mapa e pagamento consomem do mesmo fluxo." |
| 5 | "A rede caiu depois de cobrar e antes de responder. O app tenta de novo. Quantas vezes o cliente paga?" | "Worker de pagamento: fila de erro. E um livro de pagamentos só dele." | "Cada cobrança leva o ID do pedido; o Worker confere no livro antes de cobrar, e o que falhar vai para a fila de erro em vez de sumir." |
| 6 | "No almoço, o que cresce: posições, pedidos ou os dois?" | "Ligue Pico de tráfego no Desastre e veja quem fica vermelho." | "Réplicas onde a posição entra (gateway, cache) e fila na frente do que é lento; o pagamento não precisa ser instantâneo, só certo." |

**Bônus.**
- ★ **Sem ponto único** no caminho do dinheiro: `no(SPOF @ microservice, sql_db, worker)` e `no(SINGLE_PRIMARY)` no livro de pagamentos.
- ★ **Uma zona cai**: `sob(az_failure){ m(disp ≥ 99,9) }` (Multi-AZ).
- ★ **Gateway na borda sem tempestade**: `edge(client_* → api_gateway)` para pedidos e pagamento, com `cfg(api_gateway.retryMax ≤ 2)`.

**Referências.**

| Nível | Desenho | Por quê |
|---|---|---|
| Ruim | Cliente → LB → App Server → SQL (posições, pedidos e pagamentos no mesmo banco) | 25.000 escritas/s pedem 25 partições de SQL: ~$14.000/mês (BALANCEAMENTO §8, "posição no SQL"). Busca por proximidade varre a tabela. Pagamento disputa o banco com a posição. |
| Ok | Cliente → WebSocket → Cache (posições) ; Cliente → LB → App Server → SQL forte (pedidos e pagamento juntos) ; App → Fila → Worker | Posição resolvida. Mas busca sem índice geográfico, atribuição e pagamento no mesmo banco, sem fila de erro. Cumpre 1, 4, 6; falha 2, 3 e 5. |
| Ótimo | Cliente → WebSocket → Kafka → Workers → Cache geo (réplica) ; Cliente → Gateway → App Server → Atribuição (microservice ×2) → SQL forte com réplica em outra zona ; transições → Kafka → Workers (cozinha, notificação, mapa, pagamento) ; pagamento → SQL próprio com réplica, Worker com fila de erro e ID do pedido | ~$8.800/mês, p99 ~45 ms. Cada dado no lugar que combina com ele: posição volátil em memória, pedido em transação forte, dinheiro num livro separado e idempotente. Pico absorvido pela fila. |

**Armadilhas.** Guardar posição no banco relacional · buscar proximidade com `distância(...) < 2 km` na tabela inteira · atribuição sem trava (duas caravanas no mesmo pedido) · cobrar direto na chamada do app, sem ID e sem fila de erro · um banco só para tudo · esquecer o cancelamento e o que acontece se o caravaneiro some no meio da entrega.

**Desastres.**
- **Hora do almoço**: `traffic_surge` (×4).
- **Zona fora do ar**: `az_failure`.
- **Failover do primário no pico**: escritas fora por 10–40 s (maldição revista em BALANCEAMENTO §10 item 11; aqui como evento de missão).
- Diagnóstico planta: posições no SQL · atribuição em banco eventual · pagamento sem fila de erro · gateway com tentativas altas.

**Perguntas do entrevistador.**
1. **"E se a zona do banco de pedidos cair no almoço?"** — `az_failure` + `traffic_surge`; passa com `m(disp ≥ 99,9)` e `reps(sql_db ≥ 2)` em zonas distintas. Ensina Multi-AZ e failover.
2. **"E se o caravaneiro sumir no meio da entrega?"** — exige um Worker que vigie o prazo do estado "a caminho": `has(worker, 2)` lendo o fluxo de pedidos. Ensina prazo por estado e reatribuição.
3. **"E se o pagamento externo ficar fora por 10 minutos?"** — `instance_crash @ worker` de pagamento por 10 min simulados; passa sem pedido perdido depois da volta (`m(err) = 0` no fluxo `pedido`). Ensina fila + retentativa + idempotência.

**Juízes.**
- Rubrica: esperados `websocket_gateway`, `cache_redis`, `app_server`, `microservice`, `sql_db` (2), `kafka|message_queue`, `worker`. Anti-padrões: posições em `sql_db` (blocker); pagamento sem fila de erro (major); atribuição em banco eventual (major).
- LLM: índice geográfico e tamanho da célula · como a atribuição evita duplicidade · idempotência do pagamento · estados, cancelamento e prazo por estado · Multi-AZ.

**Recompensa.** Selo + 350 XP · estrelas 52 XP · `act_3` · libera o modo maratona das Perguntas do entrevistador.

---


## 5. Painel Missão

O painel Missão do canvas v2 (`CANVAS-V2.md`, trilho esquerdo) ganha a aba **Metas** na frente: **Metas · Problema · Aprender**. "Referência" sai das abas e vira um bloco no fim de Metas (bloqueado até a primeira submissão), para a aba Metas ser a única que o jogador precisa ler durante o desenho.

### 5.1 Aba Metas, de cima para baixo

0. **Identidade**: o tipo real em negrito na cor `--g-kind` e o nome fantasia ao lado, em cinza ("**API que aguenta picos** · Portão da Cidadela"), regra de §0.2. A mesma linha abre a folha Missão no mobile.
1. **Objetivo** em uma frase e três medidores pequenos (Capacidade · p99 · Custo), cada um com o valor ao vivo e a meta: "4.160 / 2.000 RPS". Medidor cumprido fica com o traço verde; nunca roxo (roxo é só seleção/foco/link/XP).
2. **Progresso**: "3 de 5 metas" + estrelas ganhas (☆☆★).
3. **Checklist**:
   - Meta cumprida: check verde, título riscado não (só cinza mais claro), uma linha "como ficou" ("Cache no caminho, acerto de 90 %").
   - **Meta atual**: cartão aberto, borda à esquerda na cor de aviso, título, "como saber" em uma frase, o **valor ao vivo** em mono, botão **Pedir dica (1 de 3)** e, quando cabe, **Mostrar no canvas**.
   - Metas seguintes: só o título, em cinza, com o número. Clicar abre um resumo, mas a seta de "atual" não muda.
4. **Bônus**: as 3 estrelas com o título e o estado.
5. **Arquitetura de referência**: bloqueada até a primeira submissão.

### 5.2 Celebração de meta

- O check entra com um traço que se desenha em 300 ms, o cartão da meta atual fecha e o da próxima abre (200 ms, `ease-out`). Um aviso curto no topo do palco por 2,5 s: "Meta cumprida · Lembrar o que é lido" com o número da próxima. Som curto e baixo (o mesmo do selo, uma oitava acima), desligável nas configurações.
- Objetivo cumprido (todas as metas + medidores): o aviso vira "Pronto para Submeter" e o botão Submeter ganha brilho uma vez.
- Com `prefers-reduced-motion`: sem traço animado nem deslize; troca direta e o aviso fica 4 s.
- Leitor de tela: `aria-live="polite"` anuncia "Meta 4 de 5 cumprida: Lembrar o que é lido. Próxima: Aguentar o link espalhado."

### 5.3 Dica sutil quando parado

Descrita em §2.4. Visual: o botão Pedir dica ganha uma borda clara que pulsa uma vez (800 ms) e a frase cinza aparece embaixo. Some na próxima mudança do grafo.

### 5.4 Fora do painel

- **Inspetor sem nada selecionado** mostra a meta atual em uma linha ("Próximo passo: Lembrar o que é lido") com "Abrir a missão".
- **Linha de status do HUD** acrescenta a meta de prova quando ela é a atual: "No pico de 5×: App Server a 250 % (precisa < 100 %)".
- **Mobile**: a aba **Missão** da barra de baixo ganha um contador "3/5". A folha Missão abre na aba Metas, com o mesmo cartão de meta atual; a celebração aparece como faixa acima da barra de abas.

---

## 6. Quais missões saem e como migrar sem perder nada

### 6.1 O que fica, o que sai

| Fica (v2) | id | Antes |
|---|---|---|
| F1 Encurtador de links · Atalhos do Escriba | `url-shortener` | mesmo id, nova ficha |
| F2 API que aguenta picos · Portão da Cidadela | `rate-limiter` | mesmo id, nova ficha, teto re-medido |
| M1 Chat em tempo real · Correio dos Corvos | `chat-system` | mesmo id, nova ficha |
| M2 Feed de publicações · Mural do Vilarejo | `news-feed` | mesmo id, nova ficha |
| D1 App de entregas · Caravanas do Reino | `delivery-app` | **novo**; herda o tema de `doordash-delivery` (e a parte geo de `uber-ride`) |

Saem para o **Arquivo** as outras 23: `pastebin`, `unique-id-gen`, `distributed-cache`, `notification-system`, `key-value-store`, `search-autocomplete`, `instagram`, `google-drive`, `yelp-nearby`, `hotel-booking`, `youtube`, `uber-ride`, `tiktok-feed`, `netflix-streaming`, `ticketmaster`, `google-maps`, `google-docs`, `stripe-payments`, `zoom-conference`, `doordash-delivery`, `distributed-kafka`, `s3-storage`, `distributed-lock`.

Vários conceitos delas sobrevivem dentro das cinco ou em outro modo (tabela "o que fica de fora" de ENTREVISTAS §7): Pastebin e o ID único na F1, notificação e fila na M1 e na D1, CDN e mídia na pergunta 2 da M2, ingressos e pagamentos como aprofundamento da D1 e maldições do Ultimato, cache distribuído e chave quente como maldições e Diagnóstico do dia, autocompletar e sincronização de arquivos como Diagnóstico do dia, streaming de vídeo como possível 6ª missão.

### 6.2 Regras de migração

1. **Nenhum registro some.** `ProgressState.quests` guarda os registros das 23 do Arquivo como estão. `totalXp` já soma todo registro, exista a missão ou não: **o XP total de ninguém cai**.
2. **Conquistas nunca são revogadas.** `act_1..3` passam a ser calculadas com o catálogo de 5. Quem já tinha continua tendo; quem não tinha pode ganhar mais fácil (2 fáceis em vez de 7).
3. **Ids mantidos**: F1, F2, M1, M2 continuam com o mesmo registro. O selo antigo vale como selo; as estrelas e as perguntas do entrevistador começam vazias (são novas). Regra "só a melhora conta" do AD-053 impede ganhar duas vezes o XP base.
4. **D1 é nova**: quem tinha PASS em `uber-ride` **ou** `doordash-delivery` recebe a D1 **desbloqueada** (mesmo sem M2) com a marca "veterano" no Quadro; o XP dela começa do zero porque a missão é outra.
5. **Desbloqueio para veteranos**: quem tinha selo em qualquer fácil antiga recebe F2 aberta; em qualquer média antiga, M1 e M2 abertas (exceção à trilha linear, só para veteranos). Ninguém que já jogou volta a ser trancado no tutorial.
6. **Arquivo**: aba no Quadro de missões, recolhida, com as 23 antigas em modo leitura: ver nota, versões seladas, abrir o último desenho no Laboratório livre. Não submete, não dá XP novo. Some quando nenhum jogador tiver aberto em 90 dias (decisão de produto depois).
7. **Links compartilhados** (`?share=`) de missão do Arquivo abrem no Laboratório livre com uma faixa "Esta missão foi para o Arquivo; o desenho abriu no Laboratório."
8. **Rascunhos e sessões locais** (`local-sessions`, `draft`) de missão arquivada aparecem no painel de sessões com a etiqueta "Arquivo" e abrem no Laboratório.
9. **Ranking** (AD-016, AD-058): entradas de missões arquivadas ficam congeladas e visíveis só no Arquivo. Ranking das 4 missões de id mantido continua, mas ganha uma linha "v2" a partir da data da mudança, porque metas e carga mudaram; o histórico antigo fica numa aba "antes da v2".
10. **Servidor**: `sanitizeProgress` aceita ids do Arquivo (lista `ARCHIVED_PROBLEM_IDS`); o juiz recusa submissão para id arquivado com erro claro (400, `ARCHIVED_PROBLEM`) e uma linha do AD-044.
11. **Conquista `veteran`** (25 XP): dada na carga do progresso a quem tiver qualquer selo no Arquivo.

### 6.3 Ordem segura de rollout

1. Publicar o Arquivo e as listas sem tirar nada (feature flag `MISSIONS_V2=false`).
2. Ligar a flag para quem não tem progresso (novos jogadores).
3. Ligar para todos, com a migração rodando no `load` do progresso (idempotente, por isso pode rodar toda vez).

---

## 7. Modelo de dados proposto (TypeScript)

Mora em `libs/shared/src/missions/` (domínio puro, sem DOM). `Problem` continua existindo para o juiz; a missão o estende.

```ts
import type { ComponentType } from '../schema/component-types';
import type { ArchitectureGraph, FindingCode } from '../schema/architecture-graph';
import type { ChaosEventId } from '../resilience/failure-catalog';
import type { Locale } from '../i18n';
import type { ProblemDefinition } from '../schema/problem';

export type MissionId = 'url-shortener' | 'rate-limiter' | 'chat-system' | 'news-feed' | 'delivery-app';
export type MissionTier = 'F1' | 'F2' | 'M1' | 'M2' | 'D1';

type Text = Record<Locale, string>;
type TypeSet = ComponentType | readonly ComponentType[];

export type MetricKey =
  | 'capacityFactor' | 'p99' | 'p99Read' | 'p99Write' | 'availability' | 'errorRate'
  | 'monthlyCost' | 'utilization' | 'dropped' | 'queueLagSec' | 'cacheHitRate';

export type Cmp = 'lt' | 'lte' | 'gt' | 'gte' | 'eq';

export type Predicate =
  | { kind: 'has'; type: TypeSet; min?: number }
  | { kind: 'edge'; from: TypeSet; to: TypeSet }
  | { kind: 'reach'; from: TypeSet; to: TypeSet; flow?: 'read' | 'write' }
  | { kind: 'via'; from: TypeSet; to: TypeSet; through: TypeSet; flow?: 'read' | 'write' }
  | { kind: 'config'; type: ComponentType; field: string; cmp: Cmp; value: string | number | boolean; all?: boolean }
  | { kind: 'replicas'; type: TypeSet; cmp: Cmp; value: number }
  | { kind: 'distinct'; type: ComponentType; min: number }
  | { kind: 'noFinding'; code: FindingCode; on?: TypeSet }
  | { kind: 'metric'; metric: MetricKey; cmp: Cmp; value: number; on?: TypeSet }
  | { kind: 'underDisaster'; event: ChaosEventId | MissionEventId; target?: TypeSet; then: Predicate }
  | { kind: 'atLoad'; multiplier: number; then: Predicate }
  | { kind: 'all'; of: Predicate[] }
  | { kind: 'any'; of: Predicate[] }
  | { kind: 'not'; of: Predicate };

export type MissionEventId = 'celebrity_post';

export interface LiveReadout {
  /** Template filled from the evaluation: "{node} a {value} · precisa < {target}" */
  text: Text;
  metric?: MetricKey;
  on?: TypeSet;
}

export interface Hint {
  level: 1 | 2 | 3;
  text: Text;
  focus?: { type?: ComponentType; school?: string; nodeFrom?: 'bottleneck' | 'offender' };
}

export interface MissionStep {
  id: string;
  title: Text;
  howToKnow: Text;
  check: Predicate;
  live: LiveReadout;
  hints: [Hint, Hint, Hint];
  key?: boolean;
}

export interface MissionObjective {
  text: Text;
  check: Predicate;
  gauges: { metric: MetricKey; cmp: Cmp; target: number }[];
}

export interface MissionBonus {
  id: string;
  title: Text;
  check: Predicate;
}

export interface EstimateQuestion {
  id: string;
  prompt: Text;
  answer: number;
  unit: Text;
  steps: Text[];
  feedsWorkload?: 'totalRps' | 'peakMultiplier';
}

export interface MissionWorkload {
  totalRps: number;
  readRatio: number;
  fanOut?: { from: ComponentType; to: ComponentType; factor: number };
}

export interface ReferenceDesign {
  level: 'bad' | 'ok' | 'great';
  graphFixture: string;
  why: Text;
  expected: { steps: string[]; bonuses: string[] };
}

export interface FollowUp {
  id: string;
  question: Text;
  setup: { loadMultiplier?: number; event?: ChaosEventId | MissionEventId; target?: TypeSet };
  check: Predicate;
  teaches: Text;
}

export interface MissionDisaster {
  event: ChaosEventId | MissionEventId;
  target?: ComponentType;
  name: Text;
  plantInDiagnosis?: boolean;
}

export interface Mission {
  id: MissionId;
  tier: MissionTier;
  client: Text;
  /** Tipo real ("Encurtador de links"), mostrado antes do nome e em destaque (§0.2). */
  kind: Text;
  /** Nome fantasia ("Atalhos do Escriba"). */
  name: Text;
  request: Text;
  teaches: { main: Text; support: Text[] };
  estimate: EstimateQuestion[];
  workload: MissionWorkload;
  objective: MissionObjective;
  steps: MissionStep[];
  bonuses: [MissionBonus, MissionBonus, MissionBonus];
  references: [ReferenceDesign, ReferenceDesign, ReferenceDesign];
  pitfalls: { text: Text; trap?: Predicate }[]; // trap: o desenho cai nela (mostrada no resultado e passada ao mentor)
  disasters: MissionDisaster[];
  followUps: [FollowUp, FollowUp, FollowUp];
  unlocks: { requires: MissionId[]; legacyUnlock?: string[] };
  problem: ProblemDefinition;
}

export interface StepStatus {
  id: string;
  done: boolean;
  live: string;
}

export interface MissionEvaluation {
  objectiveDone: boolean;
  gauges: { metric: MetricKey; value: number; target: number; ok: boolean }[];
  steps: StepStatus[];
  currentStepId: string | null;
  bonuses: { id: string; done: boolean }[];
}

export declare function evaluateMission(mission: Mission, graph: ArchitectureGraph): MissionEvaluation;
```

Progresso (extensão do `QuestRecord`, sem mudar `v`; campos opcionais, então o merge e o `sanitizeProgress` aceitam registros antigos):

```ts
export interface QuestRecord {
  // ...campos atuais
  stars?: string[];
  followUps?: string[];
  estimateOk?: boolean;
  hintL3?: boolean;
  legacy?: true;
}
```

- `mergeQuest`: `stars` e `followUps` por união, `estimateOk` por OU, `hintL3` por OU (abriu em qualquer aparelho, abriu).
- `XpLineKey` ganha `star`, `followUp`, `estimate`.
- `AchievementId` ganha `constellation`, `full_sky`, `unaided`, `interviewer`, `veteran`.

`evaluateMission` é pura: recebe o grafo, aplica a carga da missão (descartando a do jogador, como `evaluateCostBudget`), roda `evaluateSimulation`, `analyzeTopology` e `findHeadroom` uma vez, e as metas de prova (`underDisaster`, `atLoad`) uma vez cada, com cache por hash do grafo.

---

## 8. Tasks de implementação

Cada task é um commit atômico com teste (AGENTS.md). Ordem sugerida. **Pré-requisito**: as mudanças 1–4, 9, 10, 12 e 13 de BALANCEAMENTO §10 (custos, cache indisponível = miss, 429 de excedente fora do SLI, fluxo nomeado por aresta, conexões no WebSocket). Sem a 10, a F2 não tem solução vencedora; sem a 12 e a 13, a D1 e a M1 não medem o que ensinam.

| # | Task | Onde | Teste de aceite |
|---|---|---|---|
| M-01 | Tipos `Mission`, `Predicate` e `evaluateMission` (sem missões ainda) | `libs/shared/src/missions/` | um teste por `kind` de predicado, com grafos mínimos |
| M-02 | Carga da missão, tráfego legítimo × excedente e fan-out (`workload.fanOut`) no motor, em cima do fluxo nomeado de BALANCEAMENTO §10 item 12 | `simulation/traffic-flow.ts` | fator 100 na aresta Fila → Worker multiplica o RPS do Worker; excedente descartado não baixa `disp` |
| M-03 | Campos novos: `cache_redis.geoIndex`, rótulo de intenção na aresta (`celebrity`), eventos de missão `celebrity_post`, enxame de robôs (surge em 1 % das chaves) e failover do primário | `schema/`, `resilience/` | normalização de config; cada evento só afeta o que diz |
| M-04 | Ficha F1 com 3 fixtures de referência | `missions/f1-url-shortener.ts` | ótimo passa metas, estrelas e rubrica; ok passa 1–3; ruim falha 3–5 |
| M-05 | Fichas F2, M1, M2, D1 (uma task cada) | `missions/*.ts` | idem M-04 |
| M-06 | Copy PT/EN das 5 fichas (pedido, metas, 75 dicas, perguntas) sem marca real | `missions/copy-*.ts` | teste que procura nomes de marca da lista negra nas strings |
| M-07 | Catálogo: `listProblems()` devolve 5; `ARCHIVED_PROBLEM_IDS` com 23; `company` vira cliente fictício | `problems/` | `catalog.test.ts` com 5 e com arquivo de 23 |
| M-08 | Rubricas estruturais das 5 com só tipos existentes; medir metas de p99 e tetos de custo (≈ 1,25× o desenho ótimo, como no AD-051) com `tools/balanceamento/sim-missoes.mjs` (feito, §10) | `problems/`, `budget-fixtures.ts` | rubrica do desenho ótimo sem blocker; tetos no teste de catálogo |
| M-09 | Progresso: campos novos, linhas de XP, conquistas novas, migração (§6.2) | `progress/` | XP total antes = depois em 6 perfis de exemplo; merge comutativo |
| M-10 | Servidor: `sanitizeProgress` com arquivo; juiz recusa id arquivado | `server/`, `api/` | 400 `ARCHIVED_PROBLEM` |
| M-11 | Estimativa (fase nova entre briefing e requisitos) | `client/src/session/phase-machine.ts`, `ui/estimate-panel.ts` | tolerância ⅓×–3×; pular funciona |
| M-12 | Aba Metas no painel Missão: checklist, meta atual, valor ao vivo | `client/src/ui/mission-panel.ts` | `__GAME_STATE__.mission.currentStepId` muda ao ligar o cache |
| M-13 | Dicas em 3 níveis + "Mostrar no canvas" + empurrão de 90 s | idem | relógio injetado; empurrão não aparece no Speedrun |
| M-14 | Celebração (aviso, som, `aria-live`, reduced-motion) | idem | anúncio do leitor de tela |
| M-15 | Tutorial F1 pelas metas; aposentar os 13 passos de `guided-mode.ts` e o `hints-panel.ts` | `client/src/guided/` | tutorial completo só com eventos de grafo |
| M-16 | Perguntas do entrevistador depois do selo | `client/src/ui/result-*` | cada pergunta dá XP uma vez |
| M-17 | Quadro de missões: trilha das 5, bloqueios com motivo, Arquivo | `client/src/ui/problem-library.ts` | missão bloqueada diz o que falta |
| M-18 | Diagnóstico do dia sorteando entre as missões seladas | feature do Diagnóstico | sem selo, só F1 |
| M-19 | Ultimato aberto desde o início, lado a lado com as Missões (AD-067; flag `ULTIMATUM_ENABLED` continua) | Quadro, landing | — |
| M-20 | Landing e docs: "27 missões" → "5 missões, muito bem feitas"; conquistas 13 → 18 | `LANDING-V2.md`, `mockups/landing-v2`, i18n | — |
| M-21 | Specs: atualizar AD-014, AD-015 e `problem-library/spec.md`; registrar a decisão como AD nova (catálogo de 5 com metas checadas) | `.specs/` | — |
| M-22 | Ranking v2 e entradas congeladas do Arquivo | `server/` | — |

---

## 9. Riscos e perguntas em aberto

- **Números**: escalas vêm de ENTREVISTAS e BALANCEAMENTO; p99 e tetos foram medidos na M-08 (§10) com os preços atuais e precisam ser medidos de novo se a leva de preços entrar. O risco maior é a M2: sem o fator de fan-out (M-02) a meta 4 não existe. O controle log até 1M de §M2 foi aprovado pelo usuário (2026-12-05), então a M2 roda na escala do enunciado (300 mil RPS), sem a redução de 1/10.
- **Campos novos** (`geoIndex`, rótulo de aresta, `celebrity_post`): se não entrarem, a meta 2 da D1 cai para o caminho alternativo (`search_engine`) e a meta 4 da M2 vira "aguenta `traffic_surge` na escrita", mais fraca.
- **Cinco é pouco para quem já terminou?** As perguntas do entrevistador (15), as estrelas (15), o Diagnóstico do dia e o Ultimato são o conteúdo de volta. Se faltar, a próxima missão nasce já neste formato, nunca no antigo.
- **Ranking das 4 missões de id mantido**: quebrar em "v2" é mais justo, mas some com o topo antigo da vista principal. Decisão do dono.

## 10. Medições (M-08, re-medidas com os preços da AD-064)

`node --no-warnings --experimental-transform-types --import ./ts-loader.mjs sim-missoes.mjs fichas --fatias` (em `docs/design/tools/balanceamento/`) avalia os desenhos de referência de cada ficha na carga da missão e mostra a fatia de cada tipo de componente na conta; `--preco-antigo` mede com os preços de antes. Preços (AD-064): DNS $0/milhão + $1, LB $0,05/milhão + $20, CDN $0,10/milhão, serverless $0,40/milhão, **API Gateway $0,10/milhão + $30 por réplica** (era $1/milhão + $10). O teste `missions/fichas/reference-designs.test.ts` garante metas e estrelas de cada nível e a lição de custo (ruim ≥ 1,2× o ótimo e acima do teto em F2 e M2; banco à força > ótimo na F1; nenhum LB/Gateway/DNS/CDN acima de 50 % da conta do ótimo), e `problems/catalog.test.ts` garante os tetos em 1,2–1,3× o ótimo.

| Missão | Nível | Custo/mês | p99 | p99 leitura | Disp. | Folga | Gargalo | Metas | Estrelas | Fatias da conta (≥ 3 %) |
|---|---|---|---|---|---|---|---|---|---|---|
| F1 | ruim | $252 | 2.752 ms | 2.750 ms | 15,6 % | 0,16× | App Server | 2/5 | 0/3 | SQL 75 %, App 25 % |
| F1 | ok | $4.009 | 62 ms | 49 ms | 99,989 % | 1,56× | App Server | 4/5 | 0/3 | SQL 43 %, LB 42 %, App 15 % |
| F1 | ótimo | $3.617 | 66 ms | 51 ms | 99,999 % | 1,41× | App Server | 5/5 | 3/3 | LB 47 %, SQL 32 %, App 15 %, Cache 6 % |
| F2 | ruim | $5.588 | 59 ms | 46 ms | 99,989 % | 6× | App Server | 0/6 | 0/3 | SQL 71 %, App 17 %, LB 12 % |
| F2 | ok | $2.564 | 69 ms | 57 ms | 100 % | 2× | App Server | 5/6 | 1/3 | Gateway 54 %, SQL 30 %, App 10 % |
| F2 | ótimo | $3.243 | 75 ms | 58 ms | 100 % | 2× | App Server | 6/6 | 3/3 | Gateway 43 %, SQL 23 %, Fila 14 %, App 8 %, Cache 7 % |
| M1 | ruim | $4.505 | 535 ms | 187 ms | 18,6 % | 0,19× | SQL | 0/6 | 0/3 | LB 67 %, SQL 17 %, App 17 % |
| M1 | ok | $37.226 | 65 ms | 51 ms | 99,95 % | 1,46× | Worker | 4/6 | 1/3 | NoSQL 42 %, Notificação 41 %, Worker 7 % |
| M1 | ótimo | $45.796 | 76 ms | 54 ms | 99,95 % | 1,46× | Worker | 6/6 | 3/3 | Notificação 33 %, Pub/Sub 26 %, NoSQL 20 %, LB 7 % |
| M2 | ruim | $258.516 | 55 ms | 48 ms | 100 % | 1,44× | App Server | 1/5 | 0/3 | NoSQL 79 %, LB 15 %, App 5 % |
| M2 | ok | $86.514 | 58 ms | 50 ms | 99,998 % | 1,18× | App Server | 4/5 | 1/3 | LB 46 %, Worker 19 %, NoSQL 16 %, App 16 % |
| M2 | ótimo | $86.762 | 58 ms | 50 ms | 99,998 % | 1,18× | App Server | 5/5 | 3/3 | LB 46 %, Worker 19 %, NoSQL 16 %, App 16 % |
| D1 | ruim | $14.079 | 115 ms | 87 ms | 99,98 % | 1,07× | App Server | 0/6 | 0/3 | SQL 67 %, LB 26 %, App 7 % |
| D1 | ok | $9.534 | 64 ms | 46 ms | 99,996 % | 3,2× | WebSocket Gateway | 3/6 | 1/3 | SQL 36 %, Notificação 26 %, Fila 20 % |
| D1 | ótimo | $16.090 | 84 ms | 59 ms | 100 % | 3,07× | Worker de posição | 6/6 | 3/3 | SQL 43 %, Kafka 16 %, Notificação 15 %, Worker 12 %, Gateway 5 % |

Metas de p99 (ficha · ótimo medido): F1 80 ms · 66; F2 100 ms · 75; M1 200 ms · 76; M2 leitura 150 ms · 50; D1 300 ms · 84. Os preços não mexem em latência nem capacidade.

Tetos (soft, AD-051, 1,25× o ótimo arredondado a $500): F2 **$4.000** · M1 **$57.000** · M2 **$108.500** · D1 **$20.000**. F1 não tem teto; a estrela Bolsa leve pede cache no caminho de leitura e custo até **$3.800**. Estrelas atreladas ao teto: F2 Bolsa leve ≤ 85 % ($3.400), M2 Híbrido ≤ 83 % ($90.055).

Antes × depois (preços antigos → AD-064):

| Missão | Ótimo | Ruim/caro | Teto (ou estrela) | Maior fatia do ótimo | Separação ruim ÷ ótimo |
|---|---|---|---|---|---|
| F1 | $8.604 → $3.617 | ok $8.991 → $4.009 | Bolsa leve $8.800 → $3.800 | LB 78 % → 47 % | 1,04× → 1,11× |
| F2 | $14.847 → $3.243 | ruim $7.537 → $5.588 | $18.500 → $4.000 | Gateway 87 % → 43 % | 0,51× (passava no teto) → 1,72× (estoura) |
| M1 | $54.748 → $45.796 | ok $37.226 → $37.226 | $68.500 → $57.000 | Notificação 28 % → 33 % (LB 22 % → 7 %) | lição não é custo |
| M2 | $205.780 → $86.762 | ruim $377.533 → $258.516 | $257.000 → $108.500 | LB 77 % → 46 % | 1,83× → 2,98× |
| D1 | $23.049 → $16.090 | ruim $24.970 → $14.079 | $29.000 → $20.000 | Gateway 34 % → SQL 43 % (Gateway 5 %) | lição não é custo (ruim falha 0/6 por capacidade/p99) |

O que a medição mostra:

- **F2** era o caso torto: o gateway a $1/milhão fazia o desenho ruim (sem gateway) custar metade do ótimo e passar no teto. Agora o ruim estoura o teto (1,72× o ótimo) e perde a meta "Dentro do teto".
- **M2**: o pull fica 3× o push; o LB ainda é a maior fatia (306 mil RPS × $0,05/milhão ≈ $40 mil), mas abaixo de metade da conta.
- **F1**: a separação de custo entre o banco à força (ok) e o desenho com cache é só ~11 %. LB e App Server custam igual nos dois, e o cache economiza 3 réplicas de SQL ao preço de 2 Caches; o ótimo ainda mantém RF 3 para a estrela "Aguenta o cache esfriar". Um banco à força mais enxuto (3 partições × RF 2, 10 App Servers) custa $3.439 e segura a carga, abaixo do limite de $3.800. Por isso a **Bolsa leve exige cache no caminho de leitura** (mesmo predicado da meta "Lembrar o que é lido") além do custo, por decisão do usuário: o banco à força, enxuto ou não, não leva a estrela (`reference-designs.test.ts`).
- **M1**: Notificação ($0,50/milhão) e Pub/Sub ($0,40/milhão) por requisição são ~60 % da conta; não entraram nesta leva.

Regras do motor que as fichas fixaram (M-05): fluxo nomeado por aresta (`simulation.flows`), conexões por réplica no WebSocket (`ws.connectionsPerReplica` + `concurrentUsers`), seta Rate Limiter → Cache como contador compartilhado (não divide tráfego, falha aberta) e Pub/Sub que entrega de volta ao gateway (seta que fecha ciclo) contado como consumidor. Um Cache na frente do banco em série (App → Cache → banco) repassa as escritas ao banco (write-through) quando o App não tem seta própria para o banco; com as duas setas é write-around e a escrita vai só pela seta do App (AD-063, AD-064). As fichas continuam em cache-aside (App → Cache e App → banco).
