# Lançamento: aguentar o pico sem gastar

O Systems Grimoire vai ser divulgado no LinkedIn e no X. Este documento diz o que o plano grátis aguenta, o que o código faz quando o pico passa disso e como medir antes de divulgar. Regra do projeto: **não gastar dinheiro**. A conta é Vercel Hobby + Upstash Redis free, sem cartão.

## 1. Limites dos planos grátis

Conferidos nas páginas oficiais em 5/12/2026. Os números mudam; confira antes de divulgar.

| Serviço | Limite | O que acontece ao estourar |
|---|---|---|
| Vercel Hobby · invocações de função | 1 milhão por mês | O Hobby não cobra: o recurso pausa e, na maioria dos casos, só volta depois de 30 dias |
| Vercel Hobby · Active CPU | 4 horas de CPU por mês | Idem. Espera de rede (IA, KV) não conta como CPU ativa |
| Vercel Hobby · memória provisionada | 360 GB-h por mês | Idem |
| Vercel Hobby · uso | só pessoal, não comercial | Regra de uso justo da Vercel |
| Vercel Web Analytics (Hobby) | 50 mil eventos por mês; só pageview (evento customizado é do Pro) | A coleta pausa; o site segue no ar |
| Vercel Speed Insights (Hobby) | 10 mil eventos em 30 dias, 1 projeto | A coleta pausa |
| Upstash Redis free | 500 mil comandos por mês, 256 MB, 10 mil comandos/s | Comandos passam a falhar até virar o mês |

Fontes: [Vercel Hobby](https://vercel.com/docs/plans/hobby), [preço das funções](https://vercel.com/docs/functions/usage-and-pricing), [Web Analytics](https://vercel.com/docs/analytics/limits-and-pricing), [eventos customizados](https://vercel.com/docs/analytics/custom-events), [Speed Insights](https://vercel.com/docs/speed-insights/limits-and-pricing), [Upstash: cobrança](https://upstash.com/docs/redis/overall/billing).

Detalhe que mudou o desenho: no Upstash, `EVAL` custa 1 comando **mais 1 por chamada dentro do script**. Por isso o rate limit usa `INCR` simples com a chave do balde da janela, e não script Lua.

## 2. O que o código faz no pico

Tudo mora em `server/src/platform/` e entra em cada função pela guarda `withApiGuard(policy, handler)`.

**Estático na CDN.** Landing, jogo, Termos, Privacidade, Status e 404 são arquivos. Os assets do Vite (com hash) saem `immutable` por um ano; ícones, marca e os GLB sem hash, um dia com `stale-while-revalidate`. O jogo inteiro roda no navegador: se a API cair, dá para jogar, simular e ser julgado pela rubrica local.

**Rate limit por IP e por conta** (429 com `Retry-After`). Duas camadas:

- memória da instância, em todas as janelas (de graça, filtra o grosso do abuso antes de chegar ao KV);
- KV global só nas janelas marcadas `global` (1 `INCR` por requisição e por sujeito, mais 1 `EXPIRE` quando o balde nasce).

| Rota | Por IP | Por conta (logado) | Corpo máx. | Cache |
|---|---|---|---|---|
| `POST /api/judge` | 6/min · 40/h (global) | 4/min · 30/h (global) | 256 KB | no-store |
| `POST /api/mentor` | 10/min · 80/h (global) | 8/min · 60/h (global) | 256 KB | no-store |
| `/api/auth/*` | 40/min · 300/h (global) | — | 1 MB (merge de sessões) | no-store |
| `/api/sessions` | 60/min | 40/min · 600/h (global) | 512 KB | no-store |
| `POST /api/leaderboard` | 20/min · 200/h (global) | 10/min · 120/h (global) | 256 KB | no-store |
| `GET /api/leaderboard/:id` | 60/min | — | 1 KB | `s-maxage=30, stale-while-revalidate=300` |
| `/api/progress` | 30/min | 20/min · 300/h (global) | 128 KB | no-store |
| `/api/health` | 30/min | — | 1 KB | `s-maxage=15, stale-while-revalidate=60` |
| `/api/cron` | 5/min | — | 4 KB | no-store |

**KV fora do ar, lento (>400 ms) ou sem cota:** a função não cai. O rate limit passa a valer só na memória da instância e para de chamar o KV por 30 s. Sessões e ranking devolvem 503 e o client volta para o `localStorage` (AD-025). A página `/status` mostra "Banco de dados: fora do ar".

**Juiz com IA:** fila de 4 execuções por instância (`JUDGE_MAX_CONCURRENT`), até 8 esperando no máximo 8 s, e no máximo 8 julgamentos com IA ao mesmo tempo no total (`JUDGE_GLOBAL_CONCURRENCY`, vaga no KV). Fila cheia: `503 JUDGE_BUSY` com `Retry-After: 15`, e o jogo mostra "O juiz está ocupado com outras submissões. Tente de novo em 15 s; seu desenho continua aqui." Prazo de 30 s por chamada à IA (`LLM_TIMEOUT_MS`) e 40 s para o julgamento inteiro (`JUDGE_TIMEOUT_MS`). IA com erro, resposta inválida ou sem resposta: o juiz devolve a rubrica estrutural determinística (AD-027) com `X-Judge-Mode: structural-fallback`. Sem `LLM_API_KEY`, o juiz é sempre a rubrica (não gasta nada).

**Mentor:** mesma fila (4 + 8, 5 s) e prazo de 25 s; ocupado ou com erro, devolve na hora a orientação local (`X-Mentor-Mode: fallback`). Com a chave do próprio jogador, o mentor fala direto do navegador com o provedor e não passa pelo servidor.

**Entrada:** método errado = 405; corpo acima do limite = 413 sem rodar o handler; grafo com mais de 200 nós ou 600 arestas (o teto do link de compartilhamento), requisito com mais de 500 caracteres, mais de 40 requisitos ou mais de 120 achados = 400. Exceção no handler vira 500 em JSON.

## 3. Quanto cada coisa gasta

Comandos do Upstash por requisição que **chega** à função (leitura em cache na CDN não chega):

| Ação | Rate limit | Vaga do juiz | Dados | Total aprox. |
|---|---|---|---|---|
| Julgar (convidado, juiz com IA) | 1 | 2 | 0 | 3 |
| Julgar (logado, juiz com IA) | 2 | 2 | 0 | 4 |
| Julgar sem `LLM_API_KEY` | 1–2 | 0 | 0 | 1–2 |
| Mentor pelo servidor | 1–2 | 0 | 0 | 1–2 |
| `GET /api/auth/me` (a cada abertura do jogo) | 1 | — | 0–1 | 1–2 |
| Salvar sessão / progresso / ranking | 1–2 | — | 2–5 | 3–7 |
| Ler ranking | 0 | — | 1–3, no máximo a cada 30 s por região | ~0 |
| `/api/health` | 0 | — | 1 (`PING`), no máximo a cada 15 s por região | ~0 |

Conta de bolso para um dia de pico, com uma visita típica (abre o jogo, julga 3 vezes, salva 2 vezes, abre o ranking): cerca de 25 comandos e 8 invocações. Os 500 mil comandos do mês dão uns **20 mil visitantes desse tipo no mês**; o 1 milhão de invocações, uns 120 mil. **O gargalo é o Upstash**, depois a cota da IA do juiz (que é do provedor, não da Vercel). Quem só olha a landing e brinca no canvas sem conta gasta 1 invocação (`/api/auth/me`) e 1–2 comandos.

Se o Upstash estourar no meio do mês, o jogo segue: rate limit na memória, juiz sem vaga global (só a fila por instância), sessões e ranking no `localStorage`. Se as invocações da Vercel estourarem, a API pausa e só o que roda no navegador continua (incluindo a rubrica do juiz, que é local).

## 4. Teste de carga (local)

Nunca contra produção: o script recusa qualquer alvo que não seja `127.0.0.1`/`localhost`.

`tools/load/harness.ts` sobe as funções de verdade (`server/src/vercel/api-*.ts`, o mesmo código que vai para `api/*.js`) num servidor Node, com um Upstash falso que conta comandos e uma IA falsa que responde em 1,5 s. `tools/load/run.ts` dispara os cenários com autocannon.

```bash
npx tsx --tsconfig server/tsconfig.app.json tools/load/harness.ts &      # HARNESS_NO_KV=1, HARNESS_NO_LLM=1, LLM_FAKE_DELAY_MS
LOAD_DURATION=8 npx tsx --tsconfig server/tsconfig.app.json tools/load/run.ts todos   # ou: saude, juiz-abuso, juiz-pico, mentor, payload
```

Resultado em 5/12/2026, uma instância só, 8 s por cenário:

| Cenário | Requisições | Respostas | p50 / p99 | Comandos KV por req. |
|---|---|---|---|---|
| `GET /api/health`, 200 conexões, IPs variados | 7.646 (956/s) | 200: todas | 115 / 1.372 ms | 0,97 (sem CDN; na Vercel o cache de 15 s absorve) |
| Juiz martelado por um IP, 20 conexões | 66.134 | 200: 6 · 429: 66.128 | 1 / 8 ms | 0,01 |
| Juiz no lançamento: 100 conexões, IPs variados, IA 1,5 s | 55.189 | 200: 20 · 503 `JUDGE_BUSY`: 55.169 | 10 / 38 ms | 0,01 |
| Mentor, 100 conexões, IA 1,5 s | 13.293 | 200: todas (IA ou orientação local) | 41 / 105 ms | 0 |
| Juiz com corpo de 1 MB | 1.720 | 413: todas | 41 / 114 ms | 0 |
| Juiz martelado por um IP **sem KV** | 20.851 | 200: 6 · 429: 20.845 | 2 / 17 ms | 0 |

Leitura:

- O abusador leva 429 na sétima requisição do minuto, com ou sem KV, e cada 429 custa ~1 ms de CPU.
- No pico do juiz, a fila segura 4 julgamentos com IA por instância e responde "ocupado" em ~10 ms para o resto, sem acumular espera e sem gastar CPU ativa. Na Vercel há mais de uma instância, mas a vaga global limita a 8 julgamentos com IA ao mesmo tempo (uns 160 por minuto com a IA em 3 s). Para mais vazão, suba `JUDGE_GLOBAL_CONCURRENCY` se a cota do provedor de IA deixar.
- Com o processo saturado (milhares de req/s numa instância), o KV falso passa de 400 ms, o limitador desliga o KV por 30 s e segue na memória. É o fallback funcionando; no Upstash de verdade, perto da função, isso só acontece se ele cair.
- O mentor nunca devolve 5xx: ocupado vira orientação local.

## 5. Métricas e funil

Vercel Web Analytics e Speed Insights entram por `@vercel/analytics` e `@vercel/speed-insights` com os scripts servidos pela própria Vercel no domínio (`/_vercel/insights/script.js`, `/_vercel/speed-insights/script.js`), então a CSP (`script-src 'self'`, `connect-src 'self'`) não mudou. Só ligam no site publicado (não em localhost nem em navegador automatizado). Speed Insights está amostrado em 25% para caber nos 10 mil eventos do Hobby. **Ligue as duas no painel da Vercel** (aba Analytics e aba Speed Insights do projeto) antes de divulgar.

**Funil:** evento customizado só existe no Pro. No Hobby dá para ver só pageview, então do funil pedido aparecem:

| Passo | Como aparece no Hobby |
|---|---|
| Landing | pageview de `/` e `/en` |
| Jogar | pageview de `/play` (e `/play/sandbox`) |
| Primeira missão | não aparece (não muda a URL) |
| Selo | não aparece |
| Ultimato | não aparece |

O código já chama `track()` em `phase_requirements`, `phase_canvas`, `phase_result` e `abandon`; no Hobby isso fica desligado para não gastar a cota de 50 mil eventos. Depois de um upgrade para o Pro, `VITE_ANALYTICS_CUSTOM_EVENTS=true` liga, e o funil completo pede eventos `mission_start`, `mission_sealed` e `ultimatum_start` nos pontos certos do jogo.

## 6. Antes de divulgar

- [ ] Variáveis na Vercel: `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_BASE_URL`, `CRON_SECRET`; `LLM_API_KEY` só se a cota do provedor aguentar (sem ela o juiz é a rubrica, de graça).
- [ ] Limite de gasto no provedor de IA, se usar `LLM_API_KEY`.
- [ ] Web Analytics e Speed Insights ligados no painel.
- [ ] `/status` mostrando tudo verde depois do deploy.
- [ ] `/qualquer-coisa` devolvendo a 404 temática com status 404.
- [ ] Olhar o uso do Upstash e da Vercel no primeiro dia; se os comandos passarem de ~16 mil por dia, a cota do mês acaba antes do fim do mês.

## 7. Rotas novas

Toda função nova em `api/` precisa da guarda. Na Vercel, todo arquivo em `api/` sem `_` no começo vira função (o Hobby conta cada uma), então utilitário **não** vai em `api/`: fica em `server/src/platform/` e entra no bundle pelo esbuild (`scripts/vercel-build.sh`).

```ts
// server/src/vercel/api-<nome>.ts
import { withApiGuard, aiRoute } from '../platform';
import { createConcurrencyGate, withGlobalSlot, BusyError } from '../platform/concurrency';
import { withTimeout } from '../platform/timeout';

const gate = createConcurrencyGate({ maxConcurrent: 4, maxQueue: 8, queueTimeoutMs: 8_000 });

export default withApiGuard(aiRoute('nome'), async (req, res, { ip, userId }) => {
  // rate limit, método, tamanho do corpo e Cache-Control já foram tratados aqui
  res.status(200).json({ ok: true });
});
```

Presets: `aiRoute` (chama IA: rígido, janela de hora global), `writeRoute` (escrita com usuário), `readRoute` (leitura pública com cache curto na CDN). `checkHealth`, `withTimeout`, `withGlobalSlot` e `INPUT_LIMITS` (`platform/input-limits.ts`) também servem para rotas novas.
