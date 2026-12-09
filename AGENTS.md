# AGENTS.md

Guidance for AI agents working in this repository.

## What this project is

Production: https://systems-grimoire.vercel.app · Technical overview: [docs/TECNICO.md](docs/TECNICO.md)

**Systems Grimoire** — a browser-based educational game for learning system design. Players read a client's request, estimate the load, draw the architecture on a 2D blueprint canvas (DOM cards + SVG edges with animated data flow), run the deterministic simulation and chaos, and get a verdict with improvement suggestions. The Ultimato is a roguelike run on top of the same engine.

## How we work

Features are built with **TLC Spec-Driven Development** (`tlc-spec-driven` skill):

1. **Specify** → `.specs/features/[feature]/spec.md`
2. **Design** → `.specs/features/[feature]/design.md` (Large/Complex only)
3. **Tasks** → `.specs/features/[feature]/tasks.md`
4. **Execute** → implement + test + atomic commit per task
5. **Verify** → independent Verifier sub-agent (author ≠ verifier)

Read `.specs/STATE.md` before any architectural decision. Active `AD-NNN` entries are constraints.

## Branch strategy

- `main` = production
- `feature/<story-slug>` = development branch per story/phase
- Merge to `main` only after Verify PASS

## Git remote (SSH only)

- Remote URL **must** use SSH: `git@github.com:IEwerthonDev/systems-grimoire.git`
- Do **not** switch `origin` to HTTPS; push/fetch/PR via SSH
- Repo: https://github.com/IEwerthonDev/systems-grimoire (browse only)

## Testing principles

1. **Tests derive from spec acceptance criteria** — never mirror implementation
2. **Assert state, not pixels** — use `window.__GAME_STATE__` and the serialized `ArchitectureGraph`
3. **One atomic commit per task** — never batch
4. **Gate must pass** (`npm run gate`: eslint + typecheck + test) before task is done — test runner decides, not self-assessment
5. **Deterministic tests** — no wall-clock sleeps; inject time for animations
6. **Fast tests** — >10s per test file is a defect

## Project structure (target)

```
client/          # Vite + 2D blueprint canvas (DOM/SVG) + DOM UI panels
server/          # Fastify API for local dev (judge, mentor, sessions, rogue); api/ = Vercel functions
libs/shared/     # Types, problem definitions, validation
.specs/          # Spec-driven docs
docs/            # Roadmap, component catalog
```

## Key patterns

- Blueprint canvas in `client/src/blueprint/` and `client/src/canvas/` (pointer events on DOM cards)
- Simulation, missions and rogue rules live in `libs/shared/src` (pure, deterministic)
- `window.__GAME_STATE__` test hook

## Current phase

See `.specs/STATE.md` (Handoff and active `AD-NNN`).

## Audit before handing back

`.claude/settings.json` registers a Stop hook (`.claude/hooks/audit-stop.mjs`). When a turn used tools, the agent must list what it skipped, what failed and what it assumed without checking, fix what it can, and end with `AUDITORIA: COMPLETO` or `AUDITORIA: PENDENTE`. Pending items send it back to work, up to three rounds.
