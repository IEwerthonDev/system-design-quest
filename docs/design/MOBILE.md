# Systems Grimoire · Mobile em pé e deitado

Status: proposta (2026-12-05). Vale para o canvas v2 (AD-056), o Ultimato (Encruzilhada, Bênção, HUD), missões v2, landing v2 e o protótipo de efeitos.
Mockups: os mesmos arquivos de `mockups/` respondem aos 6 tamanhos pelas media queries; não existe mockup "-paisagem" separado. Estados novos de gesto: `canvas-v2/m-arrastar.html` e `canvas-v2/m-contexto.html`.
Auditoria repetível: `node docs/design/tools/mobile/audit.cjs <pasta> [filtro] [playwright-core]` (toque emulado, 6 tamanhos, print de cada tela e `auditoria.json`).

Proposta de AD: **AD-060 "Mobile: mão embaixo em pé, mão nas laterais deitado"**. Mantém AD-023 (canvas primeiro, painéis só quando pedidos, 44px) e AD-056 (mundo em cima, mão embaixo) e acrescenta a regra da paisagem.

---

## 1. Tamanhos e orientações

| Faixa | Media query | Tamanhos testados | Layout |
|---|---|---|---|
| Celular em pé | `(max-width: 900px) and (min-height: 501px)` | 390×844 (iPhone 12–15), 360×780 (Android pequeno) | barra 52 · canvas · faixa da simulação · barra de abas; folhas de baixo |
| Tablet em pé | mesmo bloco + `(min-width: 601px)` | 820×1180 (iPad Air) | igual ao celular em pé, folhas centradas com até 640px pra o canvas aparecer dos lados |
| **Celular deitado** | `(orientation: landscape) and (max-height: 500px)` | 844×390, 780×360 (e 932×430 cai aqui também) | **mão nas laterais** (§4.1) |
| Tablet deitado | `(max-width: 1279px) and (min-width: 901px) and (min-height: 501px)` | 1180×820 | desktop estreito (trilho 64 · painel 220 · direita 316) |
| Tablet deitado com dedo | o anterior + `(pointer: coarse)` | 1180×820 com toque | mesmo layout, alvos de 44px e sem dica de mouse |
| Desktop | resto | 1440×900 | AD-056 |

A paisagem é decidida pela **altura**, não pela largura. Antes, 844×390 caía no layout de celular em pé porque a largura é ≤ 900: barra + faixa + abas comiam metade da tela e sobravam 190px de canvas. A regra nova vale também pra janela baixa no desktop (1440×480), que fica melhor com a mão nas laterais do que com HUD empilhado.

Cada faixa é exclusiva: os blocos de celular em pé e tablet deitado têm `min-height: 501px`, então nenhuma regra de retrato vaza pra paisagem. Nas páginas que têm CSS próprio (Ultimato) o bloco de toque vale para `(max-width: 900px), (orientation: landscape) and (max-height: 500px)` e a paisagem só sobrescreve o que muda.

---

## 2. Regras

**Toque**
- Alvo mínimo **44×44px** em tudo que é tocável fora do mundo do canvas (botão, aba, campo, link solto, chip). Links dentro de frase podem ter 24px de altura se o parágrafo inteiro não for o único caminho.
- Ações principais na zona do polegar: em pé, embaixo (barra de abas e faixa); deitado, nas laterais, na metade de baixo da altura (Submeter e Iniciar onda no canto inferior direito).
- Nada depende de hover: dica, tooltip e menu também abrem por toque; o que é `title` no desktop vira texto visível ou toque longo.
- Dica de mouse/teclado ("Rolar aproxima no cursor", `Espaço`, `F`) não aparece com `pointer: coarse`.

**Texto**
- Mínimo **12px** em interface (rótulo, badge, legenda, número de rodada). Corpo 15–16px.
- Campo de texto com **16px**, senão o Safari dá zoom ao focar.
- O mundo do canvas é exceção controlada: o cartão é desenhado em 14px e escala com o zoom. Abaixo de 60% entra o zoom semântico do AD-055 (runa, nome e carga em tamanho legível). A auditoria conta os textos de cartão como "<12px" porque mede o CSS antes do zoom; isso é esperado.

**Bordas da tela**
- `viewport-fit=cover` em todas as páginas.
- `env(safe-area-inset-*)` nos quatro lados: embaixo na barra de abas e nas folhas (em pé); **esquerda e direita** nos trilhos laterais (deitado, onde ficam o notch e a ilha); embaixo nos trilhos deitados, por causa da barra de gestos.
- Altura com `dvh`/`svh`: folha `min(72dvh, 600px)`, diálogo `100dvh − 16px` deitado, hero da landing `100svh`. Nunca `100vh` (a barra do navegador corta o rodapé).
- Sem rolagem horizontal no documento. Faixas que podem passar da largura (chips de maldição, abas) rolam dentro delas.

**Teclado virtual**
- Campo nunca embaixo do teclado: no Android a viewport encolhe e o layout em grid mantém o campo visível; no iOS a viewport não encolhe, então o app escuta `visualViewport.resize` e põe `--kb` (altura do teclado) no `:root`; folha e popover com campo sobem `bottom: var(--kb)`.
- Deitado, o teclado ocupa ~55% da altura (sobram ~170px): o campo de RPS fica no trilho direito, que não muda de lugar, e a gaveta com busca do Grimório tem o campo no topo.
- `inputmode="numeric"` nos campos de número; `enterkeyhint="done"`.
- A auditoria simula o teclado encolhendo a viewport (40% em pé, 55% deitado) e confere se o campo focado continua visível.

**Movimento e desempenho**
- Efeitos seguem VFX.md §3.5 e §4: `pointer: coarse` começa no nível **baixo** (250 partículas, DPR 1, sem desfoque, sem tremor) e desce sozinho se o p95 do frame passar de 20 ms por 2 s.
- Pausa com aba oculta e quando gaveta ou folha cobre mais de 60% do canvas (em pé, a folha cobre; deitado, a gaveta cobre ~45% e o efeito continua).
- `prefers-reduced-motion`: sem tremor, sem deslizar do canvas ao abrir a folha (salta), transições de folha/gaveta em 0 ms, efeitos no estado final.
- Girar o aparelho não toca efeito nem animação de reenquadrar: o desenho aparece já no lugar.

---

## 3. Gestos no canvas

| Gesto | O que faz | Detalhe |
|---|---|---|
| Pinça | zoom centrado entre os dedos | 40–200%, mesmo passo do desktop; abaixo de 60% o zoom semântico |
| Arrastar com **um** dedo no fundo | pan | é o pan padrão (AD-056 §3) |
| Arrastar com **dois** dedos | pan também | pra quem vem de mapa; não conflita com a pinça porque a distância entre os dedos não muda |
| Toque | seleciona nó / aresta | abre a folha (em pé) ou a gaveta Painéis (deitado) |
| Toque duplo no fundo | enquadra o desenho | |
| **Toque longo** (500 ms) num nó | menu de contexto: Configurar · Duplicar · Ligar a… · Apagar | `m-contexto`; vibra 10 ms se `navigator.vibrate` existir; Apagar mostra "Desfazer" no aviso |
| Toque longo no fundo | menu: Colar · Adicionar aqui… · Enquadrar | |
| Arrastar um nó | move | começa só depois de 8px, pra não brigar com o toque |
| Arrastar a porta de saída | cria aresta | a porta tem área de toque de 44px, desenhada em 10px |
| Tocar a porta de saída e depois outro nó | cria aresta | enquanto a ligação está armada, o aviso mostra "Cancelar" (44px); tocar no fundo vazio (sem arrastar) ou no Voltar do Android também cancela; arrastar o fundo só faz pan |
| **Arrastar runa do Grimório** | coloca no canvas | `m-arrastar`: o fantasma segue o dedo; soltar em cima de um nó liga a runa a ele (contorno tracejado no alvo + texto na linha de status); soltar no vazio só coloca |

Deitado, a gaveta do Grimório **não tem scrim** e o canvas continua visível à direita dela: arrastar a runa da gaveta pro canvas é um gesto só. Em pé, a folha recolhe pra alça quando o dedo sai dela arrastando uma runa, e volta ao soltar. Tocar numa runa (sem arrastar) continua adicionando ao lado do nó selecionado.

`touch-action: none` só no canvas; as folhas e gavetas rolam normal. O canvas usa Pointer Events (um código pra mouse, caneta e dedo).

---

## 4. Layout por tela

### 4.1 Canvas (o mais crítico)

**Em pé (390×844, 360×780)** — sem mudança de estrutura (CANVAS-V2 §5): barra 52 · canvas com fluxo de cima pra baixo · faixa da simulação ([▶] [RPS]━━○ [↶][↷] e a linha de capacidade) · barra de abas (Componentes · Missão · Painéis · Desastre · Submeter) com safe-area embaixo. Folhas de baixo com alça, scrim e Fechar.

**Deitado (844×390, 780×360): mão nas laterais**
```
┌safe┬ trilho 72 ┬─────────── barra 44: [←] Rate Limiter  Stripe·Fácil   $1,2k/3,6k [⋯] ┬ mão direita 88 ┬safe┐
│    │ Grimório  │ linha 32: [Rodada 3/8 ◈◈] Aguenta até 4.160 RPS; gargalo: App Server   │   [ ▶ ]        │    │
│    │ Missão    │ (faixa do incidente, só durante incidente)                              │   [ + ]        │    │
│    │ Painéis ③ │                                                                         │   1.000 RPS    │    │
│    │ Desastre  │            canvas, fluxo da esquerda pra direita, cartão compacto       │   [ − ]        │    │
│    │           │                                                                         │                │    │
│    │ [↶]       │                                                                         │  [Submeter]    │    │
│    │ [↷]       │                                                                         │                │    │
└────┴───────────┴─────────────────────────────────────────────────────────────────────────┴────────────────┴────┘
```
- **Esquerda** (polegar esquerdo): o que abre painel e o que edita. Grimório · Missão · Painéis · Desastre em cima, desfazer/refazer embaixo, que é onde o polegar descansa.
- **Direita** (polegar direito): o que roda e o que envia. Simular/Parar em cima, tráfego no meio (campo + passos − / + que pulam de faixa: 500 · 2 mil · 8 mil · 25 mil · 80 mil, o slider não cabe na vertical), **Submeter** no canto de baixo.
- **Centro**: barra fina (44), uma linha de status com a capacidade e, no Ultimato, a rodada e as relíquias; o resto é canvas. Diagrama, Versões, Compartilhar e travar edição ficam no `⋯`.
- Canvas sobe de 49% → **65%** da tela em 844×390 e de 44% → **63%** em 780×360; com incidente, de 33% → **56%**.
- O fluxo volta a ser **horizontal** (a tela é larga), com o cartão compacto do toque (uma linha de métrica simulando, sem stepper no nó).
- **Gavetas laterais** no lugar das folhas, abaixo da barra, `min(360px, 46vw)`, sem scrim: Grimório, Missão e Versões saem da esquerda (do lado de quem abre); Painéis e Desastre saem da direita (do lado do resultado). Com o componente selecionado, o canvas desliza pra o nó ficar no centro da parte que sobra (`m-inspetor` deitado).
- Diálogos (Comparar versões, escolha de rodada): centrados, `100dvh − 16px`, rodapé fixo, as 3 opções lado a lado.
- Popover Carga: preso à direita, ao lado da mão direita, com rolagem própria.

**Tablet em pé (820×1180)**: layout do celular em pé; folhas centradas com até 640px e Grimório em 4 colunas.
**Tablet deitado (1180×820)**: desktop estreito; com dedo, segmentado de modo, campo de RPS, velocidade, abas e ferramentas da mão com 44px; a dica de mouse some; o rodapé do Inspetor quebra linha (antes, "Apagar" saía da tela).

### 4.2 Rotação (todas as telas)

- **Sem reload.** O layout é só CSS; o JS escuta `matchMedia(...).addEventListener('change')` e `resize` (não `orientationchange`, que não dispara em janela redimensionada nem em tablet com teclado).
- **Mantém**: seleção, painel aberto (folha em pé ↔ gaveta deitado, mesmo `data-sheet`), aba do painel, simulação rodando e o tempo simulado, texto digitado e foco do campo, rolagem dentro das folhas, estado do Ultimato.
- **Câmera**: guarda o ponto do mundo no centro da vista e o zoom; depois da rotação recentra nesse ponto. Só reenquadra se o nó selecionado ficaria fora da vista, e aí desliza até ele (ou salta, com reduced-motion). O auto-layout troca vertical ↔ horizontal só nas posições geradas; posição que a pessoa arrastou à mão fica.
- **Teclado aberto na rotação**: o campo continua focado e o `--kb` é recalculado.
- Os mockups do canvas já fazem isso: `page.html` guarda `data-sel`/`data-sheet` e, na troca de media query, reposiciona os nós e reenquadra sem recarregar.

### 4.3 Ultimato: HUD da rodada (`roguelike/hud.html`, `bencao-hud.html`)

- **Em pé**: como estava (barra com Integridade em escudo, faixa de maldições, faixa da onda, barra de abas). Corrigido: chips de maldição/bênção com 44px de altura (eram 36).
- **Deitado**: HUD numa linha só na barra (← Ultimato do dia · Rodada 5 de 10 · escudo 80 · ⋯). Embaixo, a faixa de maldições e bênçãos em ícones de 44px (o nome vai pro toque). Trilho esquerdo: Componentes · Painéis · Desfazer · Refazer. Direita: [▶ Prévia] em cima, "Onda 5 · carga fixa 4.400 RPS" no meio, **Iniciar onda** no canto de baixo. A prévia ("Limpa. Golpes aos 12 s e 25 s") vira uma linha sob o canvas. Painéis = gaveta da direita sem scrim. Canvas de 37% → **53%** (844×390) e 32% → **50%** (780×360).

### 4.4 Encruzilhada e Bênção (`roguelike/escolha.html`, `bencao.html`)

- **Em pé**: cartas empilhadas, ação principal de largura toda em cima de "Sacar e encerrar" (como estava).
- **Deitado**: título curto com as maldições/bênçãos ativas na mesma linha, texto em 2 linhas, **as três cartas lado a lado** (antes aparecia só o topo de uma carta), cada carta com nome, perigo/duração, alvo, efeito e impacto; a ficha técnica (`facts`) e a trilha das 10 rodadas saem nessa orientação (estão no detalhe e no HUD). Rodapé numa linha: sair à esquerda, **Escolher/Aceitar** à direita, no polegar direito. Rola na vertical se a carta for longa; o rodapé fica preso.
- **Tablet**: 3 colunas a partir de 1181px (como estava); 820 em pé empilha.

### 4.5 Landing (`landing-v2/landing.html`)

- **Em pé**: como estava (texto, CTA de largura toda, palco vertical da horda embaixo).
- **Deitado**: volta ao palco do desktop. Texto à esquerda em 52% da largura (título 40px), **CTA "Jogar agora" e "Entrar com Google" na primeira tela** sem rolar, horda à direita, controle de tráfego logo abaixo. O palco reorganiza ao girar (`resize`), sem recarregar.
- Marca do topo com 44px de altura (era 30).

### 4.6 Missões (`missoes/trilha.html`, `painel-missao*.html`)

- **Quadro de missões em pé**: como estava; links "Rever" e "3 perguntas" com 44px.
- **Deitado**: topo numa linha (marca sem quebrar, Crônicas vira ícone, Entrar sai do topo), título 30px, trilha em 2 colunas com a missão atual ocupando a coluna direita.
- **Painel Missão**: segue o canvas (folha em pé, gaveta da esquerda deitado).

### 4.7 Protótipo de efeitos (`vfx/vfx.html`)

Alvos de 44px nos botões de evento e no seletor de qualidade com dedo, texto mínimo de 12px, palco com a altura da tela deitado. A chave "Reduzir movimento" tem 44px de área (o desenho do interruptor é menor; a auditoria acusa o `input` de 38×22, mas o toque vale no rótulo inteiro).

---

## 5. Auditoria (antes → depois)

Rodada com Chrome, `isMobile` + `hasTouch`, nos 6 tamanhos. "Antes" = `origin/design/v2` em ce830c8. Prints: `/home/claude/prints/mobile/antes/` e `/home/claude/prints/mobile/` (fora do repo).

| Tela | Problema encontrado | Tamanhos | Correção |
|---|---|---|---|
| Canvas (todos os estados) | deitado caía no layout em pé: barra + faixa + abas, canvas com 190px (49%) / 160px (44%) | 844×390, 780×360 | mão nas laterais (§4.1) → 65% / 63% |
| Canvas, incidente | deitado: canvas com 129px / 99px (33% / 28%) | paisagem | faixa do incidente compacta (44px) + layout novo → 56% / 53% |
| Canvas | nenhum `safe-area-inset-left/right`: notch em cima do ← e do trilho deitado | paisagem iPhone | insets nos trilhos e na barra |
| Canvas | campo de RPS com 64×32 | todos os de toque | 44px de altura, 16px de fonte |
| Folhas Missão e Componente | abas com 40px | em pé | 44px |
| Carga | popover posicionado pelo botão do HUD, que não existe no toque: ficava sob a barra e com campos de 40px | em pé e deitado | vira folha de baixo em pé e painel à direita deitado; campos 44px/16px |
| Diagrama | botão PNG cortado na borda (x 349 + 80 > 390) | 390×844, 360×780 | barra do diagrama quebra linha |
| Comparar versões | "Fechar" encolhia pra 43px | 360×780 | botão não encolhe |
| Tablet deitado | layout de mouse com dedo: 7–20 alvos < 44px (modos 36, velocidade 34, zoom 33, abas 40), dica "Rolar aproxima no cursor", "Apagar" saindo da tela | 1180×820 | bloco `pointer: coarse` |
| Tablet em pé | folhas de largura toda em 820px | 820×1180 | folha centrada até 640px |
| Ultimato HUD | deitado: canvas com 143px / 113px (37% / 32%) | paisagem | §4.3 → 53% / 50% |
| Ultimato HUD | chips de maldição/bênção com 36px | em pé e deitado | 44px |
| Encruzilhada / Bênção | deitado: título + texto ocupavam a tela; só o topo de uma carta aparecia e o CTA tinha 1/4 da altura | paisagem | §4.4, três cartas lado a lado |
| Bênção | número das ondas com 11px | todos | 12px |
| Landing | deitado: hero tomava a tela, a horda ficava abaixo da dobra; marca com 30px de altura | paisagem / todos | §4.5 |
| Quadro de missões | "Rever" com 28×44; deitado, topo com a marca em 3 linhas | todos / paisagem | link 44px; §4.6 |
| Efeitos | 11px em rótulos, eventos com 40px, seletor de qualidade com 36px, palco de 600px numa tela de 390 | todos / paisagem | §4.7 |

Sem achado: rolagem horizontal (nenhuma tela), Crônicas (`sessoes.html`), teclado simulado (o campo de RPS e a busca seguiram visíveis com a viewport encolhida). O que a auditoria ainda conta e é esperado: textos do cartão no mundo do canvas (escala com zoom, §2) e elementos atrás de folha modal em pé ("cobertos").

---

## 6. Checklist de QA mobile (cada leva de implementação)

Rodar no Playwright com Chrome e no celular real quando der.

```ts
// playwright.config.ts: projetos mobile
const touch = { isMobile: true, hasTouch: true };
projects: [
  { name: 'iphone-em-pe',   use: { ...devices['iPhone 13'] } },                                   // 390×844 @3
  { name: 'iphone-deitado', use: { ...devices['iPhone 13 landscape'] } },                         // 844×390
  { name: 'android-em-pe',  use: { ...touch, viewport: { width: 360, height: 780 }, deviceScaleFactor: 3 } },
  { name: 'android-deitado',use: { ...touch, viewport: { width: 780, height: 360 }, deviceScaleFactor: 3 } },
  { name: 'ipad-em-pe',     use: { ...devices['iPad Air'] } },                                    // 820×1180
  { name: 'ipad-deitado',   use: { ...devices['iPad Air landscape'] } },                          // 1180×820
]
```

Para cada tela tocada na leva:
- [ ] Sem rolagem horizontal (`scrollWidth <= innerWidth`).
- [ ] Todo controle visível fora do mundo do canvas com ≥ 44×44 (o `audit.cjs` lista os que não têm).
- [ ] Nenhum texto de interface < 12px; campos com 16px.
- [ ] Nada cortado na borda nem sob a barra de gestos; trilhos e barras respeitam `safe-area` (testar com `env()` simulado: `--safe-*` no `:root` de teste ou Safari do Xcode).
- [ ] Deitado: canvas ≥ 60% da tela em 844×390 sem incidente; Submeter/Iniciar onda no canto inferior direito; painéis abrem como gaveta sem scrim.
- [ ] Em pé: ações principais na metade de baixo; folha não cobre o nó selecionado (o canvas desliza).
- [ ] Teclado: focar cada campo com a viewport encolhida (40% em pé, 55% deitado) e conferir que o campo continua visível; no iOS real, conferir `--kb`.
- [ ] Rotação: com nó selecionado, folha aberta e simulação rodando, `page.setViewportSize` de 390×844 pra 844×390 e volta: `window.__GAME_STATE__` igual (seleção, painel, sim, tempo), sem `load` novo, nó selecionado visível.
- [ ] Gestos (`page.touchscreen` + `dispatchEvent` de pointer): pinça muda o zoom, um e dois dedos fazem pan, toque longo abre o menu, arrastar runa da gaveta pro canvas cria o nó, soltar em cima de nó cria a aresta.
- [ ] Nada depende de hover: rodar a leva com `hasTouch` e sem mouse e chegar em toda ação.
- [ ] `prefers-reduced-motion: reduce` (`page.emulateMedia({ reducedMotion: 'reduce' })`): sem tremor, folha/gaveta sem transição.
- [ ] Desempenho: DevTools com CPU 4× lento, cena de 8 nós + simulação + efeito grande: p95 do frame ≤ 20 ms no nível baixo (VFX-15).
- [ ] Prints dos 6 tamanhos anexados ao PR (o `audit.cjs` gera).

---

## 7. Tarefas

| Id | Tarefa | Pronto quando |
|---|---|---|
| MOB-01 | Tokens de faixa: `--bp-*` e as 5 media queries de §1 num lugar só (`ui/breakpoints.ts` + CSS custom media) | nenhuma media query de largura solta no client |
| MOB-02 | `viewport-fit=cover` e safe-area nos 4 lados (barra, abas, trilhos, folhas, gavetas) | QA com insets simulados sem nada sob notch/barra de gestos |
| MOB-03 | Layout deitado do canvas: `lrailSlot` (esquerda) e `rhandSlot` (direita) em `ui/canvas-layout.ts`, linha de status, barra 44 | canvas ≥ 60% em 844×390; audit sem alvo < 44 |
| MOB-04 | Folhas viram gavetas laterais deitado (mesmo componente, `side: 'start' \| 'end'`, sem scrim) e o canvas reenquadra na parte livre | `m-inspetor` deitado com o nó no centro da parte livre |
| MOB-05 | Rotação sem reload: câmera guarda centro + zoom, auto-layout vertical ↔ horizontal só nas posições geradas, painel aberto preservado | teste de rotação do §6 passa |
| MOB-06 | Gestos: pinça, pan 1 e 2 dedos, toque longo com menu, arrastar runa da gaveta/folha com fantasma e soltura em nó | testes de gesto do §6 |
| MOB-07 | Teclado virtual: `visualViewport` → `--kb`, folhas e popovers com campo sobem | campo visível com teclado em iOS real e no teste |
| MOB-08 | Tablet com dedo: bloco `pointer: coarse` (44px, sem dica de mouse) | audit 1180×820 sem alvo < 44 |
| MOB-09 | Ultimato deitado: HUD numa linha, chips em ícone 44px, prévia sob o canvas, Iniciar onda no canto | canvas ≥ 50% em 780×360 |
| MOB-10 | Encruzilhada e Bênção deitado: 3 cartas lado a lado, rodapé numa linha | as 3 cartas e o CTA visíveis sem rolar em 844×390 |
| MOB-11 | Landing deitada: palco à direita e CTA na primeira dobra; `resize` reorganiza a horda | CTA visível sem rolar em 780×360 |
| MOB-12 | Quadro de missões deitado: topo numa linha, trilha em 2 colunas | |
| MOB-13 | Projetos mobile no Playwright (§6) + `audit.cjs` no CI com limite: 0 rolagem horizontal, 0 alvo < 44, 0 texto de interface < 12 | CI falha se algum número subir |
| MOB-14 | Efeitos: nível baixo com `pointer: coarse`, pausa com folha > 60%, reduced-motion | VFX-15 medido em celular médio real |
