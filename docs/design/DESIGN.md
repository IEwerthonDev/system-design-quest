# System Design Quest — "Grimório arcano" (DESIGN)

> Nota de versionamento: este arquivo vive em `docs/design/`. As pastas `shots/` (prints de produção de 2026-12-04) e `audit/` (screens antes/depois da auditoria) citadas abaixo **não foram versionadas** (tamanho); os mockups finais estão em `mockups/` e os scripts em `tools/`.

Status: **v2 · 2026-12-04** (passada da skill ui-humanizer por cima da v1 aprovada). Análise só de leitura do repositório + prints de produção (`shots/`).
Mockups: `mockups/{landing,home,canvas,result,runes}.html` + `*-desktop.png` (1440×900), `*-mobile.png` (390×844 @2x), `landing-*-full.png` e `home-*-full.png` (página inteira), `canvas-sheet-mobile.png` (folha de painéis aberta). Fontes editáveis em `tools/pages/`, gerados por `tools/build.py`, PNGs por `tools/shoot.cjs`, revisão em 3 telas por `tools/review.cjs`.
Leia junto: `BRIEF-LANDING.md` (brief + rascunho da landing), `AUDIT.md` (tells, antes/depois, mudanças de posição do canvas), `CANVAS-V2.md` (proposta de novo layout do canvas, em aprovação; mockups em `mockups/canvas-v2/`).
As seções novas ou reescritas na v2 estão em português (§0.5, §A, §B.0, §B.1, §B.4, §B.5, §E, §F); as que não mudaram seguem em inglês.

Direction: dark-fantasy ARPG grimoire. Components are **runes** with **rarity**, problems are **quests** with **XP**. No marks, logos, fonts or assets from any commercial game or band: every glyph is original geometry (`tools/runes.py`), fonts are Google Fonts under OFL, no lyrics anywhere (including placeholder names).

Two non-negotiables beat decoration: **(1) Readability**: AA contrast, numbers in mono, plain functional label first and themed name second. **(2) Usability**: 44 px targets on touch, nothing covering the canvas or a control unless the player asked for it, motion off under `prefers-reduced-motion`.

---
## 0. What the screenshots show today (problems this design fixes)

| # | Problem (prod, 2026-12-04) | Evidence | Fix in this design |
|---|---|---|---|
| P1 | Speedrun timer is `position:fixed; top; right:12px` (`ui/timer-panel.ts`). It covers the *Reads vs Writes* slider on desktop and the *Configurações* button on mobile | `shots/desktop-16`, `shots/mobile-16` | The timer becomes a **slot in the session bar grid** (§B.4). Nothing in the bar is `position:fixed` any more |
| P2 | The findings panel is `position:absolute; top:72px; right:12px` (`ui/findings-panel.ts`). On mobile it covers the whole sim strip (Start/Speed/Traffic) and the canvas | `shots/mobile-08` | Findings become **Presságios**, a tab in the right drawer, plus a badge on the Métricas rail button. They no longer float |
| P3 | Mobile bottom: the FAB stack sits on top of Desfazer/Refazer, and Submeter overlaps the Componentes FAB | `shots/mobile-08`, `-11` | One **action bar** (thumb zone) holds Grimório · ↶ · ↷ · Submeter. The FAB rail starts above it (`--sdq-fab-stack-base` = action bar height + 12) |
| P4 | Result screen has no navigation: the judge sidebar has only "Detalhes técnicos" + "Minhas sessões", and the save-confirm modal opens *on top of* the result | `shots/desktop-15`, `mobile-15` | A full **Veredito** screen with a primary "Próxima missão", plus Voltar ao canvas / Tentar de novo / Missões / Crônicas. Saving becomes an inline status line, not a modal over a modal |
| P5 | Edge labels sit on the stroke in curves: the label is drawn at `mid.y - 10` and the RPS at `mid.y + 14` (`blueprint/svg-edges.ts`). On steep curves both land on the line or on a port | `shots/desktop-09` ("140/s", "500/s") | Labels go **along the curve normal at t=0.5**: intent pill on one side, RPS on the other, with a halo (§B.6) |
| P6 | Two different category palettes: `ui/palette.ts CATEGORY_COLORS` (edge=green, data=red) vs `blueprint/node-card.ts` (edge=violet, data=amber) | code | One token source: `theme/tokens.ts` → `RUNE_RARITY` + `CATEGORY_RARITY` (§C) |
| P7 | Fonts come from Fontshare (Panchang/General Sans). Panchang's ultra-wide caps truncate titles on mobile ("Enc…") | `shots/mobile-08` | Google Fonts only (already allowed by the CSP). Display = Grenze Gotisch, only in the wordmark and h1 (§A.2, v2). Drop the `api.fontshare.com` entries from `index.html` and the CSP |
| P8 | Packet animation (`requestAnimationFrame` in svg-edges) ignores `prefers-reduced-motion`; only 4 drawers honour it | code | Global rule: reduced motion → no packets, static dashed "flow" stroke, no transitions (§A.6) |
| P9 | "Minhas sessões" for a guest shows "Authentication required" in raw English red | `shots/desktop-04` | An empty state that explains it, with a sign-in CTA and the local sessions list (§B.7) |

---

## 0.5 Leitura e intenção das páginas (v2)

> Lendo isto como: **jogo educativo de system design no navegador para devs júnior/pleno**, linguagem **grimório dark com uma voz de display e o resto quieto**, em **TypeScript vanilla + CSS injetado (Vite)**.

| Página | Intenção | Variação | Movimento | Densidade | Observação |
|---|---|---|---|---|---|
| Landing (nova) | convencer/mostrar | média-alta | médio (uma assinatura: canvas vivo) | baixa | ver `BRIEF-LANDING.md` |
| Quadro de missões | operar (escolher) | baixa | baixo | média | uma coisa grande (próxima missão), resto em lista |
| Briefing / Requisitos | ler | baixa | baixo | média | coluna única, medida ~65ch |
| Canvas | operar | baixa | baixo (só pacotes da simulação, que são dado) | alta | ferramentas por frequência de uso (§B.4) |
| Veredito | ler + decidir o próximo passo | baixa | baixo (selo uma vez) | média | ação principal acima da dobra |

Regra de app: padrão conhecido ganha de novidade. A personalidade mora em poucos lugares (wordmark, h1, runas, selo do veredito, estados vazios e microcopy), não em enfeite repetido em todo painel.

```design-tokens
fonts: Grenze Gotisch, Alegreya Sans, JetBrains Mono
colors: #0a0810, #120e18, #1a1522, #231c2d, #3a3046, #7d6a92, #6e5a33, #ede8f1, #b7aec2, #998fa6, #c493ea, #e2c9f7, #6a2c8c, #3a1d4a, #d8d4e0, #8f9dff, #f0d264, #c8a15a, #4fd69c, #ff9f43, #ff5a6e, #2a1420
radii: 2px, 4px, 10px, 50%
```

---
## A. Princípios e tokens (v2)

Implementação de referência: `mockups/grimoire.css` (o cabeçalho do arquivo resume as regras).

### A.1 Princípios
1. **Nome claro primeiro, tema depois.** Todo botão tem o rótulo comum ("Submeter", "Componentes", "Achados", "Custo/mês"). O nome temático ("Grimório", "Quadro de missões", "Veredito") só em título de tela ou painel. Nunca em placeholder, rótulo de medidor ou botão.
2. **Uma voz de display por tela.** Grenze Gotisch aparece no wordmark e no h1 da tela (na landing, também nos h2). Todo o resto é Alegreya Sans em caixa de frase.
3. **Sem eyebrow, sem caixa alta com tracking.** Nada de texto pequeno acima do título. Categoria, empresa, tier e status vão depois do título ou numa linha de meta. Caixa alta só em sigla (SEV-2, RPS, p99, SLO).
4. **Cor nunca carrega sentido sozinha.** Pressão = barra + % + ms + ícone. Raridade = cor + palavra. Veredito = cor + palavra + ícone.
5. **Raridade ≠ estado.** Raridade pinta moldura e nome da runa. Estado (ok/aviso/quente) vive na barra de vigor, na bandeira e nos números. Aviso é laranja (#ff9f43) pra nunca parecer "amarelo raro".
6. **Um tratamento de superfície.** Preenchimento um degrau acima do fundo + fio de 1px. Sombra só no que flutua (folha, popover, painel sobreposto). Sem bevel interno, sem borda dupla.
7. **Ornamento é raro.** Cantos dourados só em `.g-frame--gold` (veredito e pergaminho da missão). Losango só onde é forma funcional (porta de nó, marcador da linha do tempo).
8. **Nada cobre o canvas sem pedido.** Todo elemento persistente tem slot no grid. Camadas flutuantes são mutuamente exclusivas e fecham com Esc, ✕ ou arrastar.
9. **Número em mono tabular, com unidade**, formatado com `Intl.NumberFormat(locale)`: PT `1.240`, EN `1,240`.

### A.2 Tipografia (Google Fonts, OFL)
| Papel | Família / pesos | Uso | Mín. |
|---|---|---|---|
| Display | **Grenze Gotisch** 600/700 | wordmark; h1 de cada tela (Quadro 40px, mobile 32); landing h1 `clamp(44px, 4.7vw, 68px)` e h2 `clamp(32px, 3.4vw, 44px)` | 24px |
| Texto/UI | **Alegreya Sans** 400/500/700 (+400 itálico) | tudo que se lê: títulos de seção (h2 22, h3 17), botões, abas, rótulos, nome de nó, corpo | 13px rótulo, 15px corpo (landing 17–19) |
| Números/código | **JetBrains Mono** 400/600 | métricas, custo, XP, cronômetro, RPS, tags, ids de tipo | 11px |

Saiu: **Cinzel** (só caixa alta; usada em tudo, era o clichê do tema) e **Cormorant Garamond** itálico (o "lore" em serif itálico é o tell A4).
Link: `https://fonts.googleapis.com/css2?family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400&family=Grenze+Gotisch:wght@600;700&family=JetBrains+Mono:wght@400;600&display=swap`. Fallback: `Georgia, serif` (display), `system-ui` (texto).
Escala (razão ~1,2 pra UI): 12 · 13 · 15 · 17 · 20 · 22 · 24 · 30 · 40 (landing até 68). `line-height` 1.5 corpo, 1.0–1.15 display; `text-wrap: balance` em título, `pretty` em parágrafo.

### A.3 Cor (hex, conferido com `tools/contrast.py`)
Superfícies (neutros puxados pro roxo, **sem glow**): `--g-abyss #0a0810` (página) · `--g-crypt #120e18` (painel) · `--g-stone #1a1522` (input, tile) · `--g-stone-hi #231c2d` (hover).

| Token | Hex | abyss | crypt | stone | stone-hi | Função |
|---|---|---|---|---|---|---|
| `--g-bone` | #ede8f1 | 16,5 | 15,8 | 14,8 | 13,7 | texto principal; **e o fundo da ação principal (pergaminho)** |
| `--g-ash` | #b7aec2 | 9,3 | 8,9 | 8,4 | 7,7 | texto secundário |
| `--g-dust` | #998fa6 | 6,5 | 6,2 | 5,8 | 5,4 | legenda, meta |
| `--g-arcane` | #c493ea | 8,3 | 7,9 | 7,4 | 6,8 | marca: link, aba ativa, XP, aresta, acento de seleção |
| `--g-arcane-hi` | #e2c9f7 | 13,2 | 12,7 | 11,9 | 10,9 | anel de foco, hover de borda |
| `--g-arcane-night` | #3a1d4a | — | — | — | — | fundo de selecionado (bone em cima: 12,0) |
| raridade normal / mágica / rara / única | #d8d4e0 / #8f9dff / #f0d264 / #c8a15a | 13,7 / 8,0 / 13,4 / 8,3 | | | | runas (única também = XP, conquista, custo) |
| estado ok / aviso / quente | #4fd69c / #ff9f43 / #ff5a6e | 10,8 / 9,8 / 6,6 | | | | vigor, veredito, incidente |
| `--g-hot-night` | #2a1420 | — | — | — | — | faixa de incidente (bone 14,3; hot 5,7) |
| `--g-line-iron` | #3a3046 | 1,6 | | | | fio decorativo, nunca único affordance |
| `--g-line-rune` | #7d6a92 | 4,1 | 4,0 | 3,7 | 3,4 | borda de controle (≥3:1, WCAG 1.4.11) |
| `--g-line-gold` | #6e5a33 | — | | | | moldura do veredito (decorativa) |

**Um acento, uma função:** o roxo deixou de ser o botão. A ação principal (uma por tela) é **pergaminho**: `--g-parchment #ede8f1` com tinta `--g-ink #0a0810` (16,5:1), hover branco (19,9:1). O roxo foi do violet de template (`#a77ff0`/`#5b2bb5`, matiz ~262°, com gradiente) pra ametista (matiz ~285°), sólido, e marca seleção, foco, link e XP. Por quê: no fundo roxo-escuro, botão roxo era o elemento de menor contraste da tela; o pergaminho é o mais visível e é coerente com o tema (página do grimório).
Gradiente: nenhum em superfície, botão ou medidor. Única exceção: hachura do XP ganho (codifica dado).

### A.4 Espaço, raio, elevação
- Grade de 4px: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96. Seção da landing 96 (mobile 64); bloco do Quadro 32–40; dentro de painel 8–16.
- Raio por papel: controle 2px · painel/nó 4px · badge 10px · soquete 50%.
- Alvo de toque `--g-touch: 44px`. `.g-btn--sm` (36px) só com ponteiro fino; com `pointer: coarse` **ou** ≤900px vira 44. Link fora de frase usa `.g-link` (44 de altura).
- Elevação: só `--g-float` (0 16px 40px rgba(0,0,0,.6)) em camada flutuante.

### A.5 Ornamento
- **Moldura dourada** `.g-frame--gold` com 4 cantos (um data-URI de 16px espelhado): só veredito e pergaminho da missão.
- **Portas** de nó = losango de 10px. **Soquete** da runa = círculo sólido. **Marcador** da linha do tempo = losango de 9px.
- **Fundo:** sólido. A grade de 32px a 8% só no canvas (é workspace de alinhamento).
- **Motivo-assinatura:** a pequena espiral áurea (geometria própria) no wordmark e no ícone de XP. Níveis seguem Fibonacci ×100 (FEATURES F3).
- Removidos na v2: fio em gradiente depois do título (`.g-title`), divisor com losango, glows radiais do `body`, bevel interno dos painéis, cantos em todo card.

### A.6 Estados e movimento
| Estado | Tratamento |
|---|---|
| hover (só em elemento interativo) | borda → `--g-arcane-hi`, fundo → stone-hi (150ms, `background-color`/`border-color`) |
| focus-visible | `0 0 0 2px abyss, 0 0 0 4px arcane-hi` |
| selecionado / pressionado | `aria-selected/pressed=true` → fundo arcane-night + borda ametista; nó selecionado com contorno de 2px arcane-hi |
| desabilitado | 45% + `aria-disabled`, texto ≥3:1 |
| nó ok / aviso / quente | barra verde / laranja / vermelha + `%` + `ms`; quente ganha borda + contorno vermelho e bandeira "Gargalo" (sem glow difuso) |
| nó amaldiçoado (alvo do desastre) | contorno tracejado vermelho 6px fora + ícone de corrente quebrada na bandeira |
| carregando (juízes) | texto de progresso + anel enchendo; movimento reduzido → anel parado + texto |

Movimento: 150–250ms `cubic-bezier(.22,1,.36,1)`, só opacity/transform/cor. Pacotes nas arestas: movimento reduzido → sem pacote, aresta tracejada parada. Na landing a única animação é o canvas vivo (pacotes + reação ao slider). Level-up: brilho único de 600ms; reduzido → nada.

### A.7 Mapeamento pra implementação
- `client/src/theme/global.css` recebe os tokens `--g-*` da v2. **Mantém `--sdq-*` como alias** (ex.: `--sdq-accent: var(--g-arcane)`) pra os ~35 estilos injetados migrarem aos poucos.
- `client/src/theme/tokens.ts`: atualiza `SDQ_COLORS` (ver testes que fixam `#f5c451`, `#ff5c7a`, `#a77ff0`, `#060509` no PLAN A0); adiciona `RARITY_COLORS`, `CATEGORY_RARITY`, `STATE_COLORS`, `PARCHMENT`.
- `client/src/theme/runes.ts` (sprite) e `client/src/theme/ornaments.ts` (`frame(el, { gold: true })`, só usado no veredito e no briefing).
- **Paletas (AD-144):** as cores `--g-*` saem de `client/src/theme/palettes.ts` (Ametista é a tabela de A.3) e viram `palettes.css` com `npm run palettes:css`. Fora de `theme/`, cor é `var(--g-…)` ou `color-mix(in srgb, var(--g-…) N%, transparent)`; `no-loose-colors.lint.test.ts` barra hex e rgba de marca (exceções: landing, papel do post-it).
- Lint simples no CI (opcional, barato): falhar se aparecer `text-transform: uppercase` com `letter-spacing` ≥ .08em, `Cinzel`, `Cormorant`, `linear-gradient` fora de `blueprint/` e `xp`. É o detector da skill reduzido ao que vale pra este projeto.

---
## B. Screen map (desktop 1280–1568, mobile 390)

Global shell: `#app` stays a full-viewport host. Screens are DOM overlays (AD-003). Desktop breakpoints: **≥1280** full layout; **1024–1279** palette collapses to an icon column (56 px) with names in tooltips; **≤768** mobile (AD-023). The 1568 cap: content `max-width: 1240px` on library pages; the canvas uses the full width.

### B.0 Landing (nova) · `ui/landing.ts` · mockup `landing-*`
Brief, frase dos 3 segundos, material real e rascunho em `BRIEF-LANDING.md`. Resumo da estrutura:
1. **Topo:** wordmark · EN|PT · "Entrar com Google" (fantasma). Sem navegação.
2. **Hero 5/7:** h1 "Desenhe sistemas. Veja onde eles quebram." + apoio factual (o que é, 500→80 mil RPS, dois juízes de IA) + **[Jogar agora, sem login]** (principal, 56px) + [Entrar com Google] + linha "Grátis e de código aberto. Sem login, seu progresso fica salvo neste navegador…". À direita, **o canvas do jogo, vivo**, sangrando pela borda: grafo do tutorial com os números da simulação real e um slider de tráfego (500 → 80.000, escala log) que a pessoa arrasta; a frase embaixo diz quem é o gargalo, em `aria-live`.
3. **"Uma missão, do enunciado à nota":** 4 passos numerados (o processo é sequencial de verdade) com conteúdo real do Encurtador de URL: métricas, requisitos, runas, veredito 85/100 com a frase real dos juízes. Larguras 3/3/4/3; mobile empilhado.
4. **"O que tem lá dentro":** lista de fatos em 2 colunas, número em mono: N missões · N componentes · N falhas (contadas do código: `listProblems()`, catálogo, `listChaosEvents()`) · 2 modos · PT/EN · mentor BYOK. Sem card, sem ícone.
5. **Fechamento:** "A primeira missão leva uns 20 minutos." + [Jogar agora, sem login].
6. **Rodapé:** código no GitHub.
Mobile: título e as duas ações no primeiro viewport; canvas em layout vertical com nó compacto; slider com 44px de alvo.
Implementação: o canvas da landing roda o **motor real** (`evaluateSimulation` de `@sdq/shared`) sobre o grafo do tutorial, renderizado com o mesmo `node-card`/`svg-edges` do jogo em modo só-leitura. Nada de número fixo em produção. testids: `landing`, `landing-play-guest`, `landing-signin`, `landing-traffic`, `landing-locale-en|pt-BR`.

### B.1 Quadro de missões (`ui/problem-library.ts`) · mockup `home-*`
Vem **depois** da landing (ou direto, pra quem já entrou antes). Desktop:
```
(espiral) System Design Quest      [4] Convidado · Artífice ▓▓▓▓░ 640/800   [EN|PT] [Crônicas] [Entrar com Google]
Quadro de missões   4 de 27 concluídas                                         ← h1 Grenze + contagem em mono
Continue de onde parou                                                          ← h2 de verdade, não eyebrow
┌ Rate Limiter  Stripe ───────────────────────────────┐   Laboratório livre
│ descrição real (2 linhas)                          │   Canvas sem missão…
│ É a próxima da trilha: você passou no Encurtador…  │   [Abrir laboratório]
│ ◆ Fácil  ~20 min  +100 XP  ◎ Teto $900/mês         │
│ [ Praticar ]  [⌛ Speedrun]                         │   ← o único botão principal da tela
└────────────────────────────────────────────────────┘
[Todas 27] [Não concluídas] [◎ Com teto de custo]
◆ Fácil ▓▓▓░░ 3 de 7 ───────────────────────────────────────────────────────────
  Encurtador de URL Bit.ly Tutorial   hashing · cache · kv   ~20 min  +100 XP  ✓85   [⌛ Speedrun] [♛]
  Rate Limiter Stripe                 token-bucket · …       ~20 min  +100 XP  ◎$900 [⌛ Speedrun] [♛]
  …
◆ Médio ▓░░░ 1 de 10 (3 linhas + "Mostrar as outras 7")
◆ Difícil 0 de 10 (recolhido, com a recomendação de passar num Fácil antes)
Ver apresentação · Código no GitHub
```
- **Linha = link.** O título é um `<a>` cuja área (`::after`) cobre a linha inteira e abre o briefing em Praticar. Speedrun é botão fantasma com ícone; Ranking é só ícone com `aria-label="Ranking do <missão>"`. Hover só na linha (que faz algo).
- **"Continue de onde parou":** próxima não concluída por `orderInTrack`; primeira visita mostra o Encurtador de URL com "Tutorial guiado" e um link "Já sei o básico: ver todas" (isso substitui as 3 telas do `onboarding.ts`; a escolha iniciante/experiente vira esses dois caminhos).
- **Dificuldade = seção**, com barra e "N de M" no cabeçalho. Os chips de dificuldade saíram (eram duplicados).
- Empresa depois do título, em cinza. Melhor nota = selo verde + número. Teto de custo = moeda dourada + valor.
- Mobile: brasão vai pra segunda linha do topo; Crônicas só ícone (`aria-label`); "Entrar com Google" vai pro menu do brasão; linha da missão em 2 linhas (título / meta) com Speedrun + Ranking à direita (44px); filtros rolam na horizontal.
- testids mantidos: `problem-library`, `problem-study-<id>` (agora no `<a>` da linha), `problem-speedrun-<id>`, `problem-ranking-<id>`, `library-sandbox-cta`, `library-open-sessions`, `locale-en|pt-BR`, `library-progress`. Novos: `library-next`, `library-next-study`, `library-act-<easy|medium|hard>`, `library-intro-link`.

### B.2 Briefing — Pergaminho da missão (`ui/briefing-panel.ts`)
A centred gold-cornered frame, max 760 px. Title h1 (Grenze) with the company after it in grey → description in body font → **metrics as stat tiles** (DAU, Read RPS, Write RPS, R/W, Storage) with `?` glossary buttons kept (44 px hit area) → **"Recompensa"** row: +XP, est. time, **Teto de custo** (if any) with a one-line explanation "Seu desenho será avaliado a N RPS; acima do teto = reprovado/penalizado" → tags → primary "Aceitar missão" (keep `briefing-start`).
Mobile: single column, sticky bottom CTA.

### B.3 Requirements — Juramentos (`ui/requirements-panel.ts`)
Two framed columns, FR / NFR (stacked on mobile). Suggestions become **chips with "+"** that move into the list when tapped (tests: `requirement-suggestions`). Each item is a row with an inline-editable text + a 44 px remove button. Inputs on `--g-stone` with a `--g-line-rune` border. Primary CTA "Ir para o canvas" (`requirements-advance`). The existing warning (`requirements-warning`) becomes a warn-orange inline note, never blocking.

### B.4 Canvas — Mesa de runas (`session/phase-navigation.ts` + `ui/*` + `blueprint/*`) · mockup `canvas-*`
v2: o layout foi refeito pelo **fluxo de quem desenha** (pedido do dono). Justificativa de cada mudança de posição, com antes/depois, em `AUDIT.md` → "Canvas: mudanças de posição" e `audit/compare-canvas-{d,t,m}.png`.

Desktop ≥1280 (grid, nada `position: fixed` sobre o desenho):
```
┌ barra 56px ────────────────────────────────────────────────────────────────────────────────────┐
│ [←] Encurtador de URL [Problema] │ [↶][↷]            Custo/mês $1.240/$1.500 ▓▓▓▏ │ [⌛07:42] [Versões 3] [⋯] [⚖ Submeter] │
├──────────┬─────────────────────────────────────────────────────┬────────────────────────────────┤
│ Grimório │ ▌Incidente: queda de instância no App Server  T+00:41│ [Incidente][Achados 4][Métricas][Mentor] ✕ │
│ busca    ├─────────────────────────────────────────────────────┤  conteúdo da aba                │
│ escolas  │                     canvas                          │  (stats, linha do tempo,        │
│  runas   │                                                     │   achados, mentor, componente   │
│ 248px    ├─────────────────────────────────────────────────────┤   selecionado)                 │
│          │ [■ Parar][1×] Tráfego ▭ 8.000 RPS [Carga 90/10] │ Acima da capacidade. Aguenta até 6.000 RPS; gargalo: App Server │ − 82% + ⤢ │
└──────────┴─────────────────────────────────────────────────────┴────────────────────────────────┘
```
- **Barra da sessão** = o que é da sessão. Esquerda: voltar, título (ellipsis com `title`), Problema (diálogo com enunciado + requisitos; substitui a aba vertical "PROBLEM"), desfazer/refazer com atalho no tooltip. Direita: status (custo/mês, cronômetro no Speedrun) e ações (Versões, ⋯ com Compartilhar/Configurações/Exportar/Ver apresentação, **Submeter** como botão principal no canto fixo).
- **Faixa da simulação** (embaixo do canvas, `dockSlot`): Simular/Parar, velocidade (botão que alterna 1×/2×/5×), slider de tráfego com valor em mono, botão Carga (popover com leitura/escrita, usuários, SLO), **leitura de capacidade** (`findHeadroom`: "Aguenta até N RPS; gargalo: X", vermelho "Acima da capacidade" quando passa) em `aria-live="polite"`, e zoom (− % + enquadrar).
- **Faixa do incidente** (`incidentSlot`, só durante incidente): empurra o canvas, nunca cobre nó; clique abre a aba Incidente.
- **Painel à direita** (380px, `panelSlot`), abas: Desastre (antes "Caos"; vira **Incidente** durante um) · **Achados** (com contador; antes "Presságios" dentro de outro drawer) · Métricas · Mentor. Selecionar um nó abre a aba **Componente** (réplicas com stepper de 44px, config, apagar). Recolhe com ✕ e reabre pelo trilho. Carga saiu do trilho (foi pra faixa).
- **Grimório** (paleta): título temático, contagem "27 componentes", busca "Buscar componente (ex.: cache)", escolas com a palavra da raridade, itens de 40px, dica de teclado no rodapé.
- **Nó-runa:** soquete + glifo · nome (cor da raridade) · tipo em caixa de frase · vigor `62% · 12ms` · stepper `− ×3 +` (só com ponteiro fino) · tag de config. Quente = borda + contorno vermelho + bandeira "Gargalo". Selecionado = contorno arcane-hi.
- **Rótulo de aresta:** uma pílula por aresta com intenção + RPS ("READ 7.2k/s"), deslocada pela normal (§B.6); corda curta → só intenção.

1101–1279: Grimório vira coluna de ícones (64px, nome no tooltip). ≤1100: painel recolhe num trilho de 64px com ícone + rótulo; aberto, fica por cima do canvas com sombra (foi pedido).

Toque / ≤900 (inclui tablet retrato):
```
barra 52: [←] Título (ellipsis) · $1,2k/1,5k [⋯]           ← Problema, Versões, Compartilhar no ⋯
faixa do incidente (só se houver)
canvas com fit-to-view; < 60% de zoom → zoom semântico (runa, nome, carga legíveis)
faixa da simulação: [■] Tráfego ▭ 8.000 RPS / "Acima da capacidade. Aguenta até 6.000; gargalo: App Server"
barra de abas 5×: [Componentes] [Painéis ④] [Desfazer] [Refazer] [Submeter]   + safe-area
```
- Componentes e Painéis abrem como **folha de baixo** (70dvh, alça, scrim), mutuamente exclusivas; nunca abrem sozinhas (exceção: incidente começa → badge pisca uma vez, folha não abre).
- O stepper some do nó no toque; réplicas no painel Componente (44px).
- Some o trilho de FABs (resolve o P3 na raiz) e `--sdq-fab-stack-base` deixa de existir.

### B.5 Veredito (`ui/result-panel.ts`, `ui/session-confirm-modal.ts`) · mockup `result-*`
Desktop: duas colunas. **Esquerda (380px, moldura dourada, sticky):** selo + "Aprovado" (Alegreya 700, cor + ícone + palavra) + nota em mono → citação do resumo com atribuição ("Resumo dos dois juízes") → status inline "Salvo nas suas Crônicas. Desfazer" (substitui o modal) → **[Próxima missão: Rate Limiter]** (principal) · [Voltar ao canvas] [Tentar de novo] · links Quadro de missões / Crônicas → XP como `<details>` ("+95 XP · ver a conta", barra com a hachura do ganho e nível visíveis) → conquista (ícone + "Conquista: <nome>" em caixa de frase) → custo vs teto. **Direita:** abas Resumo · Críticos (n) · Melhorias (n) · Requisitos · Debate (rolam na horizontal). Item de feedback = ícone + título + palavra da severidade + "Como melhorar / Por quê" (dl), separados por fio, **sem listra lateral**.
Mobile: coluna única; barra fixa embaixo com [Voltar ao canvas] [Próxima missão]; "Tentar de novo · Quadro · Crônicas" como links de 44px no fim. A moldura do veredito é `position: relative` (no `static` os cantos iam pro viewport).
"Próxima missão" = próxima não concluída por `orderInTrack`, depois dificuldade. Escondida no Laboratório.
testids mantidos (`judge-sidebar`, `result-panel`, `result-verdict-badge`, `result-score`, `result-summary`, `result-next-step`, `result-open-sessions`, `result-details-toggle`) + novos `result-nav-next|canvas|retry|library`, `result-xp`, `result-achievements`, `result-budget`, `result-saved-undo`.

### B.6 Edge labels off the line (`blueprint/svg-edges.ts`)
The algorithm runs in the mockup's inline script and is ready to port:
```ts
const m = pointOnEdgeCurve(from, to, 0.5);
const d = tangentOnEdgeCurve(from, to, 0.5);            // derivative of the same cubic
const len = Math.hypot(d.x, d.y) || 1;
let n = { x: -d.y / len, y: d.x / len };                // unit normal
if (n.y > 0) n = { x: -n.x, y: -n.y };                  // intent pill prefers the upper side
const OFF = 16;                                         // half pill height + 7px gap
intentPill.center = { x: m.x + n.x * OFF, y: m.y + n.y * OFF };
rpsText.center    = { x: m.x - n.x * OFF, y: m.y - n.y * OFF };  // opposite side
```
- RPS text gets `paint-order: stroke; stroke: abyss; stroke-width: 4px` (halo), so a crossing edge never makes it unreadable.
- Short chords (`hypot(to-from) < 120px`): hide the RPS text and show it in the edge tooltip/selection. The intent pill stays.
- **v2:** intent and RPS live in **one pill** on the upper side of the normal ("READ 7.2k/s"); edges without intent show only the RPS pill; short chords show only the intent. Two separate labels collided on steep curves (`audit/before/canvas-d.png`). Also hide a pill whose box intersects a node box (cheap AABB test in `edgeLabelAnchors`).
- Export `tangentOnEdgeCurve` and a pure `edgeLabelAnchors(from, to)` → unit-testable. Test: the anchor's distance to the curve is ≥ 12 px for 0°, 45° and 80° slopes.

### B.7 Minhas sessões — Crônicas (`ui/sessions-dashboard.ts`)
Header (h1 "Crônicas" in Grenze) with crest and filters (Aprovadas / Parciais / Reprovadas / Em progresso as chips with counts). List rows: quest title, tier, mode, date, score seal, cost (if budget), and actions (Continuar, Ver veredito, Comparar ↔ when ≥2 sessions exist for the same problem). Guest: "Suas crônicas estão salvas só neste navegador. Entre com Google para guardá-las na nuvem e no ranking." plus `[Entrar com Google]`, and the local list still renders (fixes **P9**). Mobile: rows become cards; filters scroll horizontally.

### B.8 Ranking — Salão (`ui/leaderboard-panel.ts`)
A modal frame (desktop 720 px, mobile full-screen sheet). Table: `#` (top 3 get gold/silver/bronze-tinted diamonds, still with the number), Jogador (+ level badge when known), Tempo (mono), Nota (mono). The player's own row is highlighted with an arcane border. Empty state: "Ninguém selou esta missão no speedrun ainda." Close with Esc, a 44 px close button and backdrop tap.

### B.9 Mentor IA — Sábio (`ui/mentor-panel.ts`)
A drawer (desktop) or sheet (mobile) with the sage icon. Action chips become a 2-column grid of 44 px buttons (Avaliar · Dica · Gargalos · Como melhorar · Estou esquecendo algo? and, during an incident, **Revisar postmortem**). Answer card: title in Alegreya 700, body in Alegreya 16 px/1.55, findings referenced as small rune chips that highlight the node on hover/focus. "Usar a minha IA" (BYOK, AD-042) stays a disclosure at the bottom with a lock icon. Copy keeps the "a chave fica no seu navegador" assurance.

### B.10 New screens for the features (wireframes; specs in FEATURES.md)
- **Versões / Comparar** (F2): the "Versões" button opens a drawer with `[Selar versão atual]` + a list (name, time, score seal if judged, mini-thumbnail of rune dots). Pick two → **Comparar** overlay: two columns (A | B) with mini maps, rows Headroom ×, Gargalo, p50/p99 leitura, p99 escrita, Disponibilidade, Custo/mês, Nota. A ▲ marks the better side (colour + arrow + "melhor" in the sr-text). Actions: `Restaurar A`, `Restaurar B` (undoable). Mobile: a metric table with A/B columns plus a segmented control to see each map.
- **Incidente** (F4): the drawer from the mockup. Postmortem = a full-screen scroll-frame form (template sections, timeline prefilled, read-only metrics) → "Enviar ao Sábio" → grade card (S/A/B/C/D + rubric checklist + optional AI comment) → XP.
- **Perfil / Conquistas** (F3): from the crest. Level, title, Fibonacci XP track, achievements grid (locked ones in greyscale with the requirement text, never hidden), "Sincronizado com sua conta" status.

---

## C. Component → rune (glyph + rarity)

Source of truth: `tools/runes.py` → `mockups/runes.svg` (sprite), `mockups/runes.json`, gallery `mockups/runes.html` / `runes-desktop.png`.

Rule: **rarity follows category** and encodes *operational weight*, so it teaches something instead of being random:

| Category (PT/EN) | Stone outline | Rarity | Why |
|---|---|---|---|
| Cliente / Client | circle (portal) | **Normal** | where requests come from; no state, no cost |
| Observabilidade / Observability | almond eye | **Normal** | passive sinks; never on the critical path |
| Borda / Edge | hexagon (watchtower) | **Magic** | managed, global, cheap per request |
| Tráfego / Traffic | diamond (crossroads) | **Magic** | stateless distributors |
| Segurança / Security | shield | **Magic** | stateless gatekeepers |
| Computação / Compute | chamfered square (forge) | **Rare** | where capacity is bought: replicas = money |
| Mensageria / Messaging | arch | **Rare** | durability, ordering, backlog |
| Dados / Data | gem | **Unique** | state: hardest to scale, most expensive, SPOF-prone |

Inner marks (24 grid, 1.6 px stroke, `currentColor`):
client_web window · client_mobile phone · dns signpost · cdn globe · load_balancer fork 1→3 · api_gateway arch-door · rate_limiter hourglass · reverse_proxy ⇄ · websocket_gateway zig-zag · app_server gear-ring · microservice three blocks · serverless bolt · worker hammer · auth_service key · waf crenellated wall · cache_redis four-point star · sql_db stacked discs · nosql_db 2×2 dots · object_storage chest · search_engine lens · message_queue ››› · kafka log bars · pub_sub broadcast arcs · notification bell · monitoring pulse · logging lines.

Tooltip (palette + node hover): `Load Balancer — Runa Mágica · Tráfego` / `Load Balancer — Magic Rune · Traffic`, followed by the existing description/whenToUse.

Code: `CATEGORY_RARITY: Record<ComponentCategory, Rarity>` in `libs/shared/src/catalog/component-catalog.ts` (shared, so the mentor and docs can use it). `RARITY_COLORS` in `client/src/theme/tokens.ts`. Delete the two divergent `CATEGORY_COLORS` maps (P6).

---

## D. Copy and terms (PT / EN)

How i18n works today: `client/src/i18n/catalog-en.ts` defines the `UiStringKey` union + `UiCatalog`. `catalog-pt-BR.ts` must implement every key (a type error otherwise). Use `t(key)` / `tReplace(key, vars)`; components re-render on `sdq:localechange` (AD-024). Problem copy lives in `libs/shared` (`copy-en.ts`, `localize-problem.ts`). Chaos labels have `labelEn/labelPt` in `failure-catalog.ts`. Some strings are still hardcoded (e.g. sim `Stop/Start`, "Achados", "Métricas" FAB labels, briefing "Read RPS (pico)") and should move into the catalog as they are restyled.

Rule (AD-024): industry jargon stays English in both locales (Load Balancer, p99, SLO, RPS, postmortem, headroom). Theme words are used for titles; functional labels stay plain.

| Concept | Functional label PT | Functional label EN | Themed title PT | Themed title EN | Key (new unless noted) |
|---|---|---|---|---|---|
| Problem library | Missões | Quests | Quadro de missões | Quest board | `library.title` (existing) |
| Problem | Missão | Quest | — | — | `quest.noun` |
| Difficulty easy/med/hard | Fácil / Médio / Difícil | Easy / Medium / Hard | Ato I / II / III · Tier I/II/III | Act I/II/III · Tier I/II/III | `library.act.*`, `quest.tier.*` |
| Practice / Speedrun / Sandbox | Praticar / Speedrun / Laboratório livre | Practice / Speedrun / Free lab | — | — | existing `library.action.*` |
| Briefing | Briefing | Briefing | Pergaminho da missão | Quest scroll | `briefing.title` |
| Start | Aceitar missão | Accept quest | — | — | `briefing.start` |
| Requirements | Requisitos | Requirements | Juramentos | Oaths | `requirements.title` |
| Palette | Componentes | Components | Grimório | Grimoire | `palette.title` |
| Component | Componente | Component | Runa | Rune | `rune.noun` |
| Rarity | Normal / Mágica / Rara / Única | Normal / Magic / Rare / Unique | — | — | `rarity.*` |
| Findings | Achados | Findings | — (v2: aba "Achados"; "Presságios" saiu) | — | `findings.title` |
| Live metrics | Métricas | Metrics | Oráculo | Oracle | `metrics.title` |
| Chaos Lab | Desastre | Disaster | — (nome direto de propósito; antes "Caos" / "Chaos", ver CANVAS-V2 §9) | — | `chaos.fab`, `panel.chaos`, `chaos.labTitle` |
| Workload | Carga | Load | — | — | existing |
| Mentor | Mentor | Mentor | Sábio | Sage | `mentor.title` |
| Submit | Submeter | Submit | — (v2: o botão diz só "Submeter") | — | `submit.cta` |
| Judges | Juízes | Judges | Veredito dos juízes | The judges' verdict | `result.title` |
| Verdict PASS/PARTIAL/FAIL | Aprovado / Parcial / Reprovado | Passed / Partial / Failed | — | — | existing |
| Next quest | Próxima missão | Next quest | — | — | `result.nav.next` |
| Back to canvas / Retry | Voltar ao canvas / Tentar de novo | Back to canvas / Try again | — | — | `result.nav.*` |
| Sessions | Minhas sessões | My sessions | Crônicas | Chronicles | `sessions.title` (existing) |
| Ranking | Ranking | Leaderboard | Salão | Hall | existing |
| XP / Level | XP / Nível | XP / Level | — | — | `xp.*`, `level.*` |
| Level titles | Aprendiz · Artífice · Arquiteto · Mestre-arquiteto · Arquimago · Lenda | Apprentice · Artisan · Architect · Master Architect · Archmage · Legend | — | — | `level.title.*` |
| Achievements | Conquistas | Achievements | Feitos | Deeds | `achievements.*` |
| Cost budget | Teto de custo · Custo/mês | Cost cap · Cost/month | — (v2: "Tesouro" saiu do medidor) | — | `budget.*` |
| Snapshot / Compare | Versões · Selar versão · Comparar | Versions · Seal version · Compare | — | — | `versions.*` |
| Incident | Incidente | Incident | — | — | `incident.*` |
| Timeline | Linha do tempo | Timeline | — | — | `incident.timeline` |
| Acknowledge | Reconhecer alerta | Acknowledge alert | — | — | `incident.ack` |
| Postmortem | Postmortem | Postmortem | Crônica do incidente | Incident chronicle | `postmortem.*` |
| Error budget | Orçamento de erro | Error budget | — | — | `incident.errorBudget` |

Microcopy guidelines: second person, short, informal-but-precise (it matches the owner's tone). An error says what happened plus what to do ("Não conseguimos falar com o servidor. Suas crônicas seguem salvas neste navegador."). Never show raw backend messages (P9).

### D.1 Copy nova da v2 (PT / EN)
Voz: segunda pessoa, curta, informal-precisa, fato concreto. Sem "solução completa", "potencialize", "tudo em um só lugar", "sem complicação", "comece agora" (ver `references/copy.md` da skill). Chaves novas entram em `catalog-en.ts` (união `UiStringKey`) e `catalog-pt-BR.ts`.

| Chave | PT | EN |
|---|---|---|
| `landing.title` | Desenhe sistemas. Veja onde eles quebram. | Design systems. Watch where they break. |
| `landing.lede` | Um jogo de system design no navegador. Você monta a arquitetura com load balancer, cache, fila e banco, e o simulador joga de 500 a 80 mil requisições por segundo nela. No fim, dois juízes de IA dão a nota e dizem o que melhorar. | A system design game in the browser. You build the architecture with load balancers, caches, queues and databases, and the simulator throws 500 to 80,000 requests per second at it. Then two AI judges grade it and tell you what to fix. |
| `landing.playGuest` | Jogar agora, sem login | Play now, no sign-in |
| `auth.signIn` (existe) | Entrar com Google | Sign in with Google |
| `landing.fine` | Grátis e de código aberto. Sem login, seu progresso fica salvo neste navegador. Com login, vai pra nuvem e você entra no ranking. | Free and open source. Without signing in, your progress stays in this browser. Sign in to sync it and join the leaderboard. |
| `landing.stage.caption` | Encurtador de URL · a primeira missão | URL Shortener · the first quest |
| `landing.stage.traffic` | Tráfego | Traffic |
| `landing.stage.bottleneck` | {node} é o gargalo: {reason}. | {node} is the bottleneck: {reason}. |
| `landing.stage.ok` | Tudo dentro da capacidade. | Everything within capacity. |
| `landing.flow.title` | Uma missão, do enunciado à nota | One quest, from brief to grade |
| `landing.flow.1..4` | Leia o problema · Liste os requisitos · Monte e rode a simulação · Receba a nota | Read the problem · List the requirements · Build and run the simulation · Get your grade |
| `landing.facts.title` | O que tem lá dentro | What's inside |
| `landing.close` | A primeira missão leva uns 20 minutos. | The first quest takes about 20 minutes. |
| `library.title` (muda) | Quadro de missões | Quest board |
| `library.next.title` | Continue de onde parou | Pick up where you left off |
| `library.next.why` | É a próxima da trilha: você passou no {prev} com {score}. | Next on the track: you passed {prev} with {score}. |
| `library.next.first` | Primeira vez? Comece por aqui, com o passo a passo ligado. | First time? Start here, with the walkthrough on. |
| `library.next.skip` | Já sei o básico: ver todas | I know the basics: show all |
| `library.act.count` | {done} de {total} | {done} of {total} |
| `library.showMore` | Mostrar as outras {n} missões | Show the other {n} quests |
| `library.introLink` | Ver apresentação | See the intro |
| `canvas.problem` | Problema | Problem |
| `canvas.capacity.ok` | Aguenta até {rps} RPS; gargalo: {node}. | Holds up to {rps} RPS; bottleneck: {node}. |
| `canvas.capacity.over` | Acima da capacidade. | Over capacity. |
| `canvas.load` | Carga | Load |
| `canvas.fit` | Enquadrar | Fit to view |
| `canvas.panels` | Painéis | Panels |
| `palette.search` | Buscar componente (ex.: cache) | Search components (e.g. cache) |
| `panel.findings` | Achados | Findings |
| `result.quoteBy` | Resumo dos dois juízes | Summary from both judges |
| `result.saved` | Salvo nas suas Crônicas. | Saved to your Chronicles. |
| `result.xp.details` | ver a conta | see the math |

Ajustes de copy existente: eventos do painel Desastre em PT usam `labelPt` sempre ("Queda de instância", não "Instance Crash"); feedback nunca mostra nome de campo de código ("topologyRole"); conquistas em caixa de frase ("Mão leve no tesouro"); nada de abreviação em rótulo ("Requisições com erro", não "Req. falhas").

---

## E. Registro de decisões

### 2026-12-04 — Display: Grenze Gotisch uma vez por tela; Cinzel e Cormorant saem
- Contexto: a v1 usava Cinzel (só caixa alta, tracking largo) em título, aba, rótulo, tier, empresa e rail, e Cormorant itálico como "lore". O detector achou 20 eyebrows/caixa alta e 4 serif itálico; renderizado, nada tinha hierarquia.
- Decisão: Grenze Gotisch 600/700 no wordmark e no h1 de cada tela (landing também nos h2); Alegreya Sans em caixa de frase no resto; caixa alta só em sigla.
- Porquê: mantém a voz dark fantasy num lugar só e devolve a hierarquia por tamanho e peso.
- Não faça: Grenze em corpo, botão, aba ou dado; trocar por outra fonte "medieval" em caixa alta; serif itálico como "lore".
- Páginas: ambas · Refs: `AUDIT.md` itens 4 e 10.

### 2026-12-04 — Ação principal = pergaminho; roxo vira ametista e marca seleção
- Contexto: botão roxo em gradiente sobre fundo roxo-escuro, acento `#a77ff0` (vizinho do violet do Tailwind), glows radiais no fundo.
- Decisão: uma ação principal por tela em `--g-parchment` sólido com tinta escura; roxo `#c493ea` sólido pra foco, seleção, link, aba ativa, XP; fundo sólido.
- Porquê: maior contraste da tela na ação certa; o roxo continua sendo a marca sem ser o template.
- Não faça: gradiente em botão/superfície; segundo botão pergaminho na mesma tela; voltar pro violet `#7c3aed/#8b5cf6/#a78bfa`.
- Páginas: ambas.

### 2026-12-04 — Um tratamento de superfície; cantos dourados só no que é único
- Decisão: painel = preenchimento + fio 1px; sombra só em camada flutuante; `.g-frame--gold` só em veredito e pergaminho.
- Porquê: cantos em todo painel + bevel + sombra eram o clichê do tema e borda dupla (E11).
- Não faça: cantos em card de lista, aba, drawer, tooltip.

### 2026-12-04 — Sem eyebrow; nome temático só em título
- Decisão: nenhum texto pequeno acima de título; empresa/tier/status depois do título. Botão, placeholder e rótulo de medidor sempre com o nome comum.
- Porquê: regra do dono (rótulo comum visível) + tell A1.

### 2026-12-04 — Quadro de missões: uma coisa grande + listas por dificuldade
- Contexto: grid 3×2 de cards iguais com "Praticar" principal em todos.
- Decisão: bloco "Continue de onde parou" com o único botão principal; dificuldade como seção; linha inteira abre a missão; Speedrun fantasma, Ranking só ícone.
- Não faça: voltar pro grid de cards iguais; carimbar botão principal em cada item.
- Páginas: app.

### 2026-12-04 — Landing antes do Quadro, com regra de pular
- Decisão: primeira visita vê a landing; "Jogar agora, sem login" ou "Entrar com Google" grava `sdq-intro-seen=1`; visitas seguintes (chave, login ou sessão local) vão direto ao Quadro; `/?intro=1` reabre ("Ver apresentação"). O onboarding de 3 telas sai.
- Porquê: não despejar o Quadro em quem nem sabe o que é o jogo; não atrasar quem já joga.
- Refs: `BRIEF-LANDING.md`, PLAN fase L.

### 2026-12-04 — Canvas organizado por frequência de uso
- Decisão: simulação + leitura de capacidade numa faixa presa sob o canvas; desfazer/refazer e Submeter na barra do topo; painéis numa coluna com abas (Achados ganha aba própria); incidente como faixa que empurra o canvas; no mobile, barra de 5 abas rotuladas e folhas sob demanda, sem trilho de FABs.
- Porquê: o controle fica colado no que ele afeta; nada cobre o desenho sem pedido. Detalhe e antes/depois: `AUDIT.md`.
- Não faça: botão flutuando sobre o canvas; banner por cima de nó; drawer que abre sozinho.
- Páginas: app.

### 2026-12-04 — Zoom semântico abaixo de 60%
- Decisão: com enquadramento < 0,6, o nó mostra só runa, nome e carga em tipo grande (em unidades do mundo), e esconde tipo, stepper e tags.
- Porquê: no mobile o fit-to-view deixava texto em ~5px.

---

## F. Faça / Não faça (resumo pro dia a dia)

| Faça | Não faça |
|---|---|
| Rótulo comum no botão, tema no título | "Submeter ao Conclave", "Buscar runa…" |
| Grenze só no h1/wordmark | Cinzel/caixa alta com tracking em rótulo, aba, tier |
| Um botão pergaminho por tela | Botão roxo em gradiente; dois principais brigando |
| Empresa e tier depois do título | Texto pequeno acima do título |
| Lista quando os itens têm o mesmo peso | Grid de cards iguais com ícone |
| Fio de 1px **ou** sombra (só se flutua) | Borda + bevel + sombra no mesmo painel |
| Cantos dourados no veredito | Cantos em todo painel |
| Número real do produto (27, 26, 19, 500→80k) | Contador de usuários, depoimento, logo "trusted by" |
| Animação que é dado (pacote, gargalo) | Fade-up em seção, pulso, glow |
| `labelPt` do catálogo em PT | Inglês solto no meio do PT, nome de campo de código |
