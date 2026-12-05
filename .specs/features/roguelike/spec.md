# Ultimato (modo roguelike) — Especificação

**Branch de design:** `design/roguelike` · **Branch de execução:** `feature/roguelike`
**Depende de:** realistic-simulation (AD-040), chaos-lab (AD-037/041), incident (AD-054), cost cap (AD-051), progression (AD-053), auth (AD-026)
**Complexidade:** Large/Complex (spec + design + tasks)
**Status:** Proposta, aguardando aprovação do usuário
**ADs novas propostas:** AD-057 (caos empilhado só no Ultimato), AD-058 (ranking do Ultimato verificado por replay). O AD-056 é do Canvas v2 (`docs/design/CANVAS-V2.md` §9).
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
- Teto de custo (Tesouro) da rodada r: `600 + 0,9 × rps(r)` USD/mês + bônus permanentes ganhos.

### 5.2 Rodada
1. **Construir:** o jogador edita o desenho no canvas (nós, arestas, réplicas, configs) usando só tipos desbloqueados. Réplicas e configs nunca são bloqueadas, só custam.
2. **Iniciar onda** (ação principal, pergaminho): o desenho é **selado** (`normalizeGraph`, `running:false`) e entra no log.
3. **Onda:** 60 s simulados, determinísticos, à carga `rps(r)`, com todas as maldições ativas. Maldições persistentes valem a onda inteira; maldições de golpe começam num segundo sorteado pela semente em [10, 40) e duram 20 s.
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

### 5.7 Semente
- `seed` é um uint32. Corridas livres: aleatória ou colada. Ultimato do dia: `hash32("sdq-daily:" + AAAA-MM-DD UTC)`.
- Toda aleatoriedade sai de fluxos derivados da semente (`offer`, `strike`, `target`, `reward`, `reroll`), nunca de `Math.random`.
- Link: `/?ultimato=<seed>&r=1`.

## 6. Histórias e critérios de aceite

### RG-01 · Iniciar corrida
**Como** jogador **quero** iniciar um Ultimato pelo Quadro de missões **para** jogar sem escolher missão.
1. O Quadro mostra o cartão "Ultimato" com duas ações: "Jogar o do dia" e "Semente livre". Em Speedrun não há entrada.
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
3. Conquistas novas: `rogue_cashout`, `rogue_victory`, `rogue_daily`, `rogue_flawless` (10 rodadas Limpas), `rogue_stack` (vencer com 4 maldições ativas, uma por Encruzilhada).
4. `sanitizeProgress` aceita até 200 registros de Ultimato; o servidor recalcula o total.

### RG-11 · Telemetria
1. Eventos `rogue_*` (design.md §8) saem por `track()` com propriedades sem dado pessoal.
2. O servidor incrementa contadores diários por maldição escolhida e por resultado.

### RG-12 · Acessibilidade e mobile
1. Cartas da Encruzilhada formam um `radiogroup` (cada carta `role="radio"` com nome = maldição e descrição = impacto + recompensa), navegável por setas; a ação principal confirma; Esc não fecha (escolha obrigatória), mas "Sacar e encerrar" está sempre alcançável.
2. Em 390 × 844 as cartas viram lista vertical rolável com a ação fixa embaixo; alvos ≥ 44 px.
3. Raridade e perigo nunca só por cor (palavra + ícone).

## 7. Suposições e perguntas abertas

| Suposição | Padrão escolhido | Confirmar? |
| --------- | ---------------- | ---------- |
| X (rodadas por ciclo) | 2, parâmetro do ruleset | sim |
| Perda na derrota | 25 % do Espólio (mais brando que a mecânica do Path of Exile, que perde tudo) | sim |
| Grimório inicial restrito | 6 tipos | sim |
| Ultimato do dia: tentativa que vale | primeira corrida terminada | sim |
| Nome temático | "Ultimato" no título; rótulo comum "Modo rodadas" nos botões | sim |
| Função serverless nova | `api/rogue.js` (8ª de 12 no Hobby) | sim |
