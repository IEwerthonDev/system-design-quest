# Canvas v2: análise e proposta de layout (fase de aprovação)

Status: **proposta · 2026-12-05**. Nada disto foi implementado no app. Lê junto com `DESIGN.md` (§A tokens, §B.4 canvas), `AUDIT.md` ("Canvas: mudanças de posição") e `.specs/STATE.md` (AD-047, AD-048, AD-054, AD-055).

Mockups: `mockups/canvas-v2/*.html` (um arquivo por estado; o layout desktop/1180/mobile vem das media queries). Fonte editável em `tools/canvas-v2/page.html` + `sessoes.html`, gerados por `python3 docs/design/tools/canvas-v2/build.py`. Os números dos mockups são ilustrativos: no app, todos vêm de `evaluateSimulation` / `findHeadroom`, nunca fixos.

Referências externas: duas ferramentas de canvas de system design estudadas pelo dono (chamadas aqui de **referência A** e **referência B**). Nada delas foi copiado; a seção 8 lista o que adotamos, o que adaptamos e o que rejeitamos.

> Lendo isto como: **tela de jogo (operar) de um jogo educativo de system design para devs júnior/pleno**, linguagem **Grimório arcano** (escuro, uma voz de display, roxo só em seleção/foco/link/XP), em **TypeScript vanilla + CSS injetado**. Variação baixa, Movimento baixo (só pacotes da simulação, que são dado), Densidade alta.

---

## 0. A ideia em uma frase: mundo em cima, mão embaixo

O canvas atual mistura, numa faixa só embaixo, coisas que mudam o **mundo simulado** (tráfego, leitura/escrita, velocidade) com coisas que mexem **no desenho** (zoom, enquadrar) e um texto de dica. A v2 separa por papel:

- **Topo do canvas = HUD do mundo:** o que você está simulando e o que aconteceu (Simular/Parar, RPS editável, Carga, tempo simulado, velocidade, e uma linha de status com a capacidade). É também onde entra o HUD de rodada do futuro modo roguelike. Jogo põe o placar em cima; o olho volta a ele depois de mexer no desenho.
- **Base do canvas = faixa da mão:** ferramentas de edição e navegação (desfazer/refazer, dica contextual, Mapa, zoom, enquadrar, travar). Convenção de editor de diagrama, perto de onde a mão já está.
- **Barra da sessão = identidade e modo:** voltar, título, **abas de modo** (Desenho · Desastre · Diagrama), custo e Submeter. Só o que é da sessão inteira.
- **Esquerda = trilho de painéis** (Missão · Grimório · Versões), um aberto por vez, recolhível.
- **Direita = Inspetor contextual** (Inspetor · Achados · Métricas · Mentor). No modo Desastre vira o catálogo de falhas.

Nada persistente flutua sobre o desenho (AD-048 continua valendo). O minimapa é a única camada sobre o canvas e só aparece quando pedido (botão Mapa ou `M`).

---

## 1. Análise por região (problema atual → proposta → por quê)

Base: print anotado do dono (canvas de produção em `ec93706`, missão Rate Limiter).

### 1.1 Vermelho · Grimório (paleta à esquerda)

**Pergunta:** "o grimório está no melhor local pensando em UI/UX?"

**Resposta curta:** o **lugar** está certo; a **forma** não.

Problemas hoje:
1. Lista corrida de 26 itens em 8 escolas, todas abertas: o que mais se usa nas missões (Cache, SQL DB) fica no fim e pede rolagem.
2. Sem busca. Achar "Rate Limiter" exige saber que ele é da escola Tráfego.
3. Cada item é uma linha de 40px com ícone de 22px: as runas, que são a identidade do jogo, viram um marcador pequeno e todas as linhas têm a mesma cara.
4. Ocupa 248px fixos o tempo todo, inclusive simulando, quando ninguém está adicionando nada. O botão "‹" de recolher não diz o que faz.
5. "Normal", "Mágica", "Rara" ao lado de cada escola explicam raridade, mas não ajudam a escolher componente.

Proposta (mockups `construindo`, `busca`, `vazio`):
- **Continua à esquerda**, agora dentro de um **trilho de painéis** (64px) com Missão · Grimório · Versões. Clicar no ícone ativo recolhe o painel; o trilho fica.
- **Busca no topo** com atalho visível: `/` foca a busca de qualquer lugar do canvas; `Ctrl+K` abre o menu de comandos (adicionar componente, trocar modo, ações). A busca casa nome, tipo e **uso** ("contador", "fila", "429"), e cada resultado mostra a escola embaixo ("CDN · cache na borda"). Setas escolhem, `Enter` adiciona ao lado do nó selecionado, `Esc` limpa.
- **Sugeridos pra esta missão** no topo (vem dos requisitos da missão; no Rate Limiter: Rate Limiter, Cache, API Gateway, Monitoring).
- **Escolas recolhíveis** com contagem ("Tráfego · Mágica · 5"); só a escola em uso abre por padrão.
- **Runas ilustradas:** grade de 2 colunas, soquete de 44px com o glifo de 28px na cor da raridade, nome embaixo. É o "ícone ilustrado" da referência B, mas com a nossa geometria de runa, não ícone de fornecedor de nuvem.
- 1101–1279px: o painel estreita pra 220px; o trilho continua.

Por quê: a leitura de um diagrama corre da esquerda pra direita (cliente → dados), e arrastar da esquerda pro canvas segue essa direção. O que mudava a decisão era o custo de achar, não o lugar. Busca + sugeridos cortam o caminho mais comum (sei o nome, quero o componente) pra 3 teclas; o trilho deixa o painel sair do caminho sem sumir.

### 1.2 Branco · cartão do nó

**Pergunta:** "o item foi criado da melhor forma? botões, título e descrição?"

Problemas hoje:
1. Subtítulo "Cliente · Normal": a segunda palavra é a raridade (meta do jogo), não diz o que o componente faz. Num nó renomeado ("Redis") o tipo some.
2. "– 1 reps +": "reps" é abreviação em inglês e "1 reps" tem concordância errada. O stepper ocupa a linha inteira em todo cartão, selecionado ou não.
3. O botão de configurar usa um ícone de documento: não lê como "configurar".
4. O **× vermelho** fica em todo cartão, sempre visível, colado no stepper e com cor de perigo: é a ação mais destrutiva com o maior destaque, a 8px do "+". Clique errado apaga o nó.
5. Sem simulação, o cartão não mostra nada da configuração; simulando, mostra só uma barra.

Proposta (mockups `construindo`, `simulando`, `caos`):
- **Cabeça:** soquete com a runa (moldura na cor da raridade) · **nome** (editável; "Redis", "Postgres") · linha de **tipo** na cor da raridade ("Cache", "SQL DB", "Tráfego") + réplicas como `×2` em mono. A raridade continua na cor, sem a palavra.
- **Parado:** até 2 tags da configuração que importa ("token bucket", "100/min", "2.000 RPS/réplica").
- **Simulando:** 4 medidas por nó em grade 2×2: **Entrada**, **Saída**, **Sucesso**, **p99**, e a barra de carga com % (e nota curta quando há, ex.: "4% 429", "1 em 5 falha"). É o IN/OUT/SUCCESS/LATENCY da referência B, com rótulo em português e número em mono.
- **Selecionado (desktop):** aparece no pé do cartão o stepper `− ×2 +` e o botão de configurar (engrenagem, com tooltip "Configurar (Enter)"). Não selecionado, o pé some: o cartão fica mais baixo e as arestas respiram.
- **Apagar sai do cartão.** Fica no Inspetor (botão de texto, fim do rodapé), na tecla `Del` e no menu de contexto, sempre com "Desfazer" no aviso.
- Estados: aviso = borda laranja + bandeira "Gargalo · 96%"; quente = borda + contorno vermelho; alvo do desastre = contorno tracejado + bandeira "Alvo do desastre". Cor nunca sozinha (DESIGN §A.1.4).
- Toque: o cartão mostra uma linha só ("3.840/s · p99 42 ms") e a barra; as 4 medidas e o stepper ficam na folha do componente (alvos de 44px).

Por quê: o cartão é lido muitas vezes por minuto e editado poucas. Mostrar o que o nó é e como está vem primeiro; editar aparece quando você escolhe o nó. Tirar o × do cartão é a correção de maior valor: erro destrutivo fácil é o pior tipo de atrito pra quem está aprendendo.

### 1.3 Amarelo · painel direito

**Pergunta:** "os componentes estão pensados na melhor UI/UX?"

Problemas hoje:
1. Seis abas em duas linhas: "Componente" sozinha em cima e Achados/Métricas/Mentor/Carga/Desastre embaixo. Parece dois controles diferentes.
2. **Carga** aparece duas vezes (aba aqui e popover "Carga 80/20" na faixa de baixo), e o slider "80% leitura" é uma terceira cópia.
3. **Desastre** é uma aba, mas injetar falhas é um modo: muda o que o canvas significa (você mira um nó) e o que o painel mostra.
4. Na aba Componente: título e subtítulo repetem "Web Browser / Web Browser"; "Carga no tráfego atual 0%" com o valor colado na borda; **Configurar** e **Apagar componente** do mesmo tamanho, lado a lado, com o vermelho chamando mais atenção que a ação útil.
5. Com nada selecionado, a aba Componente some e o painel pula pra outra aba (AD-055): o conteúdo muda de lugar sem a pessoa pedir.

Proposta (mockups `construindo`, `simulando`, `caos`, `incidente`, `vazio`):
- **Uma linha de abas:** Inspetor · Achados (contador) · Métricas · Mentor, e o botão de recolher (`]`) com rótulo no tooltip. Recolhido, vira trilho de 64px com ícone + rótulo.
- **Inspetor sempre existe.** Com nó selecionado: soquete grande, nome editável (lápis), tipo, uma frase do papel do nó **no desenho** ("Recebe o que o Rate Limiter deixou passar"), réplicas com stepper de 44px e a conta embaixo ("Cada uma atende 2.000 RPS e custa $140/mês"), as configurações principais em linhas rótulo/valor, e simulando um bloco "Agora" com Entrada/Saída/Sucesso/p99. Rodapé: **Configurar tudo** (botão) · Duplicar · e **Apagar** como texto vermelho no canto oposto. Sem nada selecionado: resumo do desenho e o próximo passo da missão.
- Seleção puxa o Inspetor; desmarcar devolve a aba de antes.
- **Carga sai do painel**: mora só no popover do HUD (mockup `carga`), que tem link "Abrir a carga completa no painel" pra quem precisa dos campos avançados.
- **Desastre sai do painel e vira modo** (seção 1.5).
- **Achados** em lista com ícone + título + palavra da severidade + frase com número + "Mostrar no canvas" (centra e seleciona o nó).

Por quê: menos abas e uma linha só tiram a dúvida "isto é uma aba ou outro menu". Remover as cópias de Carga resolve o conflito de três controles pra um valor (AD-045 já diz que existe uma fonte de verdade da carga; a UI deve ter um lugar só pra ela). Inspetor fixo evita conteúdo trocando de lugar sozinho.

### 1.4 Azul · configurações rápidas (faixa inferior)

**Pergunta:** "as configurações rápidas estão pensadas da melhor forma?"

Problemas hoje:
1. Três jeitos de mexer na leitura/escrita na mesma faixa (slider "80% leitura", botão "Carga 80/20" e a aba Carga).
2. Tráfego só por slider de 5 posições: não dá pra digitar 1.000 RPS, que é exatamente a carga do teto da missão.
3. Velocidade como slider com "1x" longe da trilha: ajuste raro ocupando espaço de ajuste frequente, e não diz que é velocidade do **tempo simulado**.
4. "Iniciar" é um botão comum, no mesmo peso de "Carga".
5. A frase de dica ("Ligue os componentes...") ocupa o meio da faixa com o mesmo peso da resposta que importa (capacidade).
6. Zoom e Enquadrar dividem a faixa com a simulação: navegação e mundo misturados.

Proposta (mockups `simulando`, `carga`, `1180-*`):
- A faixa vira **HUD no topo do canvas**, em duas linhas:
  1. **Controles:** [▶ Simular] (vira [■ Parar] vermelho) · **Tráfego de entrada: campo editável em RPS** + slider em escala log (500 → 80.000) · [Carga 90/10 ▾] · à direita **Tempo simulado** (T+04:12, mono) e a velocidade como segmentado **1× 2× 5×**, colado no relógio porque é a velocidade dele.
  2. **Linha de status** (`aria-live="polite"`), sempre inteira: "Perto do limite. Aguenta até **4.160 RPS**; gargalo: **App Server** (96%) · p99 42 ms · 4% recebe 429". Parado: "na carga da missão (1.000 RPS) sobra 4×".
- **Proposta em aberto (decisão do usuário, vem de `MISSOES-V2.md` §M2):** o slider de tráfego passa a ser logarítmico de 100 a **1.000.000 RPS**, com marcas em 1k · 10k · 100k · 1M; o campo numérico continua aceitando o valor exato (ex.: 306.000) e `↑`/`↓` pulam entre as marcas. Motivo: a M2 (feed) roda na escala real do enunciado (300 mil leituras/s) em vez de 1/10. O motor é analítico (custo não cresce com o RPS); o que precisa acompanhar está listado em MISSOES-V2 §M2 (teto de busca do `findHeadroom`, formatação "1M RPS", níveis de `TRAFFIC_TIER_RPS`).
- Popover **Carga**: leitura/escrita, usuários simultâneos (com placeholder "ex.: 50.000" e ajuda "Vazio: o tráfego vem só do RPS acima"), SLO.
- Zoom, enquadrar, travar e Mapa vão pra **faixa da mão** (base). A dica vira texto curto e contextual ali ("Rolar aproxima no cursor · Espaço + arrastar move · F enquadra"; no modo Desastre: "Clique num cartão pra mirar a falha nele").
- 1101–1279px: o slider some (o campo segue; `↑`/`↓` pulam de faixa) e o rótulo "Tempo simulado" vira tooltip.
- Toque: a faixa fica **embaixo** (zona do polegar), com [▶] · campo RPS + slider · desfazer · refazer, e a linha de status embaixo.

Por quê: a pergunta que a pessoa faz ao mexer no tráfego é "aguenta?". A resposta precisa estar colada no controle e inteira, não truncada no meio de outros botões. O campo editável fecha o caso mais comum (testar a carga da missão) e o tempo simulado dá sentido ao 1×/2×/5×. No desktop, topo é mais legível pra o placar; no toque, a distância do polegar pesa mais que a do olho, por isso a faixa desce.

### 1.5 Marrom · barra do topo e ações

**Pergunta:** "os outros botões e ações estão no melhor UI/UX?"

Problemas hoje:
1. Problema, Desfazer e Refazer são botões de texto do mesmo tamanho que a navegação. Refazer desabilitado parece botão quebrado.
2. O meio da barra é vazio.
3. À direita, o medidor de custo carrega um aviso de **capacidade** ("Não aguenta a carga da missão") em vermelho apertado embaixo: custo e capacidade são coisas diferentes no mesmo lugar.
4. Versões é um botão no topo, mas versões são um histórico que se consulta com o desenho do lado.

Proposta:
- **Esquerda:** voltar + título (missão, empresa, dificuldade, modo).
- **Centro: abas de modo** em segmentado, com atalho: **Desenho `1`** · **Desastre `2`** · **Diagrama `3`**.
  - **Desastre** mantém o **canvas visível** e vivo; o painel direito vira o catálogo de falhas em cartões com nome + descrição real do catálogo (`failure-catalog.ts`) e o alvo atual ("Alvo: Redis · Trocar"); clicar num nó troca o alvo. Disponibilidade com **2 casas** perto do SLO ("99,88%" com "SLO 99,90% · 0,02 pp abaixo"). Botão "Simular incidente" no rodapé (AD-054).
  - **Diagrama** troca o canvas por: código Mermaid gerado do desenho (só leitura, Copiar, baixar `.mmd`) e prévia com exportação SVG/PNG.
- **Direita:** medidor **Custo/mês** (só custo; capacidade foi pra linha de status) · `⋯` (Compartilhar, Exportar, Configurações, Atalhos, Ver apresentação) · **Submeter** (pergaminho, ação principal, canto fixo). No Speedrun, o cronômetro entra antes do custo.
- **Desfazer/Refazer** viram ícones na faixa da mão (tooltip com atalho); desabilitado a 45% com `aria-disabled`.
- **Problema** vira o painel **Missão** no trilho; **Versões** vira painel no trilho (lista + "Selar versão atual"; escolher uma abre a comparação).

Por quê: o centro da barra é o lugar mais visto e estava vazio; o modo é a decisão de maior impacto na tela, então ganha o centro. Separar custo de capacidade tira a ambiguidade do vermelho. Desfazer e Refazer são ferramentas de edição: ficam na faixa de edição.

---

## 2. Mapa do novo layout

Desktop ≥1280 (1440×900):
```
┌ barra 52 ────────────────────────────────────────────────────────────────────────────────────┐
│ [←] Rate Limiter    │  [Desenho 1][Desastre 2][Diagrama 3]  │  Custo/mês $1.180/$3.550 ▓▏ [⋯] [Submeter] │
├────┬───────────────┬────────────────────────────────────────────────────┬────────────────────┤
│trilho│ painel 256   │ HUD: [▶ Simular] Tráfego [1.000 RPS]━━○ [Carga 90/10▾]  T+04:12 [1×|2×|5×] │ Inspetor·Achados③·│
│Missão│ Grimório:    │ status: Aguenta até 4.160 RPS; gargalo: App Server · sobra 4×           │ Métricas·Mentor ⟩ │
│Grimó-│ [/ Buscar  ] ├────────────────────────────────────────────────────┤                    │
│rio   │ Sugeridos    │ (faixa do incidente, só durante incidente)          │ Inspetor do nó     │
│Versõ-│ escolas ▸    │                     canvas                          │ réplicas, config,  │
│es ③  │ runas 2 col  │                                    [minimapa: pedido]│ "Agora"            │
│      │              ├────────────────────────────────────────────────────┤                    │
│ ?    │              │ [↶][↷] dica contextual          [Mapa] − 76% + ⤢ trava │ Configurar·Duplicar·Apagar │
└────┴───────────────┴────────────────────────────────────────────────────┴────────────────────┘
  64       256                         ~768 (flex)                                 352
```
1101–1279 (1180×800): trilho 64 · painel 220 · direita 316. Slider do HUD sai (campo fica), rótulos curtos. Painéis recolhem (`Ctrl+B` esquerda, `]` direita); simulando, recolher o Grimório é o padrão sugerido.

≤900 (390×844):
```
barra 52: [←] Rate Limiter (Stripe · Fácil) · $1,2k/3,6k [⋯]     ← Diagrama, Versões, Compartilhar no ⋯
(faixa do incidente)
canvas vertical (fluxo de cima pra baixo), enquadrado
faixa da simulação: [▶] [1.000 RPS]━━○ [↶][↷] / "Aguenta até 4.160 RPS; gargalo: App Server"
barra de abas: [Componentes] [Missão] [Painéis ③] [Desastre] [Submeter]   + safe-area
```

Slots novos para a implementação (`ui/canvas-layout.ts`): `railSlot`, `leftSlot` (troca Missão/Grimório/Versões), `hudSlot` (com `roundSlot` à esquerda), `incidentSlot` (já existe), `handSlot`, `panelSlot` (já existe), `modeSlot` na barra.

---

## 3. Zoom, pan e atalhos

| Ação | Mouse / teclado | Toque |
|---|---|---|
| Zoom | **roda do mouse = zoom centrado no cursor** (passo 10%, 40–200%); `Ctrl`+roda também; `+` / `−` | pinça, centrada entre os dedos |
| Pan | **Espaço + arrastar**; **botão do meio** arrastando; `Shift`+roda = pan horizontal; trackpad com dois dedos = pan | arrastar no fundo com um dedo |
| Enquadrar | `F` ou botão ⤢ | toque duplo no fundo |
| Travar edição | `L` ou cadeado: só navega, não move cartão nem cria aresta | cadeado no `⋯` |
| Minimapa | `M` ou botão Mapa; clicar/arrastar no mapa move a vista | não existe (tela pequena; enquadrar resolve) |
| Busca no Grimório | `/` | aba Componentes já abre com a busca |
| Comandos | `Ctrl+K` / `⌘K` | — |
| Modos | `1` Desenho · `2` Desastre · `3` Diagrama | aba Desastre; Diagrama no `⋯` |
| Simular / Parar | `Shift+Enter` (letra solta conflita com digitar nome de nó) | botão ▶ |
| Desfazer / Refazer | `Ctrl+Z` / `Ctrl+Shift+Z` (já existem) | botões na faixa |
| Apagar | `Del` / `Backspace` com nó selecionado, com "Desfazer" no aviso | Apagar na folha |
| Recolher painéis | `Ctrl+B` (esquerda), `]` (direita) | — |
| Atalhos | `?` abre a lista | — |

Regras: nenhum atalho de letra solta dispara com foco em campo de texto (o app já faz isso pro `F`, `phase-navigation.ts`). Zoom pela roda não pode roubar a rolagem de painéis: só dentro do `canvas`. Abaixo de 60% entra o zoom semântico do AD-055 (os mockups em 1180 mostram os cartões completos a 58% só porque o mockup não simula essa troca).

---

## 4. Estados

| Estado | O que muda | Mockup |
|---|---|---|
| **Vazio** | Canvas com "Comece pelo cliente" + área tracejada "solte aqui" e o caminho por teclado (`/`, "web", `Enter`). Inspetor mostra "Nada selecionado" + resumo 0/0 + próximo passo. Custo $0, sem contador de achados. Status: "Ligue um cliente a algo que responda pra medir a capacidade." | `vazio` |
| **Construindo** | Arestas tracejadas com a intenção (REQ, ALLOW, INCR). Nó selecionado com contorno arcane-hi, stepper e engrenagem no pé; Inspetor aberto. Status mostra a capacidade medida mesmo parado. | `construindo`, `busca`, `missao`, `carga`, `versoes` |
| **Simulando** | [■ Parar] vermelho, tempo simulado correndo, arestas sólidas com pacotes e só o RPS na pílula ("3,8 mil/s"); 4 medidas por nó; gargalo com bandeira. Achados atualiza. | `simulando` |
| **Desastre** | Modo Desastre na barra; painel = alvo + efeito (disponibilidade 2 casas, p99 antes/depois) + cartões de falha por grupo (Rápidas no alvo · Globais). Nó alvo com contorno tracejado e bandeira; aresta até ele em vermelho. Dica da mão: "Clique num cartão pra mirar a falha nele". | `caos` |
| **Incidente** | Faixa vermelha que **empurra** o canvas (nunca cobre nó) com nome, T+, "Ver linha do tempo". Aba Incidente aparece com SEV, disponibilidade, orçamento de erro e linha do tempo; rodapé "Pedir dica" · "Encerrar e escrever postmortem". Falhas rápidas travadas (AD-054). | `incidente` |
| **Roguelike** (reserva) | `roundSlot` no começo do HUD ("Rodada 3 de 8" + relíquias). Entre rodadas: diálogo central "escolha 1 de 3" sobre scrim, com "Ver o canvas" (o jogo está pausado, então bloquear é correto). Conteúdo dos modificadores é placeholder: outro desenho define. | `roguelike` |
| **Diagrama** | Canvas troca por código Mermaid + prévia; painéis recolhidos. | `diagrama` |

Comparar versões (`versoes`): diálogo com altura máxima `100dvh − 48px`, corpo rolável e **rodapé fixo** com "Fechar" e "Restaurar a Submetida": os botões nunca saem da tela (correção pedida). Melhor célula em verde + ▲ + "melhor" pra leitor de tela (AD-052).

---

## 5. Mobile (390×844) e correções pendentes

Princípio de AD-023 mantido: canvas primeiro, folhas só quando pedidas, alvos de 44px. Celular deitado, tablet e a checklist de QA mobile: `MOBILE.md` (mão nas laterais em paisagem, gavetas laterais, rotação sem reload, gestos).

- Barra de abas: **Componentes · Missão · Painéis · Desastre · Submeter**. Desfazer/Refazer foram pra faixa da simulação (estão sempre a um toque, ao lado do polegar).
- Folhas abrem com alça, scrim, cabeçalho com botão Fechar e corpo rolável (layout em coluna flexível; nenhum bloco se espreme).
- Selecionar um nó abre a folha do componente e **o canvas desliza** pra o nó ficar visível acima dela (`mobile-construindo`).
- Canvas no toque desenha o fluxo **de cima pra baixo** (portas em cima/embaixo).

Correções pedidas, uma a uma:

| Pendência | Correção no desenho | Onde ver |
|---|---|---|
| Aba "Problema" encostando na borda dos requisitos | Missão vira folha com cabeçalho próprio, abas Problema · Aprender · Referência com 16px de margem lateral e os requisitos num bloco separado, com ícone de coberto/pendente e contagem "2 de 4 cobertos" | `mobile-missao.png` |
| Rótulos das conexões ("500/s") apertados entre cards | Auto-layout reserva ≥ 64px de vão vertical entre linhas; pílula só aparece se couber no vão (≥ 40px) e não cruzar caixa de nó (teste AABB, desliza ao longo da normal antes de desistir); se não couber, o valor vai pro toque na aresta. Bandeira de gargalo desce pra baixo do cartão no toque, pra não brigar com a pílula que entra por cima | `mobile-simulando.png`, `mobile-canvas.png` |
| Placeholder em "Usuários simultâneos" | Campo com placeholder "ex.: 50.000" e ajuda "Vazio: o tráfego vem só do RPS acima" | `1180-construindo-carga.png` (mesmo campo na folha Carga do mobile) |
| Versões com horário duplicado | Título da versão não repete a hora: "Submetida" + meta "hoje, 14:32" + nota à direita. O auto-selo de AD-052 passa a gravar só "Submetida"; a hora vem do `createdAt` | `mobile-versoes.png` |
| Incidente 99,88% mostrado como "99,9%" vermelho igual ao SLO | Disponibilidade com **2 casas sempre que estiver a menos de 0,1 pp do SLO** (e o SLO também com 2 casas), mais a distância em texto ("0,02 pp abaixo"). Cor continua quente quando viola, mas o número e a frase já diferem | `mobile-caos.png`, `desktop-incidente.png` |
| Aviso de convidado em Minhas sessões | Bloco no topo das Crônicas: "Você está como convidado. Estas 3 sessões ficam só neste navegador: limpar os dados do site apaga tudo." + [Entrar com Google] + [Agora não]; a lista local continua embaixo | `mobile-sessoes-convidado.png` |
| Botões Restaurar da comparação cortados embaixo (desktop) | Diálogo com `max-height` e rodapé fixo (seção 4) | `desktop-versoes-comparar.png` |

Regra de formatação nova (vale pro app todo): percentuais de disponibilidade usam `Intl.NumberFormat(locale, { minimumFractionDigits: 2 })` quando `|valor − SLO| < 0,1 pp`; senão 1 casa.

---

## 6. "Aprender antes de resolver" e arquitetura de referência

- No painel **Missão** (e na tela de briefing, B.2): bloco "Aprender antes de resolver" com 2–4 leituras curtas por missão, cada uma com título, uma linha do que ensina e o tempo de leitura em mono ("4 min"); lida = check verde + "lido" (guardado em `sdq-progress`).
- **Arquitetura de referência** aparece bloqueada ("Libera depois da sua primeira submissão") com um esboço cinza; depois da primeira submissão vira um desenho só leitura com "Comparar com o meu", que reaproveita `compareDesigns` (AD-052). Ver a referência antes da tentativa tira o exercício; depois, ela ensina.
- Conteúdo das leituras é texto nosso, por missão, em `libs/shared` (bilíngue, AD-024). Os títulos do mockup são exemplos.

---

## 7. Reserva para o modo roguelike

Só posição; o modo é desenhado em outro documento.
- **HUD de rodada:** `roundSlot`, primeiro item do HUD, antes de Simular: "Rodada N de M" + até 5 relíquias (soquete de 26px, moldura dourada = única). Some fora do modo.
- **Escolha de 1 entre 3:** diálogo central (desktop) / folha (mobile) entre rodadas, com 3 cartões iguais em largura, "Ver o canvas" pra espiar o desenho antes de escolher. É a única camada que bloqueia sem pedido, porque a rodada está parada.
- **Relíquias ativas e efeitos:** aba nova no painel direito quando o modo existir (mesmo mecanismo de `setTabHidden` do AD-055).

---

## 8. O que adotamos, adaptamos e rejeitamos das referências

| Da referência | Decisão | Como entra aqui |
|---|---|---|
| A: busca na paleta | **Adotado** | Busca com `/` e `Ctrl+K`, casando nome, tipo e uso |
| A: abas de modo Canvas / Chaos / Mermaid | **Adaptado** | No centro da barra, com atalho; Desastre **mantém o canvas visível** (na referência a lista de falhas substitui o canvas e você não vê onde quebra) |
| A: minimapa, zoom/fit/lock | **Adotado** | Na faixa da mão; minimapa só quando pedido |
| A: pílula de simulação no centro do cabeçalho | **Rejeitado** | Cabeçalho é da sessão; simulação vai num HUD colado no canvas, com a resposta (capacidade) inteira embaixo |
| A: cabeçalho e paleta flutuantes sobre o canvas | **Rejeitado** | Cobrem nó; AD-048 |
| A: aba lateral PROBLEM recolhível | **Adaptado** | Painel Missão no trilho, com requisitos cobertos/pendentes e leituras |
| A: botão "Start tutorial" fixo na paleta | **Rejeitado** | Tutorial é a primeira missão guiada (AD-014); botão fixo gasta espaço de quem já passou dele |
| A: cartões de caos com descrição | **Adotado** | Cartões com nome + descrição real do catálogo, agrupados, com estado ligado |
| A: "Learn before solving" + "Reference architecture" | **Adaptado** | Leituras curtas com tempo; referência liberada só depois da primeira submissão |
| A: painel de juízes ocupando a direita o tempo todo | **Rejeitado** | Veredito é tela própria (AD-050); a direita é do Inspetor |
| B: IN/OUT/SUCCESS/LATENCY por nó | **Adotado** | Entrada/Saída/Sucesso/p99 no cartão simulando (uma linha no toque) |
| B: TPS editável no topo | **Adotado** | Campo RPS no HUD (desktop) e na faixa (toque), ligado ao AD-045 |
| B: relógio de tempo simulado | **Adotado** | "Tempo simulado T+04:12", com a velocidade junto |
| B: custo por hora | **Rejeitado** | Custo/mês é a unidade das missões com teto (AD-051) |
| B: ícones ilustrados grandes na paleta | **Adaptado** | Runas próprias em soquete de 44px, cor = raridade; nada de ícone de fornecedor nem emoji |
| B: botões de ação como ícones soltos (Run/New/Save/Reset) | **Rejeitado** | Ação principal com rótulo; Reset destrutivo não fica a um clique |

---

## 9. Impacto nas decisões (precisa de AD novo na implementação)

- **AD-048:** mantém "nada persistente sobre o desenho". Muda: simulação vai pro topo do canvas no desktop (base no toque); zoom vai pra faixa da mão; Problema e Versões saem da barra pro trilho; abas de modo no centro da barra; minimapa é camada **pedida**. Proposta: AD-056 "Canvas v2: mundo em cima, mão embaixo".
- **AD-055:** a aba Componente vira **Inspetor** fixo (não some sem seleção); Carga sai do painel e fica só no popover; Desastre deixa de ser aba e vira modo.
- **AD-039:** as falhas rápidas (Quick Chaos) continuam primeiro no catálogo; o ponto de entrada passa a ser a aba de modo Desastre (e a aba Desastre no toque).
- **AD-023:** barra de abas troca Desfazer/Refazer por Missão/Desastre; desfazer/refazer vão pra faixa da simulação.
- **AD-052:** auto-selo grava "Submetida" sem a hora no título.

Testids: manter os atuais (`canvas-zoom-in`, `canvas-zoom-out`, `canvas-zoom`, drawers) e re-hospedar, como AD-048 fez. Novos sugeridos: `canvas-mode-<desenho|caos|diagrama>`, `palette-search`, `canvas-minimap`, `canvas-lock`, `hud-rps-input`, `hud-sim-clock`, `inspector`. O `caos` do testid é identificador interno, como as chaves `chaos.*` do i18n e os arquivos `chaos-lab-*`: só o texto exibido muda.

### Nome do modo de injeção de falhas: Desastre (EN "Disaster")

A aba/painel que antes se chamava "Caos" passa a se chamar **Desastre** (EN **Disaster**), no modo Desenho com atalho `2` e na barra de abas do toque. Foi escolha do usuário: nome direto e didático, que casa com "recuperação de desastres" (disaster recovery), conceito real de system design, e não colide com "maldição", que é vocabulário do Ultimato. As falhas rápidas e as de infraestrutura e rede continuam com rótulo comum ("Falhas rápidas", "Falhas de rede").

Descartados:
- **Flagelo (Scourge):** chegou a ser aplicado por ter tom de grimório, mas é temático demais; Desastre ensina o conceito pelo próprio nome.
- **Cataclismo:** longo demais pra barra de abas do mobile e soa como fim de jogo, não como teste.
- **Ruína:** soa como derrota (o resultado), não como a falha que você aplica.
- **Pragas:** plural e biológico; confunde com "maldição" do Ultimato e não diz que é você quem aplica.
- **Calamidade:** longo e genérico, sem a ideia de algo aplicado a um alvo.

---

## 10. Auditoria (skill ui-humanizer)

- Detector (`scripts/audit.py` em `mockups/canvas-v2/` e `tools/canvas-v2/`): antes, 16× A9 (o caractere de check digitado em "lido") e 6× B6 (esboço da referência bloqueada feito com `radial-gradient`). Depois: troquei o caractere pelo ícone de check do sprite e o esboço por um SVG de traço. Fica 1× B6 de propósito: a grade de 32px do canvas (exceção E6 do DESIGN: é workspace de alinhamento).
- Revisão renderizada em 1440×900, 1180×800 e 390×844 (`/home/claude/out/canvas/` na máquina de trabalho, não versionado). Corrigido durante a revisão: HUD estourando a coluna (a faixa da mão definia a largura mínima do palco), pílulas de aresta sem espaço (vão entre colunas subiu pra ~84px e a pílula simulando mostra só o RPS), "Cach|e" quebrado pela marcação da busca, folhas do mobile com linhas trocadas (viraram coluna flexível), cartões encostando no mobile (linha única + vão de 64px), popover Carga cortado (agora posicionado pelo botão), painel direito estourando em 1180 (`minmax(0, 1fr)` na coluna), cor da nota sumindo em Versões e Crônicas.
- Intensidade: Variação baixa (grade fixa, alinhado à esquerda), Movimento baixo (nenhuma animação nova além dos pacotes), Densidade alta. Bate com a leitura.
- Copy: rótulo comum primeiro ("Tráfego de entrada", "Custo/mês", "Inspetor"); tema só em título de painel (Grimório, Crônicas). Nenhuma palavra da lista de `copy.md`.
- Acessibilidade: botões só de ícone com `aria-label`; status de capacidade em `aria-live`; melhor célula da comparação com texto "melhor"; foco com o anel duplo do `grimoire.css`; alvos de 44px no toque; cor nunca sozinha (palavra de severidade, bandeira, número).
