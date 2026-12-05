# Efeitos visuais (VFX): catálogo e arquitetura

Status: **proposta · 2026-12-05**. Jogo: **Systems Grimoire** (marca em `MARCA.md`). Nada disto está no app. Protótipo: `mockups/vfx/vfx.html` (abre direto no navegador, sem build; §7). Lê junto com `DESIGN.md` (§A.6 movimento), `CANVAS-V2.md` e `.specs/features/roguelike/` (modo **Ultimato**).

> Lendo isto como: **camada de efeitos de um jogo educativo de system design**, linguagem **Grimório arcano**. O efeito existe pra fazer o estado do sistema ser **sentido**, nunca pra ser o único jeito de saber o estado. Todo efeito tem uma versão de movimento reduzido e nenhum depende de pós-processamento.

---

## 0. O que existe hoje (base medida no código)

| Peça | Onde | O que faz |
| ---- | ---- | --------- |
| Cartões de nó | `client/src/blueprint/node-card.ts` | DOM. `setPressure('warn' \| 'hot')`, `setChaos(...)`, `data-cursed`. Sem animação de entrada. |
| Arestas | `client/src/blueprint/svg-edges.ts` | SVG, Bezier cúbica. Simulando: um `<circle r=4>` por aresta andando por `requestAnimationFrame`. Movimento reduzido: sem pacote, traço tracejado parado. |
| Mundo | `.sdq-blueprint-world` | `transform` de pan/zoom em um `div` de 4000×3000. |
| Three.js | `client/src/scene/*` (`flow-edge.frag`, `canvas-renderer.ts`) | Herança do canvas 3D; hoje só o `component-lab.html` usa. O shader de pulso da aresta é reaproveitável. |
| Som | `client/src/audio/sound.ts` | WebAudio sintetizado (`place`, `connect`, `submit`), respeita `soundEnabled`. Sem arquivos. |

Ou seja: **o canvas jogável não é WebGL**. A proposta abaixo põe uma camada WebGL transparente **por cima** do mundo DOM, sincronizada com o pan/zoom, só para partículas. Cartão, aresta e HUD continuam DOM/SVG; efeito em cartão é CSS. Isso evita reescrever o canvas e mantém o teste por DOM (`__GAME_STATE__`) funcionando.

---

## 1. Regras (valem para todos os efeitos)

1. **Efeito reforça, não informa sozinho.** Todo efeito vem junto do texto ou da marca que já diz o estado: bandeira "Gargalo · 96%", linha de status do HUD (`aria-live="polite"`), número no medidor. Se o efeito for desligado, nada se perde. Teste: com `quality=off` a tela tem a mesma informação.
2. **Cor nunca sozinha** (DESIGN §A.1.4). Calor do nó = cor + % + palavra; maldição = tracejado + selo com grau + nome.
3. **Fotossensibilidade.** Nenhum flash repete mais de 1 vez por segundo (o limite WCAG 2.3.1 é 3/s; ficamos bem abaixo). Flash que cobre mais de 10% da área do canvas: no máximo 1 por efeito, opacidade de pico ≤ 0,55, nunca vermelho saturado (vermelho usa vinheta escura, não clarão). Tremor do nó é deslocamento ≤ 2 px, nunca piscar.
4. **Movimento reduzido** (`prefers-reduced-motion: reduce` **ou** a opção "Reduzir movimento" nas Configurações): cada efeito tem a coluna "Reduzido" abaixo. Regra geral: sem partícula, sem deslocamento, sem rotação; troca de estado em ≤ 150 ms de opacidade; marcas persistentes (rachadura, selo, tracejado) aparecem já prontas.
5. **Só `transform` e `opacity` no DOM** (e `stroke-dashoffset` em SVG). `filter` só no efeito de derrota, uma vez. Nunca animar `box-shadow`, `width`, `top/left`.
6. **Orçamento** (§4): partículas por nível de qualidade, um único `requestAnimationFrame`, pausa fora da tela e em aba oculta, sem bloom nem pós-processamento.
7. **Movimento é dado.** Pacote, calor, fila e queda vêm da simulação (`evaluateSimulation`/onda do Ultimato), nunca de número fixo. Os efeitos de celebração (onda limpa, vitória, conquista) são os únicos "de enfeite", e são curtos.
8. **Ritmo.** Entrada com `--g-ease` `cubic-bezier(.22,1,.36,1)` (sai rápido, assenta devagar); saída com `cubic-bezier(.55,0,1,.45)` (ease-in) e mais curta que a entrada. Sem elástico em UI; o único "assentar" com leve sobra é o carimbo do selo (vitória), que é marca do jogo.

### Tokens de movimento (novos, em `theme/global.css`)

| Token | Valor | Uso |
| ----- | ----- | --- |
| `--fx-quick` | 160ms | pulso de porta, troca de estado reduzida |
| `--fx-base` | 320ms | entrada de cartão, fio de mana |
| `--fx-slow` | 700ms | selo descendo, varredura de luz |
| `--fx-ease-out` | `cubic-bezier(.22,1,.36,1)` | entradas (= `--g-ease`) |
| `--fx-ease-in` | `cubic-bezier(.55,0,1,.45)` | saídas, queda do selo |
| `--fx-ease-stamp` | `cubic-bezier(.34,1.4,.64,1)` | só carimbo (vitória, selo assentando) |

Paleta dos efeitos = tokens existentes: luz arcana `--g-arcane` / `--g-arcane-hi` (invocação, mana, XP), raridade `--g-normal/magic/rare/unique` (cor da runa invocada), `--g-warn`/`--g-hot` (calor, falha), `--g-unique` + `--g-rare` (ouro: onda limpa, vitória), `--g-dust` (fumaça, cinza). Nada de cor nova.

---

## 2. Catálogo de eventos

Legenda das camadas: **GL** = partículas na camada WebGL sobreposta · **CSS** = classe/variável no cartão ou HUD · **SVG** = arestas e traços (runa, rachadura, selo) · **WA** = Web Animations API em elemento DOM temporário.
Custo: **B** baixo (só CSS/SVG), **M** médio (≤ 80 partículas ou ≤ 12 elementos temporários), **A** alto (> 80 partículas ou `filter`). Som: só ideia, sintetizado no WebAudio (`sound.ts`), sem arquivo de terceiros.

### 2.1 Canvas (todos os modos)

#### Invocação · `node.summoned`
Arrastar uma runa do Grimório e soltar no canvas (ou `Enter` na busca, toque na paleta). Enquanto arrasta, o fantasma da runa (a detalhada, `#rv2-<tipo>-d`, a mesma do Grimório) segue o ponteiro e o ponto de soltura mostra o anel externo parado a 30% (prévia de onde o nó nasce).

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Círculo | 0–360 ms, ease-out | Anel externo no desenho do **selo** da marca (`marca/selo.svg`: anel de ouro com as runas do selo e o losango no topo) se desenha num sentido e, por dentro, a **moldura da escola** da runa detalhada (círculo cliente, hexágono borda, losango tráfego, quadrado de cantos recortados computação, gema dados…, de `marca/runas-v2/detalhada/`) se desenha no outro (`stroke-dashoffset`); cor = raridade do componente | SVG |
| Clarão | 300–460 ms | Um único clarão radial no centro do círculo, pico 0,5, raio ≈ 1,4× o cartão (área bem abaixo de 10% do canvas) | GL |
| Materializa | 340–640 ms, ease-out | Cartão entra com `opacity 0→1`, `scale .94→1` e `clip-path: inset()` abrindo do centro; a runa v2 simples do soquete (`#rv2-<tipo>`, nó aceso em `--rune-node`) acende por último (+80 ms) | CSS/WA |
| Faíscas | 340–900 ms | 18–24 faíscas na cor da raridade sobem e somem | GL |
| Assenta | 640–900 ms | O círculo encolhe até o soquete e some | SVG |

- **Duração total:** 900 ms. Não bloqueia: o nó é selecionável desde o frame 0 (o efeito é só visual).
- **Reduzido:** cartão aparece com fade de 150 ms; o círculo aparece parado por 400 ms e some. Sem faísca, sem clarão.
- **Som:** "thrum" grave curto (seno 110 Hz, 180 ms) + nota clara afinada pela raridade (normal 523 Hz, mágica 659, rara 784, única 880). Substitui o `place` atual.
- **Custo:** M (24 partículas, 1 SVG temporário). **Fallback sem WebGL:** faíscas em Canvas 2D; sem canvas, só CSS.
- **Rajada:** colar 10 nós de uma vez (importar, restaurar versão) não invoca 10 vezes: o diretor agrupa e faz só o materializa, com 40 ms de defasagem entre cartões (máx. 400 ms no total).

#### Conexão criada · `edge.created`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Fio de mana | 0–380 ms, ease-out | A aresta se desenha da porta de saída à de entrada (`stroke-dashoffset`), com uma cabeça brilhante e rastro de 10–14 centelhas | SVG + GL |
| Chegada | 380–620 ms | A porta de entrada pulsa (`scale 1→1.8`, opacidade 1→0) e o cartão destino dá um "toque" de 2 px na direção do fio | CSS |

- **Reduzido:** a aresta aparece inteira; a porta fica com contorno arcano por 200 ms.
- **Som:** glissando curto 520→780 Hz (120 ms). Substitui o `connect` atual.
- **Custo:** B/M (14 partículas). Conexão recusada (intenção inválida) não ganha efeito: o popover de intenção já explica.

#### Simulação iniciando · `sim.started` e pacotes fluindo · `sim.tick`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Ignição | 0–700 ms | Um anel de luz parte dos nós de cliente e corre pela grade do canvas; cada aresta acende na ordem da topologia (BFS a partir dos clientes, 60 ms por salto) | GL + SVG |
| Fluxo | contínuo | Pacotes = partículas que andam pela Bezier de cada aresta. Quantidade ∝ `log10(rps da aresta)` (1 a 6 por aresta), velocidade ∝ 1/latência do salto, cor: `--g-arcane-hi` (sucesso), `--g-hot` (erro/429), proporção = taxa de erro da aresta | GL |
| Erro | por pacote | Pacote de erro termina num "puf" de 3 partículas no nó que recusou | GL |

- **Reduzido:** sem anel nem pacote; a aresta ativa vira tracejado parado (regra AD-047 que já existe), com o rótulo de tráfego visível.
- **Som:** opcional e desligado por padrão: zumbido baixo (ruído rosa filtrado a 200 Hz, volume 0,02) cuja altura sobe com o RPS total.
- **Custo:** M. É o efeito contínuo, então tem o teto mais duro: no nível baixo, 2 pacotes por aresta e no máximo 120 no total; acima disso, o pacote "pesa" mais (tamanho maior) em vez de existirem mais pacotes.
- Substitui os `<circle>` do `svg-edges.ts` (hoje 1 por aresta, sempre na mesma cor): o pacote passa a dizer erro e volume.

#### Gargalo · `node.heat` (utilização) e `node.queue`
Estado contínuo, com histerese pra não piscar: entra em "quente" a 90% e sai a 85%; entra em "aviso" a 70% e sai a 65%.

| Nível | Utilização | Efeito | Camada |
| ----- | ---------- | ------ | ------ |
| Morno | 70–90% | Barra de carga muda para `--g-warn`; brasas raras (1 a cada 600 ms) sobem do pé do cartão; `--heat` (0–1) esquenta o fundo do cartão de baixo pra cima (até 14% de `--g-warn`) | CSS + GL |
| Quente | 90–100% | Contorno vermelho (já existe) + **rachaduras** SVG desenhadas a partir das bordas (geradas pela semente do `nodeId`, sempre as mesmas pro mesmo nó) + fumaça (partículas cinza, mistura normal, sobem 40 px em 1,6 s) | SVG + GL |
| Saturado | ≥ 100% | Mais rachaduras, fumaça mais densa e **tremor em rajadas**: deslocamento de 1,5 px, 4 ciclos em 240 ms, a cada 2,4 s (nunca contínuo) | CSS |
| Fila | `queueDepth > 0` | Pilha de "pedidos esperando" (losangos de 6 px) na porta de entrada, até 8 visíveis + contador "fila 340" em mono; cada losango novo entra com 120 ms | CSS |

- O texto que já existe continua mandando: bandeira "Gargalo · 96%", barra com %, linha de status do HUD ("gargalo: App Server (96%)").
- **Reduzido:** cor, % e rachaduras aparecem prontas (sem desenhar); sem fumaça, brasa ou tremor; a fila mostra o contador e os losangos parados.
- **Som:** nenhum contínuo. Ao entrar em "quente": estalo seco (ruído filtrado 2 kHz, 60 ms), no máximo 1 a cada 3 s pra todo o canvas.
- **Custo:** M por nó quente; o diretor limita a fumaça aos **3 nós mais quentes** e o tremor ao **mais quente**.

#### Queda de nó · `node.down` (falha, Desastre, golpe de maldição)

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Estalo | 0–120 ms | O cartão contrai (`scale .97`) e as rachaduras completam de uma vez | CSS + SVG |
| Estilhaço | 120–820 ms, ease-in | O cartão é substituído por 10–14 cacos (clones com `clip-path: polygon`, Voronoi da semente do nó) que voam pra fora, giram ±40° e caem 60–140 px sumindo; 30 partículas de poeira | WA + GL |
| Apagão | 500–900 ms | No lugar, o cartão volta como **casca**: fundo `--g-abyss`, 40% de opacidade, borda tracejada, runa apagada, bandeira "Caído · Queda de instância" | CSS |
| Desvio | 700–1300 ms | Arestas que entram no nó caído viram tracejado cinza sem pacote; o caminho alternativo (réplica irmã, outra zona) acende com um fio de mana correndo e os pacotes passam a ir por ele | SVG + GL |

- **Recuperação** (`node.recovered`): a casca acende de baixo pra cima em 400 ms e as arestas voltam; sem estilhaço reverso.
- **Reduzido:** troca direta pra casca (150 ms) e o caminho alternativo aparece já destacado por 1 s.
- **Som:** vidro grave (ruído com passa-banda 1,2 kHz caindo pra 300 Hz em 400 ms) + "desligar" (seno 220→80 Hz).
- **Custo:** A por 1 s (14 elementos + 30 partículas). Duas quedas no mesmo frame (falha de zona): a segunda espera 120 ms; a partir da terceira, só casca.

### 2.2 Ultimato (modo roguelike)

#### Maldição chegando · `rogue.curse.applied`
Ao confirmar a carta na Encruzilhada e voltar ao canvas.

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Selo nasce | 0–200 ms | O chip da maldição surge na fileira do HUD; dele sai o **selo** (disco SVG com o glifo da família e o grau em numeral romano) | CSS + SVG |
| Desce | 200–850 ms, ease-in | O selo desce em arco até o canto do nó-âncora, girando 90° | WA |
| Impacto | 850–1100 ms | Anel escuro de brasas (`--g-hot` a 40%) se abre no chão do nó; o cartão afunda 3 px e volta | GL + CSS |
| Marca | 1100–1400 ms | O selo encolhe pra um emblema de 22 px preso no canto do cartão; o tracejado vermelho de `data-cursed` se desenha em volta | SVG |

- Maldição **global** (sem alvo): o selo não desce; o chip pulsa uma vez e uma vinheta escura passa pela borda do canvas em 600 ms.
- **Reduzido:** chip e marca aparecem prontos; o tracejado já desenhado.
- **Som:** gongo grave (dois senos 98 + 147 Hz, decaimento 1,2 s) + "corrente" (3 cliques de ruído metálico).
- **Custo:** M.

#### Onda chegando · `rogue.wave.started`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Faixa | 0–300 ms | A faixa da onda entra no slot do incidente ("Onda 4 · 3.050 RPS · 60 s") e a linha do tempo começa a encher (6 s reais) | CSS |
| Horda | 0–1200 ms | Um enxame de partículas vermelho-ametista entra pela borda esquerda do canvas, converge nos nós de cliente e se espalha pelas arestas; a densidade de pacotes sobe de 1× a 3× em 1,2 s e assenta no valor real | GL |
| Pressão | 0–800 ms | Vinheta escura (não vermelha) nas bordas do canvas, uma vez | CSS |

- **Reduzido:** faixa e linha do tempo aparecem; sem horda (a onda pula pro resultado, como o design do roguelike já define).
- **Som:** tambor grave (seno 60 Hz com envelope rápido) 3 vezes, acelerando.
- **Custo:** A por 1,2 s (até 160 partículas no alto, 60 no baixo).

#### Onda limpa · `rogue.wave.cleared`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Onda de luz | 0–900 ms, ease-out | Uma faixa de luz (`--g-arcane-hi` a 18%) varre o canvas da esquerda pra direita; ao passar por cada nó, as rachaduras dele somem | CSS |
| Ouro | 300–1800 ms | 8 partículas douradas sobem de cada nó (teto 60), giram devagar e somem | GL |
| Placar | 400–1200 ms | Banner "Onda limpa" + espólio contando até o valor (`+620`) + "+5 Integridade" com o medidor enchendo | CSS |

- **Reduzido:** banner e números finais direto, sem varredura nem ouro.
- **Som:** acorde maior arpejado (523, 659, 784 Hz, 70 ms entre notas).
- **Custo:** M.

#### Onda ferida · `rogue.wave.wounded`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Golpe | 0–600 ms | Vinheta escura com borda `--g-hot` a 35%, uma vez (sem clarão) | CSS |
| Integridade | 100–700 ms | O pedaço perdido do medidor se solta, cai 12 px e some; o número desce contando; "−15" sobe do medidor em mono | WA |
| Culpado | 300–900 ms | O nó que mais contribuiu (gargalo da onda) ganha uma rachadura nova que fica até a próxima onda limpa | SVG |

- **Reduzido:** medidor e número no valor final; rachadura já desenhada.
- **Som:** golpe abafado (ruído passa-baixa 400 Hz, 200 ms) + nota menor descendo.
- **Custo:** B.

#### Derrota · `rogue.run.broken`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Esfria | 0–1200 ms | O mundo perde cor (`filter: grayscale(1) brightness(.55)`, uma vez); pacotes param onde estão e caem | CSS + GL |
| Selo quebra | 600–1500 ms | O selo da corrida (`marca/selo-mono.svg` em `--g-dust`) aparece e racha em duas metades que se afastam 8 px e inclinam ±6° | SVG |
| Cinza | 800–3000 ms | Cinzas (partículas `--g-dust`, mistura normal) caem devagar | GL |
| Texto | 900 ms | "Corrida quebrada" (display) + "Você fica com 25% do espólio: 1.240" | CSS |

- **Reduzido:** mundo cinza e selo quebrado direto, texto junto.
- **Som:** sino grave desafinado (dois senos 110 e 116 Hz, batimento) por 2 s.
- **Custo:** A (o `filter` no mundo inteiro); só acontece uma vez por corrida.

#### Vitória · `rogue.run.victory`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Carimbo | 0–420 ms, `--fx-ease-stamp` | O selo da marca (`marca/selo.svg`) dentro de `g-frame--gold` desce de `scale 1.4` a 1 com leve sobra e assenta; os cinco nós acesos do selo acendem por último, um depois do outro | WA |
| Clarão | 300–500 ms | Um clarão dourado atrás do selo, pico 0,45 (o único da sequência) | GL |
| Raios | 400 ms → | Raios dourados giram atrás do selo, 1 volta em 24 s (parado no reduzido) | CSS |
| Chuva | 400–3400 ms | Explosão de 80 partículas douradas + chuva lenta de 40 | GL |
| Placar | 500–1300 ms | "Vitória" + espólio × 1,5 contando | CSS |

- **Reduzido:** selo, texto e número finais, sem raios girando nem partículas.
- **Som:** fanfarra curta sintetizada (quinta + oitava, 3 notas).
- **Custo:** A por 3 s.

#### Encruzilhada aparecendo · `rogue.crossroads.opened`
É uma tela própria (design §11.1), então o efeito é a **transição** pra ela.

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Escurece | 0–350 ms | O canvas escurece a 80% e desfoca de leve (só no nível alto; senão só escurece) | CSS |
| Cartas | 200–900 ms | As 3 cartas saem do centro de baixo como um baralho sendo dado, 90 ms entre elas, viram (`rotateY 180°→0`) e assentam | WA |
| Raridade | 700–1100 ms | A borda de cada carta acende na cor da raridade, correndo em volta (`stroke-dashoffset`) | SVG |

- **Reduzido:** fade de 150 ms pra tela com as cartas no lugar.
- **Som:** três "cartas" (ruído curto filtrado) + nota suspensa.
- **Custo:** M (desfoque só no nível alto).

#### Relíquia da maldição · `rogue.relic.gained`
A carta da Encruzilhada traz maldição **e** relíquia. Depois do impacto do selo (acima), a relíquia sai da carta como um orbe dourado pequeno que voa ao slot de relíquias do HUD (500 ms, ease-out) e encaixa com um anel que se abre uma vez. Mesmo código do orbe da Bênção, cor `--g-unique`. **Reduzido:** ícone aparece no slot. **Custo:** B.

#### Oferta de Bênção · `rogue.boon.offered`
Rodada sem Encruzilhada em que a semente sorteia uma Bênção (roguelike §13). É respiro, então a entrada é mais leve que a da Encruzilhada.

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Escurece | 0–250 ms | Canvas escurece a 55% (sem desfoque) | CSS |
| Cartas | 150–700 ms | Até 3 cartas sobem de baixo, 70 ms entre elas, sem virar (Bênção não é aposta, não tem verso) | WA |
| Raridade | 500–800 ms | O círculo fino em volta do glifo se desenha na cor da raridade (comum `--g-normal`, rara `--g-rare`, lendária `--g-unique`) | SVG |

- **Reduzido:** fade de 150 ms com as cartas no lugar. **Som:** nota suspensa clara. **Custo:** B.
- "Seguir sem bênção" fecha com o mesmo fade de saída e o `+10 × r` aparece no Espólio contando.

#### Bênção escolhida · `rogue.boon.chosen`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Escolha | 0–200 ms | A carta escolhida sobe 12 px e cresce 4%; as outras descem e somem (`opacity → 0`, 250 ms, ease-in) | WA |
| Orbe | 250–850 ms | O glifo vira um orbe na cor da raridade que voa em arco até o slot de Bênçãos do HUD, com rastro de centelhas | GL + WA |
| Encaixe | 850–1100 ms | O slot recebe o glifo com um anel que se abre uma vez e o rótulo "2 ondas" | CSS |

- **Reduzido:** a carta escolhida fica marcada, as outras somem, e o glifo aparece no slot.
- **Som:** nota que sobe (440→880 Hz em 500 ms) + "clique" de encaixe.
- **Custo:** M (rastro de até 30 centelhas).
- Bênção que acaba (fim das N ondas): o glifo do slot apaga em 300 ms e o rótulo vira "acabou" por 2 s. Sem partícula.

### 2.3 Progresso

#### Meta de missão cumprida · `mission.goal.met` e objetivo · `mission.objective.met`
Missões v2 (`MISSOES-V2.md` §5.2). Toca só na primeira vez que a meta fecha em cada tentativa; meta que reabre desmarca em silêncio.

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Check | 0–300 ms, ease-out | O check da meta se desenha (`stroke-dashoffset`); 6 centelhas arcanas saem dele | SVG + GL |
| Troca | 300–500 ms | O cartão da meta atual fecha e o da próxima abre (200 ms); o contador "3/5" vira "4/5" como odômetro | CSS |
| Aviso | 0–2.500 ms | Faixa no topo do palco: "Meta cumprida · Lembrar o que é lido · Próxima: Aguentar o pico" | CSS |
| Nó da meta | 100–700 ms | Se a meta aponta um nó (o Cache que foi posto), um anel arcano fino se abre uma vez em volta dele | SVG |

- **Objetivo cumprido** (todas as metas): o aviso vira "Pronto para Submeter" e o botão Submeter ganha um brilho único de 600 ms.
- **Reduzido:** check e contador no estado final, sem centelha nem anel; o aviso fica 4 s.
- **Leitor de tela:** `aria-live="polite"`: "Meta 4 de 5 cumprida: Lembrar o que é lido. Próxima: Aguentar o pico."
- **Som:** o do selo uma oitava acima, curto e baixo. **Custo:** B.

#### XP e subida de nível · `progress.xp`, `progress.levelup`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| XP | 0–800 ms, ease-out | A barra enche com uma cabeça brilhante correndo na frente; o número conta | CSS + GL |
| Nível | 800–1400 ms | Ao passar do limite: brilho único de 600 ms (DESIGN §A.6), anel se abre do número do nível e o número troca como odômetro (antigo sobe e sai, novo entra) | CSS |
| Sobra | 1400–1900 ms | A barra recomeça do zero e enche a sobra | CSS |

- **Reduzido:** números e barra no valor final; texto "Nível 7" anunciado pela região viva. Nada de brilho (regra já escrita no DESIGN).
- **Som:** arpejo ascendente de 4 notas.
- **Custo:** B.

#### Conquista · `progress.achievement`

| Fase | Tempo | O que acontece | Camada |
| ---- | ----- | -------------- | ------ |
| Aviso | 0–320 ms | O aviso entra no canto do canvas pelo topo (nunca no centro), com a insígnia | CSS |
| Runa | 200–800 ms | A runa da insígnia se desenha (`stroke-dashoffset`), depois preenche; 6 centelhas | SVG + GL |
| Fica | 4 s | Fica 4 s (pausa com foco ou mouse em cima), sai em 200 ms ease-in | CSS |

- O aviso tem `role="status"` e o texto completo ("Conquista: Sacou a tempo · +40 XP").
- **Reduzido:** aviso aparece e some sem deslocamento; runa já pronta.
- **Som:** sino claro (seno 1.318 Hz com decaimento 600 ms).
- **Custo:** B.

---

## 3. Arquitetura proposta

```
client/src/fx/
  fx-events.ts           tipos dos eventos de domínio (FxEvent) – só dados, sem DOM
  fx-bus.ts              emissor tipado; publish/subscribe síncrono
  effects-director.ts    assina o bus, escolhe receita, aplica orçamento, dono do rAF
  recipes/               uma receita por evento: summon.ts, edge-mana.ts, heat.ts, shatter.ts, curse-seal.ts …
  layers/
    gl-overlay.ts        Three.js: WebGLRenderer transparente + OrthographicCamera em coordenadas do mundo
    canvas2d-overlay.ts  fallback sem WebGL, mesma interface
    dom-fx.ts            aplica classe / CSS var / WAAPI em cartão, aresta, HUD
  particles/
    particle-pool.ts     arrays tipados de tamanho fixo, zero alocação por frame
    particle.vert/.frag  ponto suave com núcleo; cor e alfa por atributo
  adapters/
    simulation-fx.ts     compara snapshots da simulação e emite node.heat/queue/down com histerese
    rogue-fx.ts          traduz transições do RunState em eventos rogue.*
    mission-fx.ts        traduz a reavaliação das metas (missões v2) em mission.*
    progress-fx.ts       traduz ProgressEvent em xp/levelup/achievement
  quality.ts             nível alto/médio/baixo/desligado
  fx-sound.ts            sons sintetizados (estende audio/sound.ts)
```

### 3.1 Eventos de domínio, sem acoplar ao motor

O motor (`libs/shared`: simulação, onda, progresso) **não sabe que efeitos existem**. Quem publica são os adaptadores da camada de aplicação do client, que já observam o estado:

- `BlueprintCanvas` publica `node.summoned` e `edge.created` depois que o comando entra no histórico (desfazer **não** invoca; refazer usa o materializa curto).
- `simulation-fx.ts` recebe o mesmo resultado que hoje alimenta `refreshPressures()` e calcula diferenças: cruzou 70/90% → `node.heat`; disponibilidade do nó 0 → `node.down`; `queueDepth` mudou → `node.queue`. A histerese mora aqui, não no diretor.
- `rogue-fx.ts` observa transições do `RunState` (`round`, `status`, `curses`, `result`).

```ts
type FxEvent =
  | { kind: 'node.summoned'; nodeId: string; rarity: Rarity; batch?: number }
  | { kind: 'edge.created'; edgeId: string; from: string; to: string }
  | { kind: 'sim.started' }
  | { kind: 'sim.tick'; edges: EdgeFlow[]; nodes: NodeLoad[] }
  | { kind: 'node.heat'; nodeId: string; level: 'cool' | 'warm' | 'hot' | 'saturated'; utilization: number }
  | { kind: 'node.queue'; nodeId: string; depth: number }
  | { kind: 'node.down'; nodeId: string; cause: string; reroute: string[] }
  | { kind: 'node.recovered'; nodeId: string }
  | { kind: 'rogue.curse.applied'; curseId: string; tier: 1 | 2 | 3; target: string | null }
  | { kind: 'rogue.wave.started'; round: number; rps: number }
  | { kind: 'rogue.wave.cleared'; spoils: number; integrity: number }
  | { kind: 'rogue.wave.wounded'; damage: number; culprit: string | null }
  | { kind: 'rogue.run.broken' | 'rogue.run.victory'; score: number }
  | { kind: 'rogue.crossroads.opened' }
  | { kind: 'rogue.relic.gained'; relicId: string }
  | { kind: 'rogue.boon.offered'; boonIds: string[] }
  | { kind: 'rogue.boon.chosen'; boonId: string; rarity: BoonRarity; waves: number | null }
  | { kind: 'rogue.boon.expired'; boonId: string }
  | { kind: 'mission.goal.met'; goalIndex: number; total: number; nodeId: string | null }
  | { kind: 'mission.objective.met' }
  | { kind: 'progress.xp'; from: number; to: number; levelUp: number | null }
  | { kind: 'progress.achievement'; id: string };
```

### 3.2 EffectsDirector

- **Um rAF só** para tudo (partículas, receitas com tempo). Liga quando há efeito ativo ou simulação rodando; desliga quando não há nada (nada de loop ocioso).
- **Pausa** com `document.visibilityState === 'hidden'` e com `IntersectionObserver` no canvas (painel cobrindo no mobile, aba Diagrama aberta). Ao voltar, receitas com tempo pulam pro estado final em vez de tocar atrasadas.
- **Relógio injetável** (`now()`), como o `IncidentClock`: testes avançam o tempo à mão (AGENTS: sem sleep).
- **Prioridade e coalescência:** cada receita tem prioridade (fim de corrida > queda > maldição > onda > invocação > calor) e uma chave de coalescência (`node.heat:<id>` substitui o anterior; 10 `node.summoned` no mesmo frame viram um lote). No máximo 4 receitas "grandes" (custo A) vivas; a 5ª entra na versão reduzida.
- **Movimento reduzido** é decidido aqui, uma vez: o diretor chama `recipe.reduced(...)` em vez de `recipe.play(...)`. As receitas nunca leem `matchMedia`.
- **Estado de teste:** `__GAME_STATE__.fx = { quality, reduced, active: ['summon:n3'], last: 'node.down:n2' }` pra Playwright/Vitest verificarem que o evento certo disparou sem olhar pixel.

### 3.3 Camada GL sobreposta

- `<canvas>` irmão do `.sdq-blueprint-world`, `position:absolute; inset:0; pointer-events:none`.
- `OrthographicCamera` ajustada a cada mudança de pan/zoom (`onViewChange` já existe): as partículas usam **coordenadas do mundo**, então seguem o desenho sem conta extra.
- `WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' })`, `setPixelRatio(min(devicePixelRatio, 1.5))` (1 no nível baixo).
- Dois `THREE.Points`: **luz** (mistura aditiva: faísca, pacote, ouro, mana) e **matéria** (mistura normal: fumaça, cinza, poeira). Shader de 15 linhas: tamanho por atributo, disco suave com núcleo (`smoothstep`), sem textura.
- Partículas que seguem aresta guardam `edgeIndex` + `u` e a posição sai da Bezier na CPU (as curvas já estão em `edgeCurveControls`).
- Sem `EffectComposer`, sem bloom: o "brilho" é a soma aditiva de pontos com núcleo claro.
- Contexto perdido (`webglcontextlost`): cai pro Canvas 2D sem recarregar.

### 3.4 Pool de partículas

- `Float32Array` de tamanho fixo por atributo (posição, velocidade, vida, cor, tamanho, alfa) + `drawRange` com as vivas compactadas no começo. Spawn acima do teto descarta a mais velha da mesma receita, nunca aloca.
- Tetos por nível: alto 1.200 · médio 600 · baixo 250 · desligado 0. Pacotes de simulação têm cota própria (40% do teto).

### 3.5 Qualidade

| Nível | Quando | Diferenças |
| ----- | ------ | ---------- |
| alto | desktop, `hardwareConcurrency ≥ 8` | teto 1.200, DPR até 1,5, desfoque na Encruzilhada |
| médio | padrão | teto 600, sem desfoque |
| baixo | `pointer: coarse` ou `deviceMemory ≤ 4` ou `saveData` | teto 250, DPR 1, fumaça só no nó mais quente, sem tremor |
| desligado | sem WebGL e sem 2D, ou escolha do jogador | só CSS de estado (cores, rachaduras paradas) |

Ajuste automático: se o p95 do tempo de frame passar de 20 ms por 2 s seguidos, desce um nível (nunca sobe sozinho na mesma sessão). Configurações ganha "Efeitos: Alto · Médio · Baixo · Desligados" e "Reduzir movimento" (que também liga sozinho com a preferência do sistema).

Meta: **60 fps em celular médio** (referência: Android de 2022 com 4 GB, Chrome) com 8 nós, simulação rodando e um efeito grande ativo; nunca abaixo de 45 fps no nível baixo.

---

## 4. Orçamento mobile (resumo)

- Partículas ≤ 250, DPR 1, sem desfoque, sem `filter` exceto a derrota.
- Fumaça só no nó mais quente; tremor desligado.
- Estilhaço com 8 cacos em vez de 14.
- Pausa quando a folha do componente cobre mais de 60% do canvas.
- Nenhum efeito segura o fio principal mais de 2 ms por frame (medido no DevTools com CPU 4× lento).

---

## 5. Tarefas de implementação

| Id | Tarefa | Pronto quando |
| -- | ------ | ------------- |
| VFX-01 | `fx-events.ts` + `fx-bus.ts` + tokens `--fx-*` em `global.css` | tipos exportados; bus com teste de publish/subscribe/unsubscribe |
| VFX-02 | `EffectsDirector` com relógio injetável, prioridade, coalescência, reduzido, pausa por visibilidade | testes com relógio falso; `__GAME_STATE__.fx` preenchido |
| VFX-03 | `quality.ts` (detecção + rebaixamento por tempo de frame) + opções em Configurações | teste com `matchMedia`/`navigator` falsos |
| VFX-04 | `particle-pool.ts` + `gl-overlay.ts` + `canvas2d-overlay.ts`, sincronizados com `onViewChange` | página de laboratório (`component-lab.html`) mostra partículas presas a um nó durante pan/zoom |
| VFX-05 | Receita invocação + `BlueprintCanvas` publica `node.summoned` (com lote) | e2e: soltar item → `fx.last === 'node.summoned:<id>'`; reduzido → só fade |
| VFX-06 | Receita fio de mana + `edge.created` | idem |
| VFX-07 | Pacotes GL substituem os `<circle>` do `svg-edges.ts` (volume, cor de erro, cota) + ignição | reduzido continua tracejado parado (teste existente segue verde) |
| VFX-08 | `simulation-fx.ts` (histerese) + receita calor/rachadura/fumaça/tremor/fila | teste de histerese 89→91→87→84 emite warm/hot/hot/warm |
| VFX-09 | Receita queda + recuperação + desvio (Desastre e golpe de maldição) | e2e com Desastre "Queda de instância" |
| VFX-10 | Receitas do Ultimato: maldição, onda chegando, limpa, ferida | depende de T-UI do roguelike |
| VFX-11 | Receitas de fim: derrota, vitória | idem |
| VFX-12 | Transição da Encruzilhada, relíquia, oferta e escolha de Bênção | idem; radiogroup e foco não mudam |
| VFX-13 | XP/nível/conquista (`xp-box.ts`, aviso de conquista) | brilho de 600 ms; reduzido → nada |
| VFX-14 | `fx-sound.ts` (sons sintetizados por evento, volume global, respeita `soundEnabled`) | teste com `AudioContextLike` falso (como `sound.test.ts`) |
| VFX-16 | `mission-fx.ts` (adaptador das metas v2) + receita meta cumprida / objetivo | e2e: cumprir meta → `fx.last === 'mission.goal.met:3'`; reabrir não toca de novo |
| VFX-15 | Medição: cena de 8 nós + simulação + efeito grande em celular médio real e no DevTools (CPU 4×) | relatório com fps p50/p95 por nível |

Ordem sugerida: 01 → 02 → 03 → 04 → 07 (pacotes são o efeito que mais aparece) → 05 → 06 → 08 → 09 → 16 → 13 → 14; 10–12 entram com a UI do Ultimato.

---

## 6. Perguntas abertas

| Pergunta | Padrão proposto |
| -------- | --------------- |
| Som ligado por padrão? | Desligado; o primeiro som toca só depois de o jogador ligar em Configurações |
| Efeitos no modo Speedrun? | Médio no máximo e sem celebração entre ações (só invocação curta e pacotes) |
| A landing usa os mesmos efeitos? | Só pacotes e calor (a landing já é o "canvas vivo") |
| Rachadura persiste depois da simulação parar? | Não: some em 400 ms quando a simulação para |

---

## 7. Protótipo (`mockups/vfx/vfx.html`)

Página única, abre direto do disco. Three.js r170 vem de `cdn.jsdelivr.net`; se o import falhar (ou com `?no-webgl`), cai sozinha no Canvas 2D com a mesma interface, e o rótulo do contador diz qual está ativo. Gerada por `tools/vfx/build.py` a partir de `tools/vfx/vfx.src.html` + `tools/vfx/vfx.js`, que embute o sprite das runas v2 (`marca/runas-v2/_sprite.svg`: simples no nó, detalhada no Grimório), as molduras das escolas, as runas do anel do selo e o selo (`selo.svg`, `selo-mono.svg`). O cabeçalho usa `logo-horizontal-compacto.svg` (28 px de altura). Prints e vídeos: `node tools/vfx/shoot.cjs <saída> [prints|videos|tudo] <playwright-core>`.

- **Palco:** HUD do Ultimato (Integridade, Espólio, maldições, relíquia, 2 slots de Bênção, faixa da onda), Grimório com 4 runas que dá pra **arrastar** pro canvas (ou `Enter`), canvas DOM/SVG com a camada Three.js por cima, faixa de missão (meta atual e XP) embaixo. No celular o mundo troca para o layout em coluna.
- **Controles:** um botão por evento do catálogo, "Tocar tudo", "Restaurar canvas", **Reduzir movimento** (começa com a preferência do sistema), **Qualidade** Alto/Médio/Baixo (teto 1.200/600/250 e DPR 1,5/1,25/1), contador de **fps** e de partículas vivas / teto. O laço para quando não há nada vivo ("parado") e pausa fora da tela ou com a aba oculta.
- **Ficha:** cada disparo mostra as fases numa linha do tempo com cursor, a camada de cada fase, custo, versão reduzida, ideia de som e o que acontece sem WebGL.
- **Linha de status** (`role="status"`) repete em texto tudo o que o efeito mostra: o teste da regra 1 é ligar "Reduzir movimento" e ver que nada se perde.
- `window.SGFX.play('<efeito>')` dispara pelo console ou Playwright; `SGFX.S` expõe o estado.

Auditoria ui-humanizer: o detector só aponta B6 (gradiente/brilho), 8 vezes, todas no próprio efeito (grade do canvas, calor do cartão, varredura da onda limpa, raios da vitória, orbes, brilho do nível). Ficam: cada uma marca uma mudança de estado e some quando o estado acaba.
