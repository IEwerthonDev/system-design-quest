# Ultimato (modo roguelike) — Especificação

**Branch de design:** `design/roguelike` · **Branch de execução:** `feature/roguelike`
**Depende de:** realistic-simulation (AD-040), chaos-lab (AD-037/041), incident (AD-054), cost cap (AD-051), progression (AD-053), auth (AD-026)
**Complexidade:** Large/Complex (spec + design + tasks)
**Status:** Proposta, aguardando aprovação do usuário
**ADs:** onda ao vivo AD-110 a AD-113 (`onda-ao-vivo.md`). Propostas originais: AD-057 (caos empilhado só no Ultimato), AD-058 (ranking do Ultimato verificado por replay), AD-059 (Bênçãos, design.md §13). O AD-056 é do Canvas v2 (`docs/design/CANVAS-V2.md` §9).
**Inspiração declarada:** a mecânica Ultimatum do Path of Exile (escolher 1 de 3 modificadores que se acumulam, sacar ou continuar). O nome do modo, Ultimato (EN "Ultimatum"), é palavra comum e casa com o tema; fora isso, nenhuma marca, arte, ícone ou texto do jogo entra no produto, só a lógica de risco e recompensa.

---

## 1. Problema

Hoje o SDQ ensina a desenhar (missões, juiz) e a sobreviver a uma falha por vez (Desastre, Incidente). Falta o que acontece na vida real: o sistema **cresce** e os problemas **se acumulam**, e cada decisão de arquitetura cria a próxima classe de falha. Quem põe réplica no banco ganha o problema de lag de réplica; quem põe cache ganha o stampede. Não existe modo que treine essa sequência, nem um motivo para voltar todo dia.

## 2. Objetivo em uma frase

Uma corrida de 10 rodadas em que o jogador evolui o próprio desenho contra uma carga que cresce, e a cada ciclo escolhe **1 de 3 maldições geradas a partir do que ele construiu**, decidindo entre sacar o espólio ou arriscar tudo por mais.

## 3. Metas

- [ ] Loop de rodadas: construir → onda simulada → resultado → (a cada X rodadas) Encruzilhada 1-de-3 → Selo (sacar ou continuar).
- [ ] Maldições **coerentes**: só aparece o que tem pré-requisito satisfeito no `ArchitectureGraph` selado ao fim da rodada (sem réplica, sem "falha de réplica"; sem cache, sem "stampede").
- [ ] Catálogo visível (aba **Catálogo**, título "Códex de maldições") com pré-requisito, efeito e contramedida de cada maldição, marcando o que já pode aparecer no desenho atual.
- [ ] Maldições empilham e sobem de grau (I → II → III) quando escolhidas de novo.
- [ ] Recompensas: Tesouro (teto de custo), Runas (desbloqueio de componente), Relíquias (modificadores positivos), Restauração (integridade).
- [ ] Bênçãos: às vezes, em rodada sem Encruzilhada, a semente oferece 1 de até 3 ajudas temporárias com tema de dev, coerentes com o desenho e nunca inúteis (§5.8).
- [ ] Semente determinística: a mesma semente + as mesmas ações produzem a mesma corrida, no cliente e no servidor.
- [ ] Ultimato do dia (semente diária UTC) e semente livre compartilhável por link.
- [ ] Ranking verificado no servidor reexecutando a corrida a partir do log; o servidor nunca confia na pontuação do cliente.
- [ ] XP e conquistas pelo mesmo caminho do AD-053.
- [ ] Desktop e mobile (AD-023/048), PT/EN (AD-024), movimento reduzido respeitado.

## 4. Fora de escopo (v1)

| Item | Motivo |
| ---- | ------ |
| Modo sem fim (rodada 11+) | Balancear 10 rodadas primeiro |
| Revisão por IA da corrida | Custo de LLM; o resumo determinístico basta na v1 |
| Multiplayer/duelo ao vivo | Ver FEATURES-V2 (duelo assíncrono por semente) |
| Multi-região real no motor | O motor modela AZ e região como eventos; não há geo-roteamento |
| Ultimato no Speedrun | AD-037: o Speedrun continua sem caos |
| Juiz dual-LLM na corrida | A nota do Ultimato vem das ondas, não do juiz (AD-041) |

## 5. Regras do jogo (normativas)

Os números abaixo são o **ruleset v1** (`ROGUE_RULES_V1`, dados em `libs/shared/src/rogue/rules.ts`). Todos são parâmetros de balanceamento; o design.md §7 explica de onde vêm e como calibrar.

### 5.1 Corrida
- Uma corrida tem **10 rodadas**. Ciclo = **X = 2** rodadas (`crossroadsEvery`).
- Estado inicial: desenho inicial (Cliente web → Load Balancer → App Server ×2 → SQL), **Integridade 100/100**, Grimório inicial com 6 tipos desbloqueados (`client_web`, `client_mobile`, `dns`, `load_balancer`, `app_server`, `sql_db`), nenhuma maldição, nenhuma relíquia, Espólio 0.
- Carga da rodada r: `rps(r) = 1.000 × 1,45^(r−1)` (arredondado a 50), leitura 80 %. Rodada 10 = 28.350 RPS.
- SLO base: disponibilidade **99,5 %**, p99 **≤ 300 ms**. Maldições podem apertar.
- Teto de custo (Tesouro) da rodada r: `300 + 0,35 × rps(r)` USD/mês + bônus permanentes ganhos (ruleset `v2`; era `600 + 0,9 × rps` no rascunho e `400 + 0,5 × rps` até a sessão 11, BALANCEAMENTO §10 item 5).

### 5.2 Rodada
1. **Construir:** o jogador edita o desenho no canvas (nós, arestas, réplicas, configs) usando só tipos desbloqueados. Réplicas e configs nunca são bloqueadas, só custam.
2. **Iniciar onda** (botão único de tempo, pergaminho): o desenho é **selado** no segundo 0 (`seal`, `normalizeGraph`, `running:false`) e a onda começa **ao vivo** (status `wave`). O mesmo botão vira "Acelerar" (6×) ↔ "Velocidade normal"; pausa em botão separado. Detalhe em `onda-ao-vivo.md` (AD-110 a AD-113).
3. **Onda:** 60 s de jogo (80 s reais na velocidade normal), determinísticos, à carga `rps(r)` × perfil (rampa ×0,8, picos ×1,4 em 22–28 s e ×1,6 em 42–50 s), com todas as maldições ativas. Maldições persistentes valem a onda inteira; maldições de golpe começam num segundo sorteado pela semente em [10, 40) e duram 20 s. Durante a onda o jogador edita livremente; cada mudança vira `{ kind: 'edit', at, graph }` no segundo inteiro em que aconteceu e vale dali em diante. O custo da onda é a média do que ficou montado, segundo a segundo. `finish` fecha a onda no segundo 60.
4. **Resultado:** a onda é **Limpa** (error budget ≤ 100 % e p99 acima do alvo por ≤ 6 s) ou **Ferida** (dano na Integridade). Custo acima do teto também fere.
5. Se a Integridade chega a 0 → **Corrida quebrada** (derrota).
6. Se r é múltiplo de X e r < 10 → **Selo** e **Encruzilhada** (com X = 2: fim das rodadas 2, 4, 6 e 8). As rodadas 1 e 2 não têm maldição: servem de aquecimento. Se r = 10 e a Integridade > 0 → **Vitória**.

### 5.3 Encruzilhada (1 de 3)
- Gerada a partir do desenho selado da rodada que acabou (topologia, configs, avaliação, achados, gargalo).
- Mostra 3 cartas. Cada carta = **uma maldição** (com grau, alvo quando houver, efeito, contramedida, impacto previsto no desenho atual) + **uma recompensa** proporcional ao perigo.
- Escolher uma carta é obrigatório para continuar. Com a relíquia "Dado do destino" é possível trocar a mão uma vez por ciclo.
- Ao lado das cartas fica a decisão do **Selo**: "Sacar e encerrar" garante o Espólio atual e encerra a corrida.

### 5.4 Juramento (anti-esquiva)
Enquanto uma maldição está ativa, a **âncora** do pré-requisito dela tem de continuar existindo no desenho (ex.: "Avalanche no cache" ancora o último Cache no caminho de leitura). O canvas recusa apagar o último nó que satisfaz uma âncora e diz qual maldição o prende. Condições de lacuna (ex.: "worker sem DLQ") **podem** ser corrigidas: corrigir a lacuna é a contramedida e reduz o efeito, como na vida real.

### 5.5 Pontuação
- Pontos da rodada: `P(r) = floor(100 × r × M × Q × E)`
  - `M = 1 + 0,15 × Σ (perigo × grau)` das maldições ativas na onda.
  - `Q = 1` (Limpa), `0,5` (Ferida).
  - `E = 1,1` se custo ≤ 85 % do teto, senão 1.
- **Espólio** = Σ P(r).
- Final: Vitória → `floor(Espólio × 1,5)`; Saque → `Espólio`; Quebrada → `floor(Espólio × 0,25)`.

### 5.6 Integridade
- Dano da onda: `min(60, 5 × ceil(max(0, budget% − 100) / 25)) + min(30, 5 × ceil(segundosAcimaDoP99 / 6)) + 5 × ceil(max(0, custo/teto − 1) × 10)`.
- Onda Limpa regenera +5 (até o máximo).

### 5.8 Bênçãos
Detalhe, catálogo e justificativas em design.md §13. Os limites seguem `docs/design/BALANCEAMENTO.md` §8; números marcados (P) continuam provisórios até os bots do T27.
- **Quando:** só no fim das rodadas 3, 5, 7 e 9 (rodadas sem Encruzilhada), depois da onda. Nunca na mesma rodada da Encruzilhada.
- **Chance (P):** 35 %, ou 55 % se a onda que acabou foi Ferida. Garantida na rodada 5 se nenhuma veio antes. No máximo 3 por corrida.
- **Mão:** de 1 a 3 Bênçãos de famílias diferentes, no máximo 1 lendária (lendárias só a partir da rodada 5). Cada uma tem o pré-requisito satisfeito no desenho selado e na corrida, e mostra ganho medido na próxima onda (ou o efeito próprio, para as que não mexem na onda). Sem nenhuma útil, não há oferta.
- **Escolha opcional:** "Seguir sem bênção" soma `10 × r` pontos ao Espólio.
- **Duração:** instantânea, N ondas (as próximas N) ou corrida inteira (só Economia).
- **Limites:** a mesma Bênção não fica ativa duas vezes; no máximo 2 Bênçãos de efeito com duração ao mesmo tempo (P); capacidade das Bênçãos ≤ ×1,45 por nó e ≤ ×1,20 quando vale para vários nós; carga ≥ ×0,80; Integridade curada ou dano evitado ≤ 25; nenhuma imunidade a maldição de perigo ≥ 3; nenhuma Bênção passa de +45 % de ganho no nó mais carregado da onda prevista (acima disso a intensidade cai para 75 % ou 50 %).
- **Nunca** liberam âncora do Juramento, apagam maldição ou alteram o desenho do jogador.
- **Pontuação:** não entram em `M` (exceto o grau efetivo do Post-mortem sem culpa); o custo com Bênçãos vale para `E`; Rollback tira até 25 do dano, mas a onda continua Ferida (`Q = 0,5`).

### 5.7 Semente
- `seed` é um uint32. Corridas livres: aleatória ou colada. Ultimato do dia: `hash32("sdq-daily:" + AAAA-MM-DD UTC)`.
- Toda aleatoriedade sai de fluxos derivados da semente (`offer`, `strike`, `target`, `reward`, `reroll`, `boon`, `boon-offer`), nunca de `Math.random`.
- Link: `/?ultimato=<seed>&r=1`.

## 6. Histórias e critérios de aceite

### RG-01 · Iniciar corrida
**Como** jogador **quero** iniciar um Ultimato pelo Quadro de missões **para** jogar sem escolher missão.
1. O Quadro mostra o cartão "Ultimato" ao lado do cartão "Missões", com o mesmo peso visual, e duas ações: "Jogar o do dia" e "Semente livre". A landing tem a mesma dupla. Em Entrevista não há entrada.
5. O Ultimato abre desde o início, sem missão selada (AD-067). Só a flag `VITE_ULTIMATUM_ENABLED` desligada o fecha ("Em breve"; link `?ultimato=` cai no Quadro sem aviso).
6. Ao entrar numa corrida nova (não ao retomar), um aviso `role="status"` com `aria-live="polite"` aparece por ~5 s, some sozinho, espera enquanto o ponteiro ou o foco está nele, fecha no × ou Esc, nunca bloqueia nem rouba o foco e oferece "Treinar nas Missões" (volta ao Quadro; a corrida fica salva). Entrada e saída animadas só sem `prefers-reduced-motion`.
2. Iniciar cria `RunState` com `round = 1`, `integrity = 100`, desenho inicial e os 6 tipos desbloqueados; `__GAME_STATE__.rogue.round === 1`.
3. Abrir `/?ultimato=123` inicia uma corrida livre com `seed = 123`; semente inválida mostra erro e não inicia.
4. A mesma semente diária é igual para qualquer jogador no mesmo dia UTC (teste com data injetada).

### RG-02 · Construir com Grimório restrito
1. Componentes bloqueados aparecem na paleta com cadeado e o texto "Bloqueada: ganhe como recompensa"; não podem ser adicionados (arrastar, toque ou teclado).
2. Réplicas e configs de qualquer nó existente podem mudar.
3. O HUD mostra custo/mês na carga da próxima onda contra o teto (reaproveita `budget-purse`, `role="meter"`).

### RG-03 · Onda determinística
1. `runWave(graph, run, rules)` com a mesma entrada devolve resultado byte-igual (snapshot).
2. Uma maldição persistente afeta todos os segmentos; uma de golpe afeta só [início, início + 20 s).
3. O desenho inicial na rodada 1 sem maldições termina **Limpa** (fixture).
4. O desenho inicial na rodada 4 (3.050 RPS) sem mudanças termina **Ferida** com o SQL como gargalo (fixture medida no motor atual).
5. O teste roda em < 1 s, sem relógio real.

### RG-16 · Onda ao vivo (AD-110 a AD-113)
1. `seal` deixa a corrida em `wave` sem decidir nada; `finish` liquida a onda.
2. Um conserto no segundo t muda só os trechos a partir de t; consertar o gargalo antes faz o dano final ser menor ou igual.
3. O custo da onda é a média dos desenhos pesada pelo tempo em que cada um ficou montado.
4. `edit` fora da onda, fora de [0, 60), com segundo não inteiro, antes do conserto anterior ou acima de 24 por onda é recusado com código; o mesmo segundo substitui.
5. O servidor reexecuta o log com os consertos e chega à mesma pontuação; um conserto voltando no tempo dá 422 `EDIT_OUT_OF_ORDER`.
6. A velocidade (normal ou acelerada) e a pausa não mudam o resultado, só o tempo real.
7. O botão de tempo diz "Iniciar onda", depois "Acelerar" ↔ "Velocidade normal"; atalho V; pausa em P; a velocidade escolhida vale para as próximas ondas da corrida.
8. Consertar o nó que falhava mostra "Gargalo resolvido: <nó> aguentou." na linha de status e tira a marca de calor do nó.
9. A linha do tempo marca os picos do perfil e os golpes antes da onda começar.

### RG-04 · Encruzilhada coerente
1. Nenhuma carta oferece maldição cujo pré-requisito é falso no desenho selado (teste de propriedade com 500 grafos sorteados).
2. Desenho sem Cache (Redis) e sem CDN → nenhuma carta da família Cache e borda; desenho sem `sql_db` com `replicationFactor > 1` → nenhuma "Réplica atrasada" nem "Failover do primário".
3. As 3 cartas são de famílias diferentes, ao menos uma tem perigo ≤ 2 e no máximo uma tem perigo ≥ 4.
4. Mesma semente + mesmo desenho → mesma mão. Desenho diferente pode mudar a mão.
5. Uma maldição oferecida e recusada nas 2 últimas mãos tem o peso reduzido a 25 %.
6. Maldição já ativa reaparece como grau seguinte; no grau III não reaparece.
7. Sempre há 3 cartas (fallback para maldições universais).

### RG-05 · Juramento
1. Com "Avalanche no cache" ativa e um único Cache, apagar o Cache é recusado com a mensagem nomeando a maldição.
2. Com dois Caches, apagar um é permitido.
3. Fechar uma lacuna (ex.: ligar DLQ com "Mensagem envenenada" ativa) é permitido e reduz o efeito conforme o catálogo.
4. O replay no servidor rejeita um log cujo desenho selado quebra uma âncora (`BOUND_ANCHOR_BROKEN`).

### RG-06 · Selo e fim
1. No Selo, "Sacar e encerrar" fecha a corrida com `result = 'cashout'` e pontuação = Espólio.
2. Integridade 0 fecha com `result = 'broken'` e pontuação = floor(Espólio × 0,25).
3. Rodada 10 com Integridade > 0 fecha com `result = 'victory'` e floor(Espólio × 1,5).
4. A tela final mostra semente, rodadas, maldições, relíquias, pontuação e o link de compartilhar.

### RG-07 · Catálogo (Códex)
1. A aba Catálogo lista todas as maldições e relíquias do ruleset com pré-requisito em texto, efeito, contramedida, família, raridade (cor + palavra) e grau máximo.
2. Cada maldição tem um estado calculado no desenho atual: "Pode aparecer", "Bloqueada: falta <pré-requisito>", "Ativa · grau II".
3. O texto do pré-requisito é gerado do mesmo predicado usado pelo gerador (não há texto escrito à mão que possa divergir).

### RG-08 · Recompensas
1. "Runa" só oferece tipo ainda bloqueado; "Restauração" não aparece com Integridade cheia.
2. Tesouro soma ao teto de todas as rodadas seguintes.
3. Relíquias aplicam o efeito descrito no catálogo (teste por relíquia).

### RG-09 · Ranking verificado
1. `POST /api/rogue` com log válido devolve 200 e a pontuação **calculada no servidor**; um campo `score` no corpo é ignorado.
2. Log com escolha fora da mão recalculada → 422 `OFFER_MISMATCH`; com tipo bloqueado no desenho → 422 `LOCKED_COMPONENT`; corpo > 256 KB → 413.
3. Sem cookie → 401. Falha de KV → 503 + uma linha JSON (AD-044).
4. Ultimato do dia: só a **primeira** corrida terminada de cada usuário entra no ranking oficial; as seguintes entram como treino.
5. `GET /api/rogue?board=daily&date=AAAA-MM-DD` lista até 50 entradas ordenadas por pontuação, depois por menos rodadas Feridas, depois por envio mais antigo.

### RG-10 · XP e conquistas
1. Fim de corrida emite um `ProgressEvent { kind: 'rogue' }` uma vez.
2. XP = `min(300, 20 × rodadasLimpas + 10 × rodadasFeridas + (vitória ? 100 : 0))`; só a melhoria sobre o melhor registro da mesma `runKey` conta (AD-053).
3. Conquistas novas: `rogue_cashout`, `rogue_victory`, `rogue_daily`, `rogue_flawless` (10 rodadas Limpas), `rogue_stack` (vencer com 4 maldições ativas, uma por Encruzilhada), `rogue_ascetic`. Aparecem no perfil junto das outras (AD-067).
4. `sanitizeProgress` aceita até 200 registros de Ultimato; o servidor recalcula o total.

### RG-11 · Telemetria
1. Eventos `rogue_*` (design.md §8) saem por `track()` com propriedades sem dado pessoal.
2. O servidor incrementa contadores diários por maldição escolhida e por resultado.

### RG-12 · Acessibilidade e mobile
1. Cartas da Encruzilhada formam um `radiogroup` (cada carta `role="radio"` com nome = maldição e descrição = impacto + recompensa), navegável por setas; a ação principal confirma; Esc não fecha (escolha obrigatória), mas "Sacar e encerrar" está sempre alcançável.
2. Em 390 × 844 as cartas viram lista vertical rolável com a ação fixa embaixo; alvos ≥ 44 px.
3. Raridade e perigo nunca só por cor (palavra + ícone).

### RG-13 · Bênção: quando aparece
1. Com a mesma semente e o mesmo log, as rodadas com Bênção são as mesmas no cliente e no servidor (teste com `stream(seed,'boon',r)` exposto).
2. Nenhuma Bênção nas rodadas 1, 2, 4, 6, 8 e 10; nunca `crossroads` e `blessing` na mesma rodada (propriedade com 200 sementes).
3. Em 200 sementes com bot `idle` até a rodada 5, toda corrida que não teve Bênção na rodada 3 tem uma na rodada 5, salvo mão útil vazia (que adia a garantia).
4. Nenhuma corrida tem mais de 3 ofertas.
5. Depois de uma onda Ferida a chance usada é 55 %; depois de Limpa, 35 % (teste de unidade sobre `rollBoon`).

### RG-14 · Bênção: mão coerente
1. Nenhuma carta com pré-requisito falso no desenho selado ou na corrida (propriedade com 500 grafos e estados sorteados).
2. Nenhuma carta inútil: para Bênçãos `wave`, a previsão com a carta tem dano menor, ou pico ≥ 3 pp menor, ou budget ≥ 5 pp menor, ou menos segundos acima do p99 (propriedade). Fixture: no desenho do design.md §13.8, Cache quente não aparece.
3. Cartas de famílias diferentes e no máximo 1 lendária; nenhuma lendária antes da rodada 5.
4. Bênção ativa não aparece; com 2 Bênçãos de efeito com duração ativas, só instantâneas e de Visão aparecem.
5. Circuit breaker não aparece para quem tem a relíquia Disjuntor; Resposta aceita não aparece com Fornecedor exclusivo ativo.
6. Governador: com a carta aplicada, `picoBase / picoCom ≤ 1,45` em todas as cartas de 500 grafos; a intensidade mostrada bate com a usada na onda.
7. A carta mostra o impacto previsto igual ao `runWave` da próxima rodada com a candidata (mesmo teste do RG-04/T9).

### RG-15 · Bênção: efeito, duração e escolha
1. Cada Bênção do catálogo tem um teste do efeito descrito no design.md §13.3 (ex.: Feature flag multiplica a carga de todos os trechos por 0,87; Runbook encurta golpes para 12 s; Rollback tira até 25 do dano da primeira onda Ferida e mantém `Q = 0,5`).
2. Uma Bênção de 2 ondas escolhida no fim da rodada 5 vale nas ondas 6 e 7 e expira ao fim da 7 (`BoonExpired`).
3. `bless` com `index: null` soma `10 × r` ao Espólio e volta a `building`.
4. `bless` com `offered` diferente da mão recalculada → `BOON_MISMATCH`; fora de `blessing` → `NOT_AT_BLESSING`.
5. Apagar a âncora de uma maldição suspensa pelo Post-mortem continua recusado (Juramento).
6. A tela da Bênção é um `radiogroup` (nome = Bênção, descrição = impacto + duração), navegável por setas; "Seguir sem bênção" sempre alcançável; Esc não fecha; raridade com palavra + cor; mobile 390 px em lista com ação fixa embaixo e alvos ≥ 44 px.
7. O HUD mostra as Bênçãos ativas com o que falta ("até a onda 7", "corrida", "1 uso"); `__GAME_STATE__.rogue.boons` reflete o reducer.
8. Eventos `rogue_boon_offer`, `rogue_boon_pick`, `rogue_boon_skip`, `rogue_boon_consumed` com as propriedades do design.md §13.13, sem dado pessoal.

## 7. Suposições e perguntas abertas

| Suposição | Padrão escolhido | Confirmar? |
| --------- | ---------------- | ---------- |
| X (rodadas por ciclo) | 2, parâmetro do ruleset | sim |
| Perda na derrota | 25 % do Espólio (mais brando que a mecânica do Path of Exile, que perde tudo) | sim |
| Grimório inicial restrito | 6 tipos | sim |
| Ultimato do dia: tentativa que vale | primeira corrida terminada | sim |
| Nome temático | "Ultimato" no título; rótulo comum "Modo rodadas" nos botões | sim |
| Função serverless nova | `api/rogue.js` (8ª de 12 no Hobby) | sim |
| Nome da mecânica | "Bênção" (EN "Boon"); a relíquia "Bênção da borda" vira "Amuleto da borda" | sim |
| Encruzilhada e Bênção na mesma rodada | não convivem | sim |
| Chance e garantia da Bênção | 35 % (+20 pp depois de Ferida), garantida na rodada 5, máx. 3 (provisório) | sim |
| Carta "Stack Overflow" | vira "Resposta aceita" (marca de terceiro) | sim |
