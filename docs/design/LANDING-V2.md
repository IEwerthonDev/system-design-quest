# Landing v2: a home do SDQ

Data: 2026-12-05. Status: proposta de design (mockup), sem código de produção.
Mockups: `mockups/landing-v2/landing.html` (responsivo, `?lang=en` pra inglês, `?static=1` congela a animação) e `mockups/landing-v2/og-image.html` (1200×630). Fontes editáveis em `tools/pages/landing-v2/`, geradas por `tools/build.py` (que agora também processa subpastas de `tools/pages/`).
Substitui: a landing v1 (`BRIEF-LANDING.md`, `DESIGN.md` §B.0), que só aparecia na primeira visita.

## 1. Brief (ui-humanizer, fases 0 e 1)

- **O que é:** jogo de system design no navegador. Você monta a arquitetura com componentes reais, o motor joga tráfego nela e mostra onde quebra; dois juízes de IA dão a nota.
- **Pra quem, agora:** quem vê um post no LinkedIn ou no X. Inclui dev júnior/pleno se preparando pra entrevista, **e** gente que não é de tecnologia mas joga (ARPG, tower defense, roguelike). O pedido foi: "bem mais bonita, bem mais dark, chamativa, que faça até quem não é de tecnologia querer jogar".
- **O que a pessoa faz:** entende em 3 segundos que é um *jogo*, vê o sistema quebrando, e aperta "Jogar agora, sem login".
- **Intenção:** convencer/mostrar. Não é SaaS: sem preço, sem "trusted by", sem depoimento, sem FAQ, sem número de usuários.
- **Frase dos 3 segundos:** "Monte o sistema. Aguente a horda." A imagem diz o mesmo sem ler: requisições subindo como uma horda até o portão (nó Web) e o App Server rachando em vermelho.

**Por que "horda":** é a ponte pra quem não é de tecnologia. Tráfego vira inimigo, arquitetura vira defesa, gargalo vira a muralha que cede. É vocabulário de ARPG/tower defense, coerente com o tema PoE/metal, e continua verdadeiro pra quem é dev (é exatamente o que o simulador faz). O apoio logo abaixo tira a dúvida: "Um jogo de system design no navegador".

> Lendo isto como: **home do System Design Quest para quem chega por post no LinkedIn/X (dev ou não)**, página de **convencer/mostrar** em **grimório dark, mais escuro que o app (fundo `--g-void`), Grenze Gotisch grande, o canvas do próprio jogo como imagem**, em **TypeScript vanilla + CSS injetado (Vite)**. Intensidade: **Variação alta** (hero sangrando de borda a borda, faixa de incidente full-bleed, seções com larguras e alinhamentos diferentes), **Movimento médio-alto** (uma assinatura: a horda e os pacotes do canvas vivo reagindo ao slider; o resto é parado), **Densidade baixa** (uma ideia por tela, corpo 17–20px).

## 2. Material real usado (e só ele)

| Onde | Dado | Fonte |
|---|---|---|
| Hero | Grafo do tutorial (Web → LB → App ×3 → Cache / Banco SQL / Fila) e os números a 500, 2k, 8k, 25k e 80k RPS: a 8.000 RPS App Server 133% · 204,7 ms, Banco SQL 110% · 400 ms, Fila quente, LB 16% · 0,6 ms; arestas 8.000 / 6.000 READ / 1.680 WRITE / 1.200 ASYNC | `evaluateStage()` de `client/src/landing/stage-graph.ts` (motor real `evaluateSimulation`) rodado em 2026-12-05 |
| Hero | 500 a 80.000 RPS, escala log | `STAGE_MIN_RPS` / `STAGE_MAX_RPS` |
| Incidente | falha entra aos 10 s; SLO de latência padrão 200 ms; nomes das falhas; frases da linha do tempo; nota S–D; incidente nota A = +90 XP | `libs/shared/src/incident/incident.ts`, `failure-catalog.ts`, catálogo i18n `incident.tl.*`, `INCIDENT_GRADE_XP` |
| Incidente | 18 falhas | `listChaosEvents()` (o `BRIEF-LANDING.md` dizia 19; o catálogo hoje tem 18) |
| Juízes | "Aprovado 85/100" e a frase do consenso | veredito real do brief v1 |
| XP | 100 / 200 / 350 XP por dificuldade; títulos e limiares 0 / 200 / 500 / 1.300 / 3.400 / 8.900 (Fibonacci ×100) | `BASE_XP`, `titleOf`, `levelThreshold` em `progress/xp.ts` |
| XP | nomes e descrições das conquistas; 18 no total | `ACHIEVEMENT_XP`, catálogo `ach.*` |
| Fatos | 5 missões, 27 componentes, 18 falhas, 18 conquistas, PT/EN, MIT | `problems/*`, `mockups/runes.json`, `failure-catalog.ts`, `progress.ts`, `package.json` |

**Exemplo de partida, não métrica:** os valores do painel de incidente (96,2%, 612 ms, T+0:31, réplicas 3 → 5) e as frases dos dois juízes são uma partida ilustrativa, montada com as frases e regras reais do jogo. Na implementação, troque por um replay gravado de uma partida de verdade (seed fixa) ou mantenha como exemplo com `aria-label="Exemplo de painel de incidente"` (como está no mockup).

**Não existe e não entra:** número de jogadores, nota média, taxa de aprovação, depoimento, logo de empresa.

## 3. Estrutura (fase 2)

O elemento que só o SDQ tem: **o canvas simulando e quebrando**. A página abre nele e cada seção é um momento de uma partida, na ordem em que acontece: montar → aguentar → incidente → maldição → nota → nível.

```
DESKTOP 1440
┌────────────────────────────────────────────────────────────────────────────┐
│ (espiral) System Design Quest                     [EN|PT]  Entrar com Google│
│                                                                            │
│ MONTE O SISTEMA.              (Grenze ~108px)        ┌Cache┐               │
│ AGUENTE A HORDA.                                     └─────┘               │
│ apoio (26em)                     [Web]──[LB]──[App×3 ✷]──[Banco SQL ✷]      │
│ [▶ Jogar agora, sem login] [Entrar com Google]  ⋰⋰    ↘ rachaduras          │
│ linha fina                                    ⋰⋰⋰ horda      └[Fila ✷]┘     │
│                                             ⋰⋰⋰⋰   ┌ Tráfego ●──── 8.000 ┐ │
│                                                     │ App Server é o gargalo│ │
├──────────────────────── faixa de sangue (full-bleed) ──────────────────────┤
│ Aí vem o incidente.                    ┌ SEV-2 Queda de instância  T+0:31 ┐ │
│ texto + chips das falhas               │ 96,2% / SLO 99,9 │ 612 ms / 200  │ │
│                                        │ linha do tempo ◇◇◇◇   [A] +90 XP │ │
├────────────────────────────────────────────────────────────────────────────┤
│ ULTIMATO [Modo novo]                                       Rodada 4 ◆◆◆◇◇◇◇ │
│ texto                                                                       │
│ ┌ Avalanche ┐  ┌ Primário partido ┐(escolhida, sobe 10px)  ┌ Black Friday ┐ │
│ │ alvo, efeito, relíquia │                                  │              │ │
│ maldições só miram peças do seu canvas          [relíquias da corrida]      │
├────────────────────────────────────────────────────────────────────────────┤
│ Dois juízes leem o seu desenho.                                            │
│ [O rigoroso]          ┌ selo 85/100 Aprovado (moldura dourada) ┐  [O pragmático]
├────────────────────────────────────────────────────────────────────────────┤
│ Cada missão aprovada sobe o seu nível.                                     │
│ ◆Aprendiz ◆Artífice ◇Arquiteto ◇Mestre ◇Arquimago ◇Lenda   │ conquistas    │
│ barra de XP (hachura = ganho agora) · +100 +200 +350       │ (lista)        │
├──────────────── fatos (faixa de 6 colunas, fios finos) ─────────────────────┤
│ A horda já está no portão.                         [▶ Jogar agora, sem login]│
│ rodapé: Código no GitHub · Feito no Brasil                                  │
└────────────────────────────────────────────────────────────────────────────┘

MOBILE 390: topo (marca + EN|PT) → h1 em 4 linhas → apoio → [Jogar agora] largura toda → [Entrar com Google]
→ linha fina (tudo isso no 1º viewport de 844) → palco vertical: horda caindo de cima no Web, LB, App, e
Cache · Banco SQL · Fila lado a lado (nó compacto de 120px; nada corta à direita) → controle de tráfego →
incidente → Ultimato (cartas empilhadas) → selo → juízes → XP (trilha em 2 linhas) → fatos 2×3 → fechamento.
```

Por que cada seção existe:
- **Hero:** responde "o que é" e já mostra funcionando. Ação principal real.
- **Incidente:** é o momento que mais parece jogo (relógio, alerta, nota). Faixa vermelha full-bleed quebra o ritmo da página.
- **Ultimato (novo):** a novidade do lançamento e o gancho pra quem gosta de roguelike. É a seção mais escura e com o maior título depois do hero.
- **Juízes:** "e como eu sei se acertei?". Selo dourado é o único ornamento dourado da página (regra A.5 do DESIGN).
- **XP:** progressão, pra quem decide pela recompensa.
- **Fatos:** tamanho do jogo, só número contado no código.
- **Fechamento:** repete a ação pra quem rolou até o fim.

Cortado de propósito: "como funciona" em 3 círculos, grid de features com ícone, biblioteca de problemas na home (vive no Quadro de missões), contador animado, badge "Beta", depoimento, FAQ.

## 4. Copy

Regras: caixa de frase, verbo + objeto nos botões, jargão técnico em inglês nos dois idiomas (AD-024), sem "transforme/desbloqueie/seamless". Siglas em maiúscula (IA, XP) ficam **fora** dos títulos em Grenze Gotisch: no gótico o I vira um D e o XP fica ilegível.

| Bloco | PT | EN |
|---|---|---|
| h1 | Monte o sistema. Aguente a horda. | Build the system. Survive the horde. |
| apoio | Um jogo de system design no navegador. Você liga servidor, cache, fila e banco. Aí vem a horda: **de 500 a 80 mil requisições por segundo**. Onde o desenho quebra fica vermelho, e você conserta. | A system design game in your browser. You wire up servers, caches, queues and databases. Then the horde comes: **500 to 80,000 requests per second**. Wherever your design breaks turns red, and you fix it. |
| CTA principal | Jogar agora, sem login | Play now, no sign-up |
| CTA secundário | Entrar com Google | Sign in with Google |
| linha fina | Grátis e de código aberto. Não precisa saber programar: a primeira missão te guia. Sem login, o progresso fica neste navegador. | Free and open source. You don't need to code: the first quest walks you through it. Without an account your progress stays in this browser. |
| controle | Tráfego · "**App Server é o gargalo**: carga acima da capacidade deste nó (133% de uso). Também quente: Banco SQL, Fila." · sem gargalo extra: "Arraste pra ver o resto quebrar." | Traffic · "**App Server is the bottleneck**: load above this node's capacity (133% used). Also hot: Banco SQL, Queue." · "Drag to watch the rest break." |
| h2 incidente | Aí vem o incidente. | Then the incident hits. |
| texto | Dez segundos depois do início, alguma coisa falha sozinha: uma instância cai, a rede parte, o cache desaba. O relógio corre, o SLO avisa quando você está perdendo, e você conserta ao vivo. No fim, escreve o postmortem. | Ten seconds in, something fails on its own: an instance dies, the network splits, the cache stampedes. The clock runs, the SLO tells you when you're losing, and you fix it live. Then you write the postmortem. |
| h2 Ultimato | Ultimato · tag "Modo novo" | Ultimatum · tag "New mode" |
| texto | Uma corrida roguelike. A cada rodada o jogo lê o **seu** canvas e oferece três maldições feitas pra ele. Você escolhe uma, aguenta a rodada e leva uma relíquia. Quanto mais longe, pior fica. | A roguelike run. Each round the game reads **your** canvas and offers three curses made for it. Pick one, survive the round, keep a relic. The further you go, the worse it gets. |
| cartas | Avalanche (acerta o seu Cache: TTL de 60% das chaves expira no mesmo segundo; todo miss cai no Banco SQL · relíquia Aquecimento de cache) · Primário partido (acerta o seu Banco SQL: o primário cai por 40 s; sem réplica, toda escrita falha · relíquia Réplica de leitura grátis) · Black Friday (acerta o seu Load Balancer: tráfego ×3 a rodada inteira, 80% leitura · relíquia Rate limiter) | Stampede · Severed primary · Black Friday (mesma estrutura) |
| rodapé da seção | As maldições só miram peças que existem no seu canvas: sem cache, sem avalanche. As relíquias ficam até o fim da corrida. | Curses only target pieces that exist on your canvas: no cache, no stampede. Relics stay for the whole run. |
| h2 juízes | Dois juízes leem o seu desenho. | Two judges read your design. |
| texto | Os dois são IA. Um é rigoroso com escala, o outro com trade-offs. Eles discutem, fecham uma nota e dizem **o que faltou e por quê**. | Both are AI. One is strict about scale, the other about trade-offs. They argue, agree on a score, and tell you **what's missing and why**. |
| h2 XP | Cada missão aprovada sobe o seu nível. | Every passed quest levels you up. |
| texto | Missão fácil vale 100 XP, difícil vale 350, e você sobe de Aprendiz a Lenda. As conquistas vêm do que você fez no canvas, não de clicar à toa. | Easy quests are worth 100 XP, hard ones 350, and you climb from Apprentice to Legend. Achievements come from what you actually did on the canvas, not from clicking around. |
| fatos | 5 missões, muito bem feitas · 27 componentes pra ligar · 18 falhas pra injetar · 18 conquistas · PT/EN, inclusive os juízes · MIT, código aberto | 5 quests, each one done right · 27 components to wire · 18 failures to inject · 18 achievements · PT/EN, including the judges · MIT, open source code |
| fechamento | A horda já está no portão. · A primeira missão é um encurtador de URL, com guia passo a passo. Leva uns 20 minutos. | The horde is at the gate. · The first quest is a URL shortener, guided step by step. It takes about 20 minutes. |
| `<title>` | System Design Quest · monte o sistema e aguente a horda | System Design Quest · build the system, survive the horde |
| meta description | Jogo de system design no navegador. Você liga servidor, cache, fila e banco, o simulador joga de 500 a 80 mil requisições por segundo e mostra onde quebra. Grátis, sem login. | A system design game in your browser. Wire up servers, caches, queues and databases; the simulator throws 500 to 80,000 requests per second at it and shows where it breaks. Free, no sign-up. |

**Ultimato ainda não existe no código.** A tag diz "Modo novo" porque o lançamento é dele. Se a landing for ao ar antes do modo, a tag vira "Em breve" / "Coming soon" e a seção não ganha botão (flag `ULTIMATUM_ENABLED`, ver §7). Quantidade de rodadas (o mockup mostra 7 losangos), maldições e relíquias são proposta de design; a regra que a landing promete e que o modo tem que cumprir é: **maldição só mira peça que existe no canvas do jogador**.

Nomes: "Ultimato" é palavra comum (e casa com o tema), mas nada de marca, fonte, ícone ou texto do Path of Exile; os glifos são os do sprite próprio (`tools/runes.py`).

## 5. Visual

- **Fundo mais escuro que o app:** novo token `--g-void: #050408` só na landing (o app segue em `--g-abyss`). Contraste do texto sobe (bone 17,0:1, ash 9,6:1, dust 6,7:1; na faixa do incidente bone 16,0:1, dust 6,3:1). Faixa do incidente: `--g-blood: #170a11` com fio `#3b1624`.
- **Tipo:** Grenze Gotisch em h1 (`clamp(56px, 7.4vw, 112px)`, mobile 62px), h2 (`clamp(40px, 4.6vw, 64px)`; Ultimato até 120px) e no nome das maldições. Alegreya Sans no resto, corpo 17–20px. JetBrains Mono em números.
- **Cor:** ametista só em marca, horda/pacotes e XP; vermelho só onde é estado (quente, incidente, maldição); dourado só em relíquia, XP ganho e selo. Ação principal continua pergaminho (16,5:1).
- **Imagem:** o próprio canvas do jogo, com as runas reais do sprite. Nenhuma ilustração, foto de banco ou mídia de IA.
- **Grade de 32px:** só no palco do hero, que é o workspace do jogo (DESIGN A.5), com máscara pra sumir debaixo do texto. É o único `linear-gradient` além da hachura do XP; o detector da ui-humanizer marca como B6 e fica de propósito.
- **Proteção do texto sobre o palco:** `text-shadow` na cor do fundo, sem scrim.

## 6. Movimento

Uma assinatura só: **a horda**. Pontos ametista sobem do canto de baixo (mobile: caem de cima) e afunilam no nó Web; pacotes correm nas arestas; do App Server em gargalo caem pontos vermelhos (requisições descartadas). A densidade da horda e a velocidade dos pacotes acompanham o slider; o estado dos nós, as rachaduras e a frase do gargalo mudam com o motor real.

- Só `transform`/`opacity`/atributos de SVG, num único `requestAnimationFrame`, pausado com `IntersectionObserver` quando o hero sai da tela e com `visibilitychange` quando a aba some.
- `prefers-reduced-motion: reduce` → nada se mexe: arestas tracejadas paradas (como no canvas, DESIGN P8), horda em posição fixa, slider continua funcionando (é dado, não enfeite).
- Apoios quietos (opcionais, no máximo dois): entrada do h1 subindo de uma fenda, 400ms por linha, uma vez; carta "Escolhida" sobe 10px quando a seção entra na tela, uma vez. Nada de contador animado, marquee ou glow pulsando.

## 7. Roteamento: a landing vira a home

Hoje (`client/src/bootstrap.ts` + `storage/intro.ts`): `/` mostra a landing só na primeira visita (`shouldShowIntro`) ou com `?intro=1`; senão abre o Quadro de missões; o canvas é um estado do client, sem rota.

Proposta:

| URL | Mostra | Observação |
|---|---|---|
| `/` | **Landing, sempre** | Inclusive pra quem já jogou. Pra quem tem visita anterior (`hasPriorVisit`) ou está logado, o CTA principal vira "Continuar jogando" / "Keep playing" e o secundário some se logado (vira o avatar). |
| `/play` | Quadro de missões (home do jogo) | Destino de "Jogar agora". Primeira vez: Encurtador de URL em destaque, como hoje. |
| `/play/:problemId` | Briefing → requisitos → canvas da missão | Opcional numa segunda etapa; deixa a missão compartilhável por link. |
| `/play/sandbox` | Laboratório livre | |
| `/play#<share>` | Desenho compartilhado | |
| `/?intro=1` | redireciona pra `/` | compatibilidade com links antigos |
| `/#<share>` (link antigo) | `replaceState` pra `/play#<share>` | links de share já postados continuam valendo; nunca passa pela landing |
| `/?auth=ok` (volta do OAuth) | `replaceState` pra `/play` | idem `?auth=` de erro |

Mudanças concretas:
1. `ui/not-found.ts`: `KNOWN_APP_PATHS` passa a aceitar `/play` e `/play/*`.
2. `bootstrap.ts`: decide pela rota, não pela chave. `shouldShowIntro` some (ou fica só pra decidir o rótulo do CTA). `sdq-intro-seen` deixa de mandar.
3. Navegação com `history.pushState` + `popstate` (voltar do Quadro pra landing funciona no botão do navegador). Sem lib de roteador: são 4 rotas.
4. `vercel.json`: nada muda; o rewrite `/((?!assets/|api/).*) → /index.html` já cobre `/play`.
5. "Ver apresentação" no Quadro vira link pra `/`.
6. Google login: `startGoogleLogin()` com retorno pra `/play`.
7. Testes a ajustar: `bootstrap.test.ts` (casos de `sdq-intro-seen` e `?intro=1`), `landing.test.ts`, e2e de entrada.
8. Ultimato atrás de `ULTIMATUM_ENABLED` (Edge Config ou env de build): desligado → tag "Em breve", sem link.

## 8. Performance

Meta: LCP < 1,8 s em 4G móvel, CLS < 0,05, JS da landing ≤ 35 KB gz.

- **Code split:** a landing não carrega o jogo. `/` importa só `landing/*` + o motor (`evaluateSimulation` e dependências de `@sdq/shared`); o resto (canvas, painéis, juiz, i18n completo) vem por `import()` dinâmico ao entrar em `/play`, com `<link rel="modulepreload">` no hover/foco do CTA.
- **LCP é o h1 (texto).** Preload do woff2 do Grenze Gotisch 700 (só esse peso no primeiro paint), `font-display: swap`, e `size-adjust`/`ascent-override` no fallback Georgia pra não pular linha. Considerar self-host das três famílias com subset latin (a CSP já permite `'self'`).
- **Palco:** DOM dos nós + um SVG; horda ≤ 320 círculos no desktop e 90 no mobile; nenhum canvas WebGL, nenhuma lib de animação. O primeiro estado (8.000 RPS) é renderizado já no HTML pra não haver salto.
- **CSS crítico inline** do hero; resto da página em CSS injetado depois do primeiro paint.
- Sem imagem acima da dobra além do SVG. `og.png` não é usado na página.

## 9. SEO e OG

- `<html lang>` acompanha o idioma; EN tem caminho próprio: `/en` (arquivo `en/index.html` pré-renderizado, rewrite estático no `vercel.json`), com canonical, `og:url` e `hreflang` em `https://systems-grimoire.vercel.app/en`. `/?lang=en` antigo leva 308 para `/en` (`redirects` com `has: query`; rewrite nunca escolhe arquivo por query, senão o CDN guardava o EN em `/`). O seletor de idioma troca a URL entre `/` e `/en` sem recarregar.
- `title`, `description`, `og:title`, `og:description`, `og:image` (1200×630, `/og.png` e `/og-en.png`), `og:image:alt`, `twitter:card=summary_large_image`, `theme-color #050408`, `canonical`.
- Conteúdo da landing em HTML (o h1, o apoio e os h2 renderizados pelo servidor ou prerender no build do Vite), não só depois do JS.
- JSON-LD `VideoGame` com `name`, `url`, `inLanguage`, `isAccessibleForFree: true`, `applicationCategory: "Game"`. Sem `aggregateRating`.

**OG image** (`mockups/landing-v2/og-image.html`, PNG em `/home/claude/out/landing/og.png`): mesma composição do hero em 1200×630. Marca no topo, h1 em duas linhas a 100px (legível em miniatura do feed), horda subindo até o Web, App Server/Banco SQL/Fila em gargalo com rachaduras, "Tráfego 8.000 RPS" no canto, e embaixo "Jogo de system design no navegador. Grátis, sem login." + URL em mono. Zona segura de 40px nas bordas. Gerar no build com Playwright a partir do HTML (os números vêm do mesmo motor) em PT e EN.

## 10. Acessibilidade

- O palco é `aria-hidden`; o que importa dele é texto: o slider tem `label`, `aria-valuetext` ("8.000 RPS") e a frase do gargalo está em `aria-live="polite"`.
- Alvos ≥ 44px (botões do hero 60px; EN|PT 44px); foco visível com o anel ametista.
- Cor nunca sozinha: nó quente = borda + barra + `%` + bandeira "Gargalo"; maldição escolhida = borda + rótulo "Escolhida".
- Painel de incidente e juízes marcados como exemplo no `aria-label`.

## 11. ui-humanizer (fase 6)

Detector (`scripts/audit.py`) nas fontes `tools/pages/landing-v2/`: 2 achados B6, ambos a grade de 32px do palco (ficam, ver §5). Nenhum A.

Revisão renderizada (1440×900 e 390×844, página inteira), corrigido:
- [crítico] palco do hero cobria o apoio e a horda passava por cima do texto → grafo foi pra direita, apoio a 26em, horda sobe do canto de baixo.
- [crítico] mobile: o palco vinha antes do título e cortava nós → ordem texto → palco → controle; palco vertical com nós de 120px, LB abreviado só no mobile.
- [alto] "IA" e "XP" em Grenze Gotisch ilegíveis → títulos reescritos sem sigla.
- [alto] painel do controle cobrindo a Fila → palco centralizado mais alto.
- [médio] glifo de corrente quebrada lendo como "¿?" em 12px → bandeira usa a chama; carta usa a caveira.
- [médio] relíquias com borda dupla, "+90 XP" desalinhado (colisão de classe `.xp`), SEV-2 quebrando linha no mobile, nota do incidente em gótico → corrigidos.
- [médio] OG: horda por cima da linha de apoio; "8.000" sem formato em EN → corrigidos.

Fica de propósito: título grande em gótico (é a voz da marca), cartas de maldição iguais entre si (é a mecânica: 3 cartas do mesmo tipo pra escolher uma), tag "Modo novo" depois do título (não acima, não é eyebrow).
