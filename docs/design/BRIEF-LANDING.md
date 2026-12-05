# BRIEF: landing do SDQ (fase 1 e 2 da ui-humanizer)

> Nota de versionamento: este arquivo vive em `docs/design/`. As pastas `shots/` (prints de produção de 2026-12-04) e `audit/` (screens antes/depois da auditoria) citadas abaixo **não foram versionadas** (tamanho); os mockups finais estão em `mockups/` e os scripts em `tools/`.

Data: 2026-12-04. Mockup: `mockups/landing.html`, PNGs `mockups/landing-desktop.png`, `landing-desktop-full.png`, `landing-mobile.png`, `landing-mobile-full.png`.

## 1. O que é, pra quem, o que a pessoa faz aqui

- **O que é:** System Design Quest, um jogo no navegador em que a pessoa monta a arquitetura de um sistema real (encurtador de URL, chat, Netflix...) com componentes de verdade, e um motor de simulação joga tráfego nela e mostra onde ela quebra. No fim, dois juízes de IA dão nota e feedback.
- **Pra quem:** dev júnior/pleno se preparando pra entrevista de system design, ou estudante que quer entender cache, fila, réplica e load balancer na prática. Chega por link (X, LinkedIn, Discord, README do GitHub), muitas vezes no celular.
- **O que faz na página:** entende em segundos que é um *jogo de desenhar sistema*, vê funcionando, e entra. Sem cadastro, com um botão. Quem quer salvar na nuvem e entrar no ranking entra com Google.
- **Não é SaaS.** Não tem plano, preço, "trusted by", depoimento ou FAQ. A estrutura de SaaS está proibida aqui.

## 2. A frase dos 3 segundos

> **"Desenhe sistemas. Veja onde eles quebram."**
> Apoio: "Um jogo de system design no navegador. Você monta a arquitetura com load balancer, cache, fila e banco, e o simulador joga de 500 a 80 mil requisições por segundo nela."

A imagem diz a mesma coisa sem ler: um canvas com nós ligados, pacotes andando nas ligações, e um nó vermelho escrito "Gargalo".

EN: **"Design systems. Watch where they break."** · "A system design game in the browser. You build the architecture with load balancers, caches, queues and databases, and the simulator throws 500 to 80,000 requests per second at it."

## 3. Material real disponível (e só ele)

| Material | De onde vem | Onde entra |
|---|---|---|
| O grafo do tutorial e os números da simulação (Web → LB → App Server ×3 → Redis / Postgres / Fila; 500/s, 140/s, 180/s; Fila em gargalo com "Consumidores não acompanham a fila — o lag cresce a cada segundo") | print de produção `shots/desktop-09-canvas-sim.png` + copy real do motor | Hero: canvas vivo. Na implementação, roda o motor de verdade (`evaluateSimulation`) sobre esse grafo |
| Enunciado do Encurtador de URL: Bit.ly, 100M DAU, 100k leituras/s, 1k escritas/s, 100:1, 500 GB | `libs/shared/src/problems/url-shortener.ts`, `shots/desktop-05-briefing.png` | Passo 1 |
| Requisitos sugeridos reais ("Redirect responde em menos de 100 ms no percentil 99", "1.000 escritas/s e 100.000 leituras/s", "99,9% de disponibilidade") | `suggestedRequirements` do mesmo arquivo | Passo 2 |
| Veredito real: "Aprovado 85/100", "Os dois juízes convergiram na nota 85/100 após equilibrar rigor de escalabilidade e trade-offs pragmáticos." | `shots/desktop-15-result.png` | Passo 4 |
| Contagens: 27 missões (7/10/10), 26 componentes, 19 eventos de falha, 2 modos, PT/EN, mentor BYOK, código aberto | `libs/shared/src/problems/*`, `mockups/runes.json`, `libs/shared/src/resilience/failure-catalog.ts`, README | "O que tem lá dentro" |
| ~20 min no Encurtador de URL | `estimatedMinutes.study: 20` | Fechamento |
| Repo público | `github.com/IEwerthonDev/system-design-quest` | Rodapé |

**Não existe e não entra:** número de jogadores, depoimento, logo de empresa "que usa", prêmio, nota de review. As empresas (Bit.ly, Stripe, Netflix...) aparecem só como o *contexto do problema*, como no app, nunca como logo nem como "clientes".

Placeholder a resolver na implementação: os prints usados pelo passo a passo são recortes renderizados com a skin nova. Quando a Track A estiver no ar, regere com `tools/tour.cjs` direto do app e troque (nada de print de mockup em produção).

## 4. Obrigatório vs opcional

- **Obrigatório:** título + apoio, canvas vivo, "Jogar agora, sem login" (principal), "Entrar com Google", a linha "sem login fica no navegador", o passo a passo de uma missão, troca PT/EN.
- **Opcional (fica porque tem fato):** "O que tem lá dentro" (só números verificáveis), fechamento com o tempo da primeira missão.
- **Cortado:** "como funciona" em 3 círculos, grid de features com ícone, depoimentos, FAQ, newsletter, contador animado, "role pra baixo", badge "Beta".

## 5. Restrições

Google Fonts só; sem asset/fonte/marca do Path of Exile ou de bandas; sem letra de música; AA; alvo ≥44px no mobile; `prefers-reduced-motion`; i18n PT/EN pelo catálogo (`UiStringKey`); login Google já existe (`auth/auth-ui.ts`, `startGoogleLogin`); visitante sem login usa `local-sessions`.

## Frase de leitura

> Lendo isto como: **landing do System Design Quest para devs júnior/pleno que querem treinar system design**, uma página de **convencer/mostrar** com linguagem **grimório dark (Grenze Gotisch no display, canvas do próprio jogo como imagem)**, em **TypeScript vanilla + CSS injetado (Vite)**. Intensidade: **Variação média-alta** (hero 5/7 com o canvas sangrando pela direita, seções de larguras diferentes), **Movimento médio** (uma assinatura só: o canvas vivo com pacotes e slider de tráfego; nada mais anima), **Densidade baixa** (uma ideia por tela, corpo 17–19px).

## Rascunho (fase 2)

O elemento que só o SDQ tem: **o canvas simulando, com um slider de tráfego que a pessoa arrasta e vê o gargalo mudar.** A página é construída em volta dele.

```
DESKTOP 1440
┌───────────────────────────────────────────────────────────────────────────────┐
│ (espiral) System Design Quest                          [EN|PT]  Entrar com Google│  ← sem nav: só marca, idioma, login quieto
├───────────────────────────────┬───────────────────────────────────────────────┤
│                               │ ┌ Encurtador de URL · a primeira missão ▷ simulando
│ Desenhe sistemas.             │ │  [Web]──[LB]──[App ×3]──[Redis]              │
│ Veja onde eles quebram.       │ │                    ├──[Postgres]             │  ← canvas real, sangra pela borda
│ (Grenze Gotisch ~68px)        │ │                    └──[Fila ▣ Gargalo]       │     direita da tela
│                               │ │ ┌ Tráfego ●────────────── 500 RPS ┐          │
│ apoio: o que é, 500→80k RPS,  │ │ │ Fila é o gargalo: consumidores… │          │  ← a pessoa arrasta e vê
│ dois juízes de IA             │ │ └─────────────────────────────────┘          │     mais coisa ficar vermelha
│ [Jogar agora, sem login] [Entrar com Google]                                   │
│ Grátis, código aberto. Sem login fica neste navegador.                          │
├───────────────────────────────┴───────────────────────────────────────────────┤
│ Uma missão, do enunciado à nota                                                │  ← processo real e sequencial
│ 1 Leia o problema   2 Liste os requisitos   3 Monte e simule    4 Receba a nota │     (exceção do A11): números
│ [100M | 100k | 1k |  [✓ p99 < 100ms ...]   [runas reais +     [Aprovado 85/100 │     em texto, conteúdo real,
│  500 GB]                                    texto]            "Os dois juízes…"]│     larguras 3/3/4/3
├────────────────────────────────────────────────────────────────────────────────┤
│ O que tem lá dentro                                                            │  ← lista de fatos em 2 colunas,
│ 27  missões…                    │ 26  componentes…                             │     número em mono, sem card
│ 19  falhas pra injetar…         │ 2   modos… só entra no ranking quem passa    │
│ PT/EN …                         │ BYOK mentor opcional com sua chave           │
├────────────────────────────────────────────────────────────────────────────────┤
│ A primeira missão leva uns 20 minutos.                [Jogar agora, sem login] │  ← repete a ação pra quem rolou
├────────────────────────────────────────────────────────────────────────────────┤
│ Código no GitHub · Feito no Brasil                                              │
└────────────────────────────────────────────────────────────────────────────────┘

MOBILE 390: título (3 linhas) → apoio → [Jogar agora, sem login] (largura toda) → [Entrar com Google]
→ linha fina → canvas em layout vertical (Web / LB / App / Redis·Postgres·Fila, nó compacto) com o slider
→ passos empilhados → fatos em 1 coluna → fechamento. Título e as duas ações cabem no primeiro viewport.
```

Por que cada seção existe:
- **Hero:** diz o que é e mostra funcionando; ação principal real (entra no jogo), não "saiba mais".
- **Uma missão:** responde "mas o que eu faço lá dentro?" com o conteúdo real de uma missão, na ordem.
- **O que tem lá dentro:** pra quem já decidiu e quer saber o tamanho. Só número verificável.
- **Fechamento:** quem rolou até o fim não precisa voltar ao topo pra entrar.

## Regra de entrada (resumo; detalhe no PLAN, fase L)

- Primeira visita (sem `sdq-intro-seen` no localStorage e sem sessão): rota `/` mostra a landing.
- "Jogar agora, sem login" grava `sdq-intro-seen=1` e vai pro Quadro de missões com o Encurtador de URL em destaque (substitui o onboarding de 3 telas).
- "Entrar com Google" grava a mesma chave e chama `startGoogleLogin()`; na volta (`?auth=ok`) cai no Quadro.
- Visitas seguintes (chave presente, ou logado, ou com sessões locais): `/` abre direto o Quadro. A landing abre de novo com `/?intro=1`, que é o link "Ver apresentação" (marca no topo do Quadro, rodapé do Quadro e menu ⋯ do canvas). O app não tem roteamento por path hoje (só `location.hash` pro share), então é um estado do client com query, sem rewrite novo no `vercel.json`.
- Link compartilhado (`#` do share, `?auth=`) nunca passa pela landing.
