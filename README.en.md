# Systems Grimoire

[Português](README.md) · **Play:** https://systems-grimoire.vercel.app/en · **Code:** https://github.com/IEwerthonDev/systems-grimoire · [Technical documentation](docs/TECNICO.md) (in Portuguese)

A system design game in the browser. You read a client's request, wire servers, caches, queues and databases on a canvas, and a simulator throws real traffic at the design: it shows latency, queueing, errors, availability, monthly cost and the first component to saturate. Free, no sign-in needed to play.

## How to play

1. **Pick a mission** on the Board. There are five, in a path: URL shortener, API that survives spikes, Real-time chat, News feed and Delivery app (easy, medium and hard).
2. **Read the request** and do the estimates (RPS, storage, bandwidth).
3. **Draw** on the canvas: drag components from the Grimoire, connect them, tune replicas and settings (cache TTL, queue partitions, database read replica...).
4. **Simulate** at the mission's load and see where the design breaks. In Disaster mode, take a node down, cut the network or send a spike and watch the cascade.
5. **Submit.** Mission goals are checked by the engine (never by AI); the judge scores the design, points out what is missing and explains why. A completed mission earns a seal, XP and stars.
6. **Ultimatum**: open from the start, a roguelike mode of 10 waves of growing traffic. Every two waves you pick 1 of 3 curses that fit your design (each with a reward), sometimes a dev Blessing, and decide whether to cash out your Spoils or push on.

There is also a Sandbox (free drawing), design versions to compare, an incident drill with a postmortem, a 45-minute interview mode (no hints, no mentor) and an optional AI mentor. The mentor can use your own key, kept in an isolated vault in the browser ([how it works](docs/SECURITY-KEY-VAULT.md), in Portuguese).

## What sets it apart

- **A real simulator:** traffic flows through the design and the engine works out latency, queueing, errors, availability and cost; nothing is canned.
- **Goals checked by the engine:** what counts as done is measured on the design, never by AI.
- **Ultimatum:** the problems come from your own design, and the leaderboard score is recomputed on the server by replaying the whole run, so numbers can't be made up.

## Stack

- **Client:** Vite + TypeScript, DOM UI and a DOM + SVG canvas, Portuguese and English.
- **Engine and rules:** `libs/shared` (simulation, structural rubric, missions, progression), plain tested TypeScript.
- **API:** Vercel serverless functions in `api/*.js`, bundled by esbuild from `server/src/vercel/`; Fastify for local runs.
- **Data:** Upstash Redis (KV) for sessions, leaderboard, progress and rate limiting; `localStorage` for guests.
- **Sign-in:** Google OAuth with a signed session cookie.
- **Judge:** deterministic structural rubric always; AI (any OpenAI-compatible API) when the server has a key, with a queue, a deadline and a fallback to the rubric if the AI fails.
- **Metrics:** Vercel Web Analytics and Speed Insights.
- **Tests:** Vitest, Playwright, a mobile audit and a load test with autocannon. Nx monorepo.

## Run locally

Requires Node 22+.

```bash
npm ci
npm run dev          # client at http://localhost:4200 + Fastify API at :3000
npm test             # tests for every project
npm run lint
npx nx run client:build && npx vite preview --config client/vite.config.ts   # production build
```

With no environment variables the whole game runs in the browser and the judge uses the local rubric. For sign-in, leaderboard and the AI judge, copy `.env.example` to `.env` and fill it in (KV, Google OAuth, `AUTH_SECRET`, `LLM_API_KEY`). Secrets live only in environment variables, never in code.

Load test (local machine only): see [docs/LANCAMENTO.md](docs/LANCAMENTO.md) (in Portuguese).

## Layout

```
client/          # game, landing and static pages (Terms, Privacy, Status, 404)
server/          # API: judge, mentor, auth, sessions, leaderboard, progress; server/src/platform = rate limit, queue, guard
libs/shared/     # types, simulation engine, missions, judge rubric
api/             # Vercel functions (generated at build time)
docs/            # design, missions, balancing, launch
tools/load/      # local harness and load test
.specs/          # specs and decisions (STATE.md)
```

## License

[MIT](LICENSE).
