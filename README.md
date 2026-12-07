# Systems Grimoire

[English](README.en.md) · **Jogar:** https://systems-grimoire.vercel.app · **Código:** https://github.com/IEwerthonDev/systems-grimoire · [Documentação técnica](docs/TECNICO.md)

Jogo de system design no navegador. Você lê o pedido de um cliente, liga servidor, cache, fila e banco num canvas, e um simulador joga tráfego de verdade em cima do desenho: mostra latência, fila, erro, disponibilidade, custo por mês e o primeiro componente que satura. Grátis, sem login para jogar.

## Como jogar

1. **Escolha uma missão** no Quadro. São cinco, em trilha: Encurtador de links, API que aguenta picos, Chat em tempo real, Feed de publicações e App de entregas (fácil, médio e difícil).
2. **Leia o pedido** do cliente e faça as contas de estimativa (RPS, armazenamento, banda).
3. **Desenhe** no canvas: arraste componentes do Grimório, ligue com setas, ajuste réplicas e configurações (TTL do cache, partições da fila, réplica de leitura do banco...).
4. **Simule** com a carga da missão e veja onde o desenho quebra. No modo Desastre, derrube um nó, corte a rede ou mande um pico e veja a cascata.
5. **Submeta.** As metas da missão são checadas pelo motor (nunca por IA); o juiz dá nota, aponta o que falta e explica por quê. Missão cumprida ganha selo, XP e estrelas.
6. **Ultimato**: aberto desde o começo, um modo roguelike de 10 ondas de tráfego crescente. A cada duas ondas você escolhe 1 entre 3 maldições que combinam com o seu desenho (cada uma com recompensa), às vezes uma Bênção de dev, e decide se saca o Espólio ou arrisca mais.

Também há Sandbox (desenho livre), versões do desenho para comparar, simulado de incidente com postmortem, modo entrevista de 45 minutos (sem dicas nem mentor) e um mentor de IA opcional. O mentor pode usar a sua própria chave, guardada num cofre isolado no navegador ([como funciona](docs/SECURITY-KEY-VAULT.md)).

## O que diferencia

- **Simulador de verdade:** o tráfego passa pelo desenho e o motor calcula latência, fila, erro, disponibilidade e custo; nada é decorado.
- **Metas checadas pelo motor:** o que conta como cumprido é medido no desenho, nunca por IA.
- **Ultimato:** os problemas saem do seu próprio desenho e a pontuação do ranking é recalculada no servidor reexecutando a corrida inteira, então não dá para inventar número.

## Stack

- **Client:** Vite + TypeScript, UI em DOM e canvas em DOM + SVG, PT e EN.
- **Motor e regras:** `libs/shared` (simulação, rubrica estrutural, missões, progressão), puro TypeScript e testado.
- **API:** funções serverless da Vercel em `api/*.js`, geradas por esbuild a partir de `server/src/vercel/`; Fastify para rodar local.
- **Dados:** Upstash Redis (KV) para sessões, ranking, progresso e rate limit; `localStorage` para quem joga sem conta.
- **Login:** Google OAuth com cookie de sessão assinado.
- **Juiz:** rubrica estrutural determinística sempre; IA (qualquer API compatível com OpenAI) quando há chave no servidor, com fila, prazo e volta para a rubrica se a IA falhar.
- **Métricas:** Vercel Web Analytics e Speed Insights.
- **Testes:** Vitest, Playwright, auditoria mobile e teste de carga com autocannon. Monorepo Nx.

## Rodar local

Precisa de Node 22+.

```bash
npm ci
npm run dev          # client em http://localhost:4200 + API Fastify em :3000
npm test             # testes de todos os projetos
npm run lint
npx nx run client:build && npx vite preview --config client/vite.config.ts   # build de produção
```

Sem nenhuma variável de ambiente o jogo funciona inteiro no navegador e o juiz usa a rubrica local. Para login, ranking e juiz com IA, copie `.env.example` para `.env` e preencha (KV, Google OAuth, `AUTH_SECRET`, `LLM_API_KEY`). Segredo só em variável de ambiente, nunca no código.

Teste de carga (só contra a máquina local): veja [docs/LANCAMENTO.md](docs/LANCAMENTO.md).

## Estrutura

```
client/          # jogo, landing e páginas estáticas (Termos, Privacidade, Status, 404)
server/          # API: juiz, mentor, auth, sessões, ranking, progresso; server/src/platform = rate limit, fila, guarda
libs/shared/     # tipos, motor de simulação, missões, rubrica do juiz
api/             # funções da Vercel (geradas no build)
docs/            # design, missões, balanceamento, lançamento
tools/load/      # harness local e teste de carga
.specs/          # specs e decisões (STATE.md)
```

## Documentação

- [Documentação técnica: stack, arquitetura, motor, juiz, segurança e testes](docs/TECNICO.md)
- [Lançamento: limites do plano grátis e o que acontece no pico](docs/LANCAMENTO.md)
- [Design: o grimório arcano](docs/design/DESIGN.md) e [marca](docs/design/MARCA.md)
- [Missões v2](docs/design/MISSOES-V2.md) · [Balanceamento](docs/design/BALANCEAMENTO.md)
- [Cofre da chave de IA](docs/SECURITY-KEY-VAULT.md)
- [Decisões do projeto](.specs/STATE.md) · [Guia para agentes](AGENTS.md)
- [Termos de uso](https://systems-grimoire.vercel.app/termos) · [Privacidade](https://systems-grimoire.vercel.app/privacidade)

## Licença

[MIT](LICENSE).
