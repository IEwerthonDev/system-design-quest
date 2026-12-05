# Marca: sigilo, logo e runas

Peças em `docs/design/marca/`, apresentação em `mockups/marca/marca.html` e folha das runas em `mockups/marca/runas.html`.
Tudo sai de `tools/marca.py` (SVG + páginas) e `tools/marca_png.sh` (PNG/ICO). Prints: `tools/marca_shoot.cjs`.

## Conceito

**O sigilo do arquiteto.** Três nós ligados em triângulo (o menor diagrama que ainda tem redundância) dentro de um anel com doze marcas, como mostrador de relógio de torre. Nas posições das 12, 4 e 8 horas as marcas viram losangos que apontam pros nós. No centro, uma centelha dourada: o desenho só vira feitiço quando alguém põe carga nele. Geometria original, sem símbolo esotérico real nem marca de jogo.

Nome: **Systems Grimoire** (substitui "System Design Quest" na marca). Wordmark: "Systems Grimoire" em Grenze Gotisch 700 (SIL OFL 1.1), convertido em contorno com o kerning da fonte. Uma cor só, nenhuma palavra destacada. Empilhado: "Systems" sobre "Grimoire".

## Peças

| Arquivo | Uso |
|---|---|
| `sigilo.svg`, `sigilo-claro.svg`, `sigilo-mono.svg`, `sigilo-512.png` | sigilo completo (≥ 40 px) |
| `favicon.svg`, `favicon.ico` (16/32/48), `favicon-16.png`, `favicon-32.png`, `favicon-mono.svg` | versão simples: anel grosso + nós cheios sobre placa escura, sem marcas nem centelha |
| `apple-touch-icon.png` (180) | fundo até a borda, iOS recorta |
| `icon-192.png`, `icon-512.png` | manifest, `purpose: any` (placa com canto 12/64) |
| `icon-maskable-512.png` | manifest, `purpose: maskable`, sigilo inteiro no círculo seguro de 80% |
| `logo-horizontal{,-claro,-mono}.svg/.png` | cabeçalho, README, card social |
| `logo-empilhado{,-claro,-mono}.svg/.png` | avatar, splash, capa |
| `*-mono-preto.png`, `*-mono-branco.png` | uma tinta, marca d'água |
| `runas/*.svg`, `runas/_sprite.svg`, `runas/runas.json` | 26 runas de componente + 8 escolas |

Os `*-mono.svg` usam `currentColor` (padrão `#0a0810` no atributo `color` da raiz); inline, herdam a cor do CSS.

## Cores

| Nome | Hex | Onde |
|---|---|---|
| Abismo | `#0a0810` | fundo, placa do favicon |
| Osso | `#ede8f1` | wordmark no escuro |
| Ametista | `#c493ea` | arestas e contorno dos nós |
| Ametista funda | `#6a2c8c` | miolo dos nós; arestas no claro |
| Ouro velho | `#c8a15a` | anel, losangos, centelha |
| Ouro tinta | `#6b4f1d` | anel no fundo claro |
| Lilás | `#e2c9f7` | miolo dos nós no claro |

Ouro só em traço e detalhe, nunca em área grande. Mesmos tokens do Grimório (`grimoire.css`).

## Tamanhos mínimos

- Sigilo completo: 40 px. Abaixo disso, `favicon.svg`.
- Favicon: 16 px (desenhado pra isso: anel de 1 px, nós de 1,5 px de raio).
- Logo horizontal: 28 px de altura. Abaixo, só o sigilo.
- Logo empilhado: 96 px de largura.
- Respiro: metade da altura do sigilo em volta.

## Certo e errado

- Certo: versão escura no abismo; versão clara no pergaminho; versão de uma cor sobre placa quando o fundo é foto ou estampa.
- Errado: esticar/achatar; brilho, neon ou sombra colorida; trocar as cores do sigilo; colocar o logo colorido direto sobre fundo carregado; destacar "Grimoire" com outra cor; ponto no fim do nome.

## Runas

Grade 24 com 2 px de respiro, traço 1,5, ponta e junta redondas. Moldura = escola (círculo cliente, hexágono borda, losango tráfego, escudo segurança, octógono computação, arco mensageria, gema dados, olho observabilidade), a 50% de opacidade. Marca interna em traço cheio com pelo menos um nó (círculo cheio, raio 1,1 a 1,5) pra falar a língua do sigilo. Cor por `currentColor`: raridade da escola no jogo, ametista quando selecionada.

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

- `client/public/` (novos): `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `site.webmanifest` (`name: "Systems Grimoire"`, `short_name` a definir, `background_color`/`theme_color: #0a0810`, ícones any + maskable).
- `client/index.html`: `<link rel="icon" href="/favicon.ico" sizes="32x32">`, `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`, `<link rel="manifest" href="/site.webmanifest">`, `<meta name="theme-color" content="#0a0810">`.
- `client/vault.html`, `client/component-lab.html`: mesmo `<link rel="icon">`.
- Marca no cabeçalho: `client/src/ui/landing.ts:152` e `client/src/ui/problem-library.ts:342` usam `uiIcon('spiral')`; trocar pelo sigilo (glifo novo `ui-sigil` em `client/src/theme/runes.ts`, ou o wordmark em contorno).
- Runas: `client/src/theme/runes.ts` (`rune-*`, `school-*`) + `client/src/theme/runes.test.ts`, gerados de `docs/design/tools/runes.py`; trocar a fonte das marcas pelos glifos de `tools/runas_v2.py` (`GLYPHS`/`SCHOOLS`, versão simples, traço 1,75) e definir `--rune-node` no tema. A detalhada entra onde hoje a carta mostra a runa grande.
- Nome do jogo no client (ainda "System Design Quest"): `client/index.html` (`<title>`), `client/src/ui/landing.ts:152`, `client/src/ui/problem-library.ts:341` e `:728`, `client/src/mentor/byok/vault-frame.ts:27,44`, `client/src/i18n/catalog-pt-BR.ts` e `catalog-en.ts` (`notFound.body` e outros), README. O nome no manifest passa a ser `Systems Grimoire`.
- Card social: `docs/design/mockups/landing-v2/og-image.html` (`.brand` usa o spiral).

## Por que não um gerador de terceiro

Avaliado o pacote `skillfish` + skill `asset1__b-open-io--generate-icon`: a skill gera com Gemini (exige `GEMINI_API_KEY`, pago) e remove fundo no Replicate (pago), importa código de fora da pasta dela, e o próprio repositório que a hospeda (um benchmark de detecção de skills maliciosas) a rotula "suspicious / data exfiltration". O `skillfish` em modo não interativo instala em `~/.claude` e manda telemetria. Tudo aqui foi desenhado à mão em SVG.
