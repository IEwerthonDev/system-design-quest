# Marca: o grimório do arquiteto

Peças em `docs/design/marca/`, apresentação em `mockups/marca/marca.html` e folha das runas em `mockups/marca/runas.html`.
O logo sai de `tools/logo.py` (SVG + página da marca; favicons em `tools/favicon.py`), os PNG/ICO de `tools/marca_png.sh`, e as runas de `tools/marca.py`.
Prints: `tools/marca_shoot.cjs`.

## Conceito

**O grimório do arquiteto.** Um livro fechado visto de frente: capa roxo-escura, quatro cantos de filigrana dourada com rosácea, fecho de duas tiras na lombada, folhas brancas aparecendo no topo. No centro da capa, o selo: um anel de runas apagado, um círculo de ouro com nove runas e um losango no meio, e em volta uma rede de nós de ametista (cinco acesos, sete menores) ligados por linhas finas. É um diagrama de arquitetura disfarçado de feitiço: o caderno onde quem projeta sistemas guarda os desenhos que já aguentaram carga. Na versão de destaque há um brilho roxo embaixo do livro.

Desenhado à mão em SVG a partir da referência escolhida pelo usuário (`logo-livro-escolhido.webp`, gerada por IA). O raster é só referência e não entra no produto. Substitui o sigilo de triângulo, que foi rejeitado.

Nome: **Systems Grimoire**. Wordmark em Grenze Gotisch 700 (SIL OFL 1.1), convertido em contorno com o kerning da fonte. Uma cor só, nenhuma palavra destacada. Empilhado: "Systems" sobre "Grimoire".

## Peças

| Arquivo | Uso |
|---|---|
| `logo-livro.svg` / `.png` | livro completo com brilho embaixo: landing, hero, card social |
| `logo-livro-sem-brilho.svg` / `.png` | livro completo sem brilho: sobre fundo que já tem luz, impressão |
| `logo-livro-mono.svg`, `logo-livro-mono-{preto,branco}.png` | uma tinta (traço e chapado) |
| `selo.svg`, `selo-claro.svg`, `selo-mono.svg`, `selo-512.png` | só o selo da capa: avatar, ícone médio, carregamento |
| `favicon.svg` | livro do logo redesenhado na grade 32 (variante B): lombada roxa com as duas tiras de ouro do fecho, folhas brancas no topo, capa escura, 4 cantos de ouro com rosácea, selo = anel de ouro + losango + 5 nós acesos ligados por linhas roxas, na posição dos nós do logo |
| `favicon-16.svg` / `favicon-16.png` | redesenho pixel a pixel (variante A), sem meio-tom (`shape-rendering: crispEdges`): anel de 5 px com o losango num ponto e os 5 nós com cruz roxa de halo |
| `favicon-variantes/favicon-{32-a,32-b,32-c,16-a,16-b}.svg/.png` | as variantes testadas, mostradas na página da marca |
| `favicon-32.png`, `favicon.ico` (16/32/48) | o `.ico` usa a versão de 16 no tamanho 16 e o `favicon.svg` em 32 e 48 |
| `apple-touch-icon.png` (180) | fundo até a borda, iOS recorta |
| `icon-192.png`, `icon-512.png` | manifest, `purpose: any` (placa com canto 96/512) |
| `icon-maskable-512.png` | manifest, `purpose: maskable`, livro inteiro no círculo seguro de 80% |
| `logo-horizontal{,-claro,-mono}.svg/.png` | livro detalhado + nome: README, card social, cabeçalho grande |
| `logo-horizontal-compacto{,-claro}.svg/.png` | livro simples + nome: cabeçalho até 48 px de altura |
| `logo-empilhado{,-claro,-mono}.svg/.png` | avatar, splash, capa |

Os `*-mono.svg` usam `currentColor` (padrão `#0a0810` no atributo `color` da raiz); inline, herdam a cor do CSS. Nas versões claras o livro continua roxo (é um objeto); só o nome troca para `#0a0810`. Os IDs internos (gradientes, canto reaproveitado com `<use>`) têm prefixo por arquivo, então dá pra pôr vários inline na mesma página.

## Cores

| Nome | Hex | Onde |
|---|---|---|
| Abismo | `#0a0810` | fundo, placa dos ícones |
| Capa | `#231926` | capa do livro |
| Lombada | `#3b1f4d` / `#6b34a0` | lombada e luz da lombada; borda do favicon |
| Ouro | `#d6aa68` / sombra `#a5793c` | cantos, fecho, tampas; anel e runas do selo (`#d9a96a`) |
| Ametista | `#c993f6` / linhas `#a96fe0` | anel dos nós e ligações |
| Núcleo | `#fbf5ff` | miolo dos nós acesos |
| Brilho | `#9b3cf0` | halo dos nós e brilho embaixo do livro |
| Contorno | `#0d0a10` | traço de desenho animado em volta de cada peça |

O ouro do logo é um pouco mais claro que o `--g-unique` da interface, pra bater com a referência. Fora do logo, a interface segue `grimoire.css`.

## Tamanhos mínimos

| Peça | Mínimo | Abaixo disso |
|---|---|---|
| Livro detalhado | 96 px de altura | `favicon.svg` (livro simples) |
| Selo | 48 px | `favicon.svg` |
| Livro simples (`favicon.svg`) | 24 px | `favicon-16.png` |
| Logo horizontal | 64 px de altura | `logo-horizontal-compacto` |
| Logo compacto | 24 px de altura | só o favicon |
| Logo empilhado | 160 px de largura | o horizontal |
| Respiro | 1/4 da altura do livro em volta | |

## Favicon (v2)

O primeiro favicon (anel + 4 nós em cruz, cantos em triângulo) foi rejeitado: parecia um botão com losango, não o livro. O v2 parte do logo e reduz cada peça em vez de trocar por símbolo.

Variantes, ampliadas ×8 ponto a ponto sobre aba clara `#dedbe3` e escura `#2c2636`:

| Variante | O que tem | Veredito |
|---|---|---|
| 32-A · cinco nós | livro, cantos com rosácea, anel + losango + 5 nós com halo | sem as linhas os nós ficam soltos; lombada vira barra lisa |
| **32-B · rede e fecho** | A + linhas roxas fechando o losango entre os nós + duas tiras de ouro na lombada | **escolhida**: é a única que repete o logo inteiro (rede do selo e fecho) e continua legível em 32 |
| 32-C · com brilho | B encolhido 12% com brilho roxo embaixo | o brilho some na aba clara e o livro perde tamanho; brilho fica só no livro de destaque |
| **16-A · selo com halo** | anel 5 px, losango num ponto, 5 nós com cruz roxa | **escolhida**: nós leem como acesos e os cantos ficam separados |
| 16-B · com fecho | A + tiras de 1 px na lombada | as tiras grudam no canto de cima e viram um bloco dourado |

O compacto (`logo-horizontal-compacto*`) usa o `favicon.svg`, então herdou o desenho novo. Os ícones de 180 px pra cima seguem com o livro detalhado; o maskable subiu de 60% para 63% da placa (o livro ainda cabe no círculo seguro de 80%). Conferido também na tela inicial simulada (60 px no iPhone, 48 px no Android, nome curto "Grimoire"), na seção "Na tela inicial" da página.

## Certo e errado

- Certo: versão escura no abismo; versão clara no pergaminho (só o nome muda); brilho de baixo só no livro de destaque; versão de uma cor sobre placa quando o fundo é foto ou estampa; livro simples abaixo de 96 px.
- Errado: esticar/achatar; neon ou sombra colorida em volta; recolorir o livro (capa azul, ouro verde); logo colorido direto sobre fundo carregado; livro detalhado minúsculo; destacar "Grimoire" com outra cor; ponto no fim do nome; usar o raster de referência no produto.

## Runas

Grade 24 com 2 px de respiro, traço 1,5, ponta e junta redondas. Moldura = escola (círculo cliente, hexágono borda, losango tráfego, escudo segurança, octógono computação, arco mensageria, gema dados, olho observabilidade), a 50% de opacidade. Marca interna em traço cheio com pelo menos um nó (círculo cheio, raio 1,1 a 1,5) pra falar a língua dos nós do selo. Cor por `currentColor`: raridade da escola no jogo, ametista quando selecionada.

## Runas v2

Substituem as runas acima (a v1 fica em `runas/` só pra comparação). Peças em `marca/runas-v2/`, página em `mockups/marca/runas-v2.html`. Geradas por `tools/runas_v2.py` (SVG, sprite, JSON) e `tools/runas_v2_page.py` (página); prints com `tools/runas_v2_shoot.cjs`.

**Método.** Para cada componente foi procurado o ícone que a área já reconhece (AWS/Azure Architecture Icons, Lucide, Tabler, game-icons.net no lado fantasia) e anotada só a metáfora: balanceador = um ponto que vira três setas, banco = cilindro, armazenamento de objetos = balde, fila = caixas em fila com seta, log de eventos = fita de registros com seta de append na ponta aberta e cursor de leitura, gateway WebSocket = elo com duas setas opostas (canal aberto nos dois sentidos), cache = chip com raio, CDN = globo com pontos de presença, DNS = placa de direção, worker = engrenagem, limitador = funil com uma gota saindo, busca = lupa, pub/sub = torre com ondas, gateway = portão em arco com `</>`, serverless = λ, WAF = muro com chama, notificação = sino com o ponto aceso. Os desenhos são originais; nenhum path de terceiro foi copiado. Metáfora e links consultados de cada uma estão em `runas-v2/runas.json`.

| Versão | Onde | Regra |
|---|---|---|
| `simples/*.svg` (24) | nó do canvas, listas, menus | só o glifo, grade 24, traço 1,75, ponta e junta redondas, legível de 16 a 24 px. Traço em `currentColor`; o nó aceso usa `style="fill:var(--rune-node,currentColor)"`, então no jogo `--rune-node: #9b6bff` acende e fora dele vira a cor do traço |
| `simples/<id>-16.svg` | o mesmo, em 16 px ou menos | só proxy reverso, microsserviço, CDN e banco NoSQL: mesmo desenho com menos traços. Quando existe (`arquivos.simples_16` no JSON, símbolo `#rv2-<id>-16`), o client usa ela em vez da simples sempre que o ícone tiver 16 px ou menos |
| `detalhada/*.svg` (96) | Grimório, cartas, tooltips grandes | moldura da escola em ouro velho `#c9a45c` com contorno escuro, filigrana de lança, volutas e contas nos cantos e um fio de contas por dentro da moldura, como o anel marcado do logo, gema ametista no topo, brilho roxo atrás do glifo e no máximo dois nós acesos `#9b6bff` com miolo `#f4ecff` |
| `_sprite.svg` | inline no client | `#rv2-<id>` (simples), `#rv2-<id>-16` (16 px, quando existe) e `#rv2-<id>-d` (detalhada); os gradientes `rv2-*` ficam uma vez só no topo |

Moldura = escola, igual à v1 pra não reaprender: círculo cliente, hexágono borda, losango tráfego, escudo segurança, quadrado de cantos recortados computação, arco mensageria, gema dados, olho observabilidade. As 8 escolas têm glifo próprio (pessoa, globo, encruzilhada, bigorna, gema, envelope, olho, escudo com fechadura) com o prefixo `escola-`.

Abaixo de 40 px use sempre a simples; a detalhada foi desenhada pra 96 e aguenta até uns 64.

## Implementação (leva futura)

Nada no client foi trocado ainda. Hoje não há favicon nem manifest. Caminhos a mexer:

- `client/public/` (novos): `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `site.webmanifest` (`name: "Systems Grimoire"`, `short_name: "Grimoire"` (aprovado pelo usuário), `background_color`/`theme_color: #0a0810`, ícones any + maskable).
- `client/index.html`: `<link rel="icon" href="/favicon.ico" sizes="32x32">`, `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`, `<link rel="manifest" href="/site.webmanifest">`, `<meta name="theme-color" content="#0a0810">`.
- `client/vault.html`, `client/component-lab.html`: mesmo `<link rel="icon">`.
- Marca no cabeçalho: `client/src/ui/landing.ts:152` e `client/src/ui/problem-library.ts:342` usam `uiIcon('spiral')`; trocar pelo `logo-horizontal-compacto.svg` (ou `favicon.svg` + nome em texto).
- Runas: `client/src/theme/runes.ts` (`rune-*`, `school-*`) + `client/src/theme/runes.test.ts`, gerados de `docs/design/tools/runes.py`; trocar a fonte das marcas pelos glifos de `tools/runas_v2.py` (`GLYPHS`/`SCHOOLS`, versão simples, traço 1,75) e definir `--rune-node` no tema. A detalhada entra onde hoje a carta mostra a runa grande.
- Nome do jogo no client (ainda "System Design Quest"): `client/index.html` (`<title>`), `client/src/ui/landing.ts:152`, `client/src/ui/problem-library.ts:341` e `:728`, `client/src/mentor/byok/vault-frame.ts:27,44`, `client/src/i18n/catalog-pt-BR.ts` e `catalog-en.ts` (`notFound.body` e outros), README. O nome no manifest passa a ser `Systems Grimoire` e o `short_name`, `Grimoire` (aprovado; é o que aparece embaixo do ícone na tela inicial).
- Card social: `docs/design/mockups/landing-v2/og-image.html` já usa o livro e o nome Systems Grimoire; exportar o PNG 1200×630 dele pro `og:image`.
- Landing/hero: `logo-livro.svg` com brilho.

## Por que não um gerador de terceiro

Avaliado o pacote `skillfish` + skill `asset1__b-open-io--generate-icon`: a skill gera com Gemini (exige `GEMINI_API_KEY`, pago) e remove fundo no Replicate (pago), importa código de fora da pasta dela, e o próprio repositório que a hospeda (um benchmark de detecção de skills maliciosas) a rotula "suspicious / data exfiltration". O `skillfish` em modo não interativo instala em `~/.claude` e manda telemetria. Tudo aqui foi desenhado à mão em SVG.
