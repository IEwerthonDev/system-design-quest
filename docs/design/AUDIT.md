# AUDIT: Grimório arcano v1 → v2 (skill ui-humanizer)

> Nota de versionamento: este arquivo vive em `docs/design/`. As pastas `shots/` (prints de produção de 2026-12-04) e `audit/` (screens antes/depois da auditoria) citadas abaixo **não foram versionadas** (tamanho); os mockups finais estão em `mockups/` e os scripts em `tools/`.

Data: 2026-12-04. Escopo: `mockups/home.html` (vira Quadro de missões), `canvas.html`, `result.html`, `grimoire.css`, mais a landing nova. Fontes editáveis: `tools/pages/*.html` (o `tools/build.py` injeta o sprite e gera `mockups/*.html`).

Como foi feito:
- Detector: `python3 -I <skill ui-humanizer>/scripts/audit.py docs/design/mockups` → `audit/detector-before.txt` e `audit/detector-after.txt`.
- Revisão renderizada (Playwright + `/usr/bin/google-chrome`) em 1440×900, 768×1024 e 390×844, viewport e página inteira, com contagem de alvos < 44px e rolagem horizontal: `tools/review.cjs`. Screens em `audit/before/` e `audit/after/` (`<página>-<d|t|m>[-full].png`). Lado a lado: `audit/compare-*.png`.
- Snapshot da v1 pra referência de linha: `audit/pages-before-snapshot/` (fontes) e `audit/mockups-before-snapshot/` (gerados). Os `arquivo:linha` abaixo apontam pro snapshot.

Leitura declarada (ver DESIGN §0.5): app = **operar** (Variação baixa, Movimento baixo, Densidade média-alta); landing = **convencer/mostrar** (Variação média-alta, Movimento médio com uma assinatura, Densidade baixa).

## Detector: antes e depois

| Tell | Antes | Depois | O que sobrou e por quê |
|---|---|---|---|
| A1 eyebrow / caixa alta com tracking | 20 | 0 | — |
| A4 serif da moda (Cormorant itálico) | 4 | 0 | — |
| A5 borda lateral pintada | 1 | 0 | — |
| B6 gradiente / glow | 19 | 3 | `canvas.html:59` e `landing.html:32`: a grade do canvas (é o workspace onde se alinha nó, exceção prevista no E6; nítida, sem máscara nem glow). `grimoire.css:133`: hachura do XP ganho agora, codifica dado |
| E6 grade/bolinha decorativa | 1 | 1 | mesma hachura do XP (falso positivo: é `repeating-linear-gradient` de dado) |
| **Total** | **45** | **4** | todos justificados |

Por arquivo, antes: `grimoire.css` 21 · `canvas.html` 13 · `result.html` 6 · `home.html` 5.

## Laudo por severidade (v1)

### Crítico

1. **[crítico] Canvas a 768×1024 quebra.** A barra da sessão não cabe: o Tesouro cai em cima dos sliders, o título vira "E", o banner de incidente fica com 90px e quebra em 3 linhas, e paleta + drawer deixam ~90px de canvas. Screen: `audit/before/canvas-t.png`. **Troca:** até 900px usa o layout mobile (folha + barra de ações); 901–1279 a paleta vira coluna de ícones; até 1100 os painéis recolhem num trilho com rótulo e abrem por cima do canvas só quando pedidos. Depois: `audit/after/canvas-t.png`.
2. **[crítico] Stepper de réplicas com 12×12px no mobile** (alvo de toque medido pelo `review.cjs`, 8 botões). Em `before/canvas-m.png` é ilegível e intocável. **Troca:** no toque o stepper some do nó; réplicas e config vão pro painel Componente (seleção) com alvos de 44px.
3. **[crítico] Rolagem horizontal no veredito (tablet e mobile)** e os cantos dourados soltos no topo da tela. Duas causas: `.g-frame > .g-corners { inset: -1px }` estourava 1px (`mockups-before-snapshot/grimoire.css:74`), e no mobile `.verdict { position: static }` (`pages-before-snapshot/result.html:55`) tirava a referência dos cantos, que iam parar no canto do viewport. Screen: `before/result-m-full.png` (cantos em y=0). **Troca:** `inset: 0` e `.verdict` mobile `position: relative`.

### Alto

4. **[alto] Cinzel em caixa alta em tudo (o clichê do próprio tema).** Display, títulos, abas, rótulos de stat, tipo do nó, rail, tier, empresa: 20 hits do A1 (`grimoire.css:36,88,162,182,189,202,220`; `home.html:17,27,40,42`; `canvas.html:20,22,27,35,61,67,71,84`; `result.html:15,21,46`). Cinzel não tem minúscula, então toda a interface grita no mesmo tom e nada tem hierarquia de verdade. **Troca na raiz:** a fonte de display passa a ser **Grenze Gotisch** (gótica com minúscula, Google Fonts/OFL) e só aparece no wordmark e no h1 de cada tela (e nos h2 da landing). Todo o resto é Alegreya Sans em caixa de frase. Caixa alta só em sigla (SEV-2, RPS, p99).
5. **[alto] Eyebrow em toda seção.** "LABORATÓRIO LIVRE" com fio (`pages-before-snapshot/home.html:106`), empresa "BIT.LY / STRIPE…" acima de cada título de missão (`home.html:128`), "ATO I · FÁCIL", "PRÓXIMO PASSO", "PONTOS FORTES" (`result.html:111,113`), "EXPERIÊNCIA", "TESOURO", "GRIMÓRIO". **Troca:** título que se sustenta sozinho; a empresa vem depois do título, em cinza ("Rate Limiter Stripe"); seções viram heading de verdade ("Próximo passo", "O que funcionou e o que falta"). No Quadro, uma linha "Próxima da trilha · você passou…" que eu tinha posto acima do título também saiu de lá (virou frase abaixo da descrição).
6. **[alto] Grid 3×2 de cards iguais, cada um com 3 botões, "Praticar" principal ×6** (`before/home-d-full.png`). É o B2 e quebra "um botão principal por tela". No mobile o primeiro card só aparece em y≈700 (`before/home-m-full.png`). **Troca:** uma coisa grande (a próxima missão da trilha, com o único botão principal) e o Laboratório quieto ao lado; o resto vira **lista por dificuldade** com progresso no cabeçalho. A linha inteira abre a missão (Praticar), Speedrun é botão fantasma com ícone e Ranking é só ícone com `aria-label`.
7. **[alto] Cantos ornamentados + borda dupla em todo painel.** `.g-frame` tinha borda + bevel interno (`inset 0 0 0 3px` + `inset 0 0 0 4px`) + sombra de 40px (E11) e 4 cantos em todo card, abas e drawer. **Troca:** um tratamento só (preenchimento um degrau acima + fio de 1px); sombra só no que flutua (folha, popover, painel sobreposto); cantos dourados só no que é "único": o veredito (e o pergaminho da missão, fora deste mock).
8. **[alto] Roxo do template.** Botão principal em gradiente `#5b2bb5 → #3d1f73` (`grimoire.css:123`), acento `#a77ff0` (matiz ~262°, vizinho do violet do Tailwind), dois glows radiais roxos no `body` (`:53–54`) e gradiente em todo botão e medidor (`:113,127,128,149,152`). **Troca:** o roxo continua sendo a cor da marca (o dono gosta), mas vai pra ametista (matiz ~285°, `#c493ea`, sem gradiente) e só marca seleção, foco, link e XP. **A ação principal vira pergaminho** (`#ede8f1` sólido com tinta escura), que é a coisa mais visível da tela sem depender de roxo saturado. Fundo sólido, sem glow.
9. **[alto] Nome temático dentro de botão**, contra a regra do dono: "Submeter ao Conclave", botão mobile "Grimório", rótulo "Tesouro" no medidor de custo, aba "Presságios". **Troca:** botão sempre com o rótulo comum ("Submeter", "Componentes", "Custo/mês", "Achados"); o tema fica em título ("Grimório" no topo da paleta, "Quadro de missões", "Veredito dos juízes").
10. **[alto] Cormorant itálico como "lore"** (A4): parágrafo de abertura do Quadro ("Cada sistema é uma masmorra…"), citação do veredito, dica do Mentor. **Troca:** o parágrafo saiu (não dizia nada que a tela não diga); citação e dica em Alegreya normal, com atribuição.
11. **[alto] Veredito empurra o feedback pra baixo.** No mobile, selo + XP + conquista + custo ocupam a primeira tela inteira e as abas cortam "Requisitos/Debate" (`before/result-m.png`). Feedback com listra lateral colorida (A5, `result.html:42`). **Troca:** XP vira `<details>` ("+95 XP · ver a conta") com a barra visível; abas rolam na horizontal; item de feedback = ícone + título + palavra da severidade, sem listra.
12. **[alto] O canvas tinha controles flutuando sobre o desenho** (dock de zoom, Submeter centralizado, banner do incidente) e a simulação longe do desenho (no meio da barra do topo). Ver a seção "Canvas: mudanças de posição" abaixo.

### Médio

13. **[médio] Rótulos de aresta colidindo**: "REQ" + "8.0k/s" sobrepostos, "READ" em cima de "7.2k/s", "k/s" atrás do Load Balancer (`before/canvas-d.png`). **Troca:** uma pílula só por aresta com intenção + RPS ("READ 7.2k/s"), deslocada pela normal da curva; em corda curta (< 120px) só a intenção, RPS no tooltip.
14. **[médio] Nós ilegíveis no mobile** (escala 0,42, texto ~5px, `before/canvas-m.png`). **Troca:** zoom semântico: abaixo de 60% de enquadramento o nó mostra só runa, nome e carga, em tamanho que lê a ~11px.
15. **[médio] Copy:** "Instance Crash" e "Disk Failure" em inglês no meio do PT (o catálogo já tem "Queda de instância", "Falha de disco"), "topologyRole" (nome de campo de código) no feedback, "1 caída", "Req. falhas", "Mão Leve no Tesouro" em Title Case, "Buscar runa…" (nome temático em placeholder). Tudo trocado; ver tabela de copy no DESIGN §D.
16. **[médio] Nome de jogador do mock era "SpiralOut"**, que é um trecho de letra de música de banda (restrição do projeto: nada de letra). Trocado por "Convidado", que de quebra mostra o estado sem login.
17. **[médio] Filtros duplicados**: chips Fácil/Médio/Difícil repetiam os "Atos". Com as dificuldades virando seções, os chips ficaram só "Todas / Não concluídas / Com teto de custo".
18. **[médio] Alvos < 44px no tablet/mobile**: chips de filtro (40), botões de idioma (42), link da marca (30), links soltos "Quadro de missões/Crônicas" (23). **Troca:** `.g-btn--sm` cresce pra 44 em `pointer: coarse` **ou** ≤900px, `.g-link` com 44 de altura pra link fora de frase. Sobra, de propósito: link dentro de frase ("Desfazer") e o título da linha da missão, cuja área de toque é a linha inteira (~60px) via `::after`.

### Nit

19. Fio em gradiente no `.g-title::after` e divisor com losango em gradiente: removidos (não organizavam nada).
20. `transition` em `background` com gradiente não anima; trocado por `background-color`.
21. `color-scheme: dark` faltava no `:root` (controles nativos claros no Windows). Adicionado.

### O que fica de propósito

- **Raridade por categoria** (normal/mágica/rara/única) nas runas: ensina peso operacional e é o coração do tema. Cor + palavra, nunca só cor.
- **Grenze Gotisch** no display: é a voz dark fantasy, mas usada uma vez por tela. Corpo e dado nunca nela.
- **Grade do canvas**: workspace de alinhamento (E6, exceção).
- **Losango nas portas e na linha do tempo**: forma funcional (porta, evento), não enfeite de canto.
- **Selo do veredito com cantos dourados**: o único momento "único" do fluxo.

## Canvas: mudanças de posição (pedido do dono: pensar no fluxo de quem desenha)

Princípio: o que se usa toda hora fica perto do desenho; o que se usa às vezes fica recolhido mas a um clique; nada cobre o canvas sem a pessoa pedir.

| Ferramenta | Antes (v1 / produção) | Depois (v2) | Motivo de uso |
|---|---|---|---|
| Controles da simulação (Simular/Parar, tráfego) | No meio da barra do topo, longe do desenho (prod: canto superior direito, coberto pelo cronômetro, P1) | **Faixa presa embaixo do canvas**, de largura do canvas | Mexer no tráfego e olhar o nó ficar vermelho é uma ação só: o controle fica colado no que ele afeta, e a faixa não cobre nó |
| Leitura de capacidade ("aguenta até X RPS; gargalo: Y") | Só dentro do drawer Métricas | **Na faixa da simulação, ao lado do slider** | É a resposta ao slider; esconder num painel obriga a abrir e fechar a cada ajuste |
| Velocidade | Slider na barra | Botão compacto "1×" na faixa (alterna 1×/2×/5×) | Ajuste raro; slider gastava 130px |
| Leitura/escrita, usuários, SLO (Carga) | Slider na barra + botão Carga no trilho | Botão "Carga 90/10" na faixa, abre popover | Muda uma vez por missão; não merece slider fixo |
| Desfazer / Refazer | Dock flutuando no canto inferior esquerdo do canvas | **Barra do topo, ao lado do título** (desktop, com atalho no tooltip); barra de ações (mobile) | Convenção de editor; tira um bloco flutuante de cima do desenho |
| Zoom / enquadrar | Mesmo dock flutuante | Fim da faixa da simulação ("− 82% + ⤢") | Uso ocasional, perto do canvas, sem cobrir nada |
| Submeter | Botão grande flutuando no centro-baixo do canvas | **Canto direito da barra do topo**, botão principal (pergaminho) | Ação de fim de sessão: lugar fixo e previsível como "Publicar" de editor; parar de ocupar o centro do desenho |
| Problema (enunciado + requisitos) | Aba vertical "PROBLEM" na borda esquerda (prod) / ausente no mock | Botão "Problema" ao lado do título (abre diálogo); no mobile, no menu ⋯ | Consulta ocasional; fica junto do nome da missão, onde se procura |
| Custo/mês (teto) e cronômetro | "Tesouro" em caixa dourada no meio da barra; cronômetro fixo por cima de controle (P1) | Slot de status à direita da barra: medidor "Custo/mês" e, no Speedrun, o cronômetro ao lado | Status que se olha de relance, não se clica; slot fixo, nada `position: fixed` |
| Versões, compartilhar, configurações | Botão Versões + ⋯ | Versões (≥1101px) + ⋯ com Compartilhar, Configurações, Exportar, Ver apresentação | Uso raro |
| Componentes (Grimório) | Coluna esquerda 248px | Igual no desktop; coluna de ícones com tooltip em 901–1279; folha de baixo no mobile ("Componentes" na barra de ações) | É a ferramenta mais usada ao montar; fica onde o olho começa |
| Achados / Métricas / Caos / Mentor / Carga | Trilho vertical de 4 botões + drawer de 360px; Achados (Presságios) era aba do drawer de incidente | **Painel à direita com abas** (Incidente ou Caos · Achados · Métricas · Mentor), recolhível com ✕; ≤1100 vira trilho com rótulo e o painel abre por cima, com sombra | Uma coluna só, com abas, é mais fácil de achar que 4 botões que abrem drawers mutuamente exclusivos; os Achados ganham aba própria com contador porque são o que guia a próxima mudança |
| Incidente em curso | Banner flutuando sobre o topo do canvas, cobrindo nó | **Faixa que empurra o canvas** pra baixo; toque abre a aba Incidente | Alerta importante, mas não pode esconder o nó que está pegando fogo |
| Mobile: ações | Barra com Grimório · ↶ · ↷ · Submeter + trilho de FABs + folha de incidente por cima | **Barra de abas com 5 botões rotulados**: Componentes · Painéis (contador) · Desfazer · Refazer · Submeter; acima dela, a faixa da simulação (Parar + tráfego + leitura de capacidade); painéis só como folha quando pedidos | Some o trilho de FABs (que brigava com a barra, P3); tudo na zona do polegar, com rótulo visível |

Screens: antes/depois lado a lado em `audit/compare-canvas-d.png`, `compare-canvas-t.png`, `compare-canvas-m.png`; folha de painéis aberta no mobile em `mockups/canvas-sheet-mobile.png`.

## Revisão renderizada da v2 (depois)

- **1440×900:** landing com título, apoio, as duas ações e o canvas vivo no primeiro viewport; Quadro com a próxima missão e o início da lista visíveis; canvas sem nada flutuando; veredito com a ação principal acima da dobra. `audit/after/*-d.png`.
- **768×1024:** canvas no layout de toque, desenho inteiro legível (`after/canvas-t.png`); veredito sem rolagem horizontal.
- **390×844:** landing com título + as duas ações na primeira tela; Quadro com a próxima missão e "Praticar" na primeira tela; canvas com zoom semântico e barra de abas; veredito com "Próxima missão" fixa embaixo. Nenhuma página com rolagem horizontal (`review.cjs`).
- **Intensidade:** o app ficou em Variação baixa (alinhado à esquerda, lista, nenhum efeito); a landing tem a única assimetria forte (5/7 com sangria) e a única animação (pacotes + slider). Bate com a leitura.
- **Nit que ficou:** no zoom semântico do mobile, pílulas de aresta encostam em nó em grafos densos. A implementação deve esconder pílulas que colidem com caixa de nó (teste de interseção barato no `edgeLabelAnchors`).

## Acessibilidade

- Contraste: `python3 tools/contrast.py` (tokens v2). Texto: bone 13,7–16,5 · ash 7,7–9,3 · dust 5,4–6,5 · ametista 6,8–8,3. Tinta sobre pergaminho 16,5. Borda de controle (`--g-line-rune`) ≥ 3,4:1. Tudo AA; `--g-line-iron` (1,6) só decorativo.
- Foco: anel duplo (`--g-focus`) em todo controle; nada de `outline: none` sem substituto.
- `prefers-reduced-motion`: sem pacotes (aresta vira tracejado parado), sem transição.
- Controles só de ícone com `aria-label` (Ranking, desfazer, zoom, enquadrar, ⋯); leitura de capacidade e resultado do slider da landing em `aria-live="polite"`; landing com `figure` rotulada.
- Alvos: todos ≥44px no mobile, exceto link dentro de frase (isento) e títulos de linha cuja área de toque é a linha.
