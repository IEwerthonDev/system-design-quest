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

## Implementação (leva futura)

Nada no client foi trocado ainda. Hoje não há favicon nem manifest. Caminhos a mexer:

- `client/public/` (novos): `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `site.webmanifest` (`name: "Systems Grimoire"`, `short_name` a definir, `background_color`/`theme_color: #0a0810`, ícones any + maskable).
- `client/index.html`: `<link rel="icon" href="/favicon.ico" sizes="32x32">`, `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`, `<link rel="manifest" href="/site.webmanifest">`, `<meta name="theme-color" content="#0a0810">`.
- `client/vault.html`, `client/component-lab.html`: mesmo `<link rel="icon">`.
- Marca no cabeçalho: `client/src/ui/landing.ts:152` e `client/src/ui/problem-library.ts:342` usam `uiIcon('spiral')`; trocar pelo sigilo (glifo novo `ui-sigil` em `client/src/theme/runes.ts`, ou o wordmark em contorno).
- Runas: `client/src/theme/runes.ts` (`rune-*`, `school-*`) + `client/src/theme/runes.test.ts`, gerados de `docs/design/tools/runes.py`; trocar a fonte das marcas por `tools/marca.py` (`FRAMES`/`MARKS`) e mudar o traço de 1,6 pra 1,5.
- Nome do jogo no client (ainda "System Design Quest"): `client/index.html` (`<title>`), `client/src/ui/landing.ts:152`, `client/src/ui/problem-library.ts:341` e `:728`, `client/src/mentor/byok/vault-frame.ts:27,44`, `client/src/i18n/catalog-pt-BR.ts` e `catalog-en.ts` (`notFound.body` e outros), README. O nome no manifest passa a ser `Systems Grimoire`.
- Card social: `docs/design/mockups/landing-v2/og-image.html` (`.brand` usa o spiral).

## Por que não um gerador de terceiro

Avaliado o pacote `skillfish` + skill `asset1__b-open-io--generate-icon`: a skill gera com Gemini (exige `GEMINI_API_KEY`, pago) e remove fundo no Replicate (pago), importa código de fora da pasta dela, e o próprio repositório que a hospeda (um benchmark de detecção de skills maliciosas) a rotula "suspicious / data exfiltration". O `skillfish` em modo não interativo instala em `~/.claude` e manda telemetria. Tudo aqui foi desenhado à mão em SVG.
