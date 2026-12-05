# SDQ — New features (specs)

Four approved features, designed against the existing engine and the active decisions (AD-016, AD-020/040/041/043, AD-024, AD-025/026, AD-027, AD-033, AD-035/037/038). Each one lists: behaviour, **testable acceptance criteria (AC)**, type/engine/API changes, files to touch, and tests to write.
Conventions: pure logic goes in `libs/shared` (deterministic, Vitest, no wall clock: inject `now`/`clock`/`seed`). UI goes in `client/src/ui/*` (jsdom + `window.__GAME_STATE__`). Serverless goes in `server/src/vercel/api-*.ts` + `scripts/vercel-build.sh` + `vercel.json` rewrites.

Proposed new decisions (to add to `.specs/STATE.md` when each phase ships):
- **AD-045 Cost budget**: an optional per-problem `costBudget`, evaluated by a shared deterministic function at the **problem's reference workload** (never the slider workload). Hard caps add a structural **blocker** (so FAIL through AD-016). Soft caps add a capped score penalty plus a major issue. The LLM cannot clear either (AD-027).
- **AD-046 Design versions**: snapshots are client-local (`localStorage`). Comparison uses one shared workload for both sides and reuses `evaluateSimulation` + `findHeadroom` + the structural rubric.
- **AD-047 Progression**: XP and achievements derive from immutable per-problem best records through pure shared functions. The server stores records and recomputes totals; clients never send totals. Merge = max/union (conflict-free). Leaderboard is unaffected.
- **AD-048 Incident mode**: a scripted single-event drill on top of Chaos (AD-041: chaos changes the system, never the judge score). It runs in design modes only (AD-037: not Speedrun), uses a game clock, and produces its own incident grade + postmortem grade.

---

## F1 · Cost budget (Orçamento / Tesouro)

### Behaviour
Some quests declare a monthly cost cap. The canvas shows **spend vs cap** live, computed at the quest's *reference workload*, so moving the Traffic slider cannot game it. On submit, the structural pass (before the LLM) checks the budget: **hard** → blocker → FAIL; **soft** → penalty (−1 point per 2 % over, max −20) + a `major` critical issue. Under 85 % of the cap earns an XP bonus (F3).
The existing `monthlyCostUsd` (engine, AD-040) stays as "custo na carga atual" in Métricas. The purse in the bar is "custo no cenário da missão". The labels make the difference explicit.

Optional `requireCapacity: true`: the design must also have `findHeadroom(...).factor ≥ 1` at the reference workload. Without it, "1 replica of everything" would win every budget. Default **true** for budget quests.

### Types / engine
```ts
// libs/shared/src/schema/problem.ts
export interface CostBudget {
  monthlyUsd: number;
  enforcement: 'hard' | 'soft';
  /** Workload the cost (and capacity) is evaluated at. Explicit, never the player's slider. */
  workload: { readRps: number; writeRps: number };
  requireCapacity?: boolean; // default true
}
export interface ProblemDefinition { /* … */ costBudget?: CostBudget }

// libs/shared/src/judge/evaluate-cost-budget.ts  (new, pure)
export interface CostBudgetReport {
  costUsd: number; capUsd: number; ratio: number;         // cost / cap
  overPct: number;                                         // max(0, ratio-1)*100, 1 decimal
  capacityOk: boolean | null; headroomFactor: number | null; bottleneckLabel: string | null;
  status: 'under' | 'near' | 'over';                       // near = ratio ≥ 0.85
  penalty: number;                                         // soft only: min(20, ceil(overPct/2))
  issue: FeedbackItem | null;                              // blocker (hard) | major (soft) | null
}
export function evaluateCostBudget(problem: Problem, graph: ArchitectureGraph, locale: Locale): CostBudgetReport | null;
```
Implementation: `withWorkload(graph, budget.workload)` (same approach as `headroom.ts`'s `withIngress`, `growthFactor: 1`) → `evaluateSimulation(g, null).monthlyCostUsd`, and when `requireCapacity` is set, `findHeadroom(g)`. No chaos (AD-043 spirit).
Wire-in: `evaluateStructuralRubric` gains `budget: CostBudgetReport | null`. Hard/over or capacity fail → push into `blockers` + `codes.push('COST_OVER_BUDGET' | 'BUDGET_CAPACITY')`. Soft → `scoreHint -= penalty`, push to `majors`. `server/src/judge/dual-judge.ts` `mergeWithStructuralHardGate` already forwards structural blockers. Apply the soft penalty after the LLM consensus there too (`score = max(0, consensus − penalty)`), before `applyVerdictRules`.
`JudgeResult` gains `budget?: { costUsd, capUsd, status, penalty }` (optional, so old clients and stored sessions stay valid).

Calibration: for each budget quest, add a `referenceGraph` fixture (tests only) that passes, and set `monthlyUsd ≈ 1.2–1.3 × referenceCost`, rounded to $50. Start with 4 quests (e.g. Rate Limiter, Pastebin, Video Streaming, Ticketing). The numbers in the mockups are illustrative.

### UI
- `ui/session-header.ts`: a new `statusSlot`; `ui/budget-purse.ts` (new) renders `role="meter"` with `aria-valuenow/max`, the text `$1.240 / $1.500`, and a cap tick on the bar. Colours: ok < 85 % ≤ warn ≤ 100 % < hot. Updates on graph change (debounce 150 ms; reuse the canvas evaluation tick).
- Briefing: a "Teto de custo" stat tile + one-line rule. Library card: `◎ Teto $X/mês` + the filter chip "Com teto de custo".
- Result: a budget line + the issue card when over.
- Mentor prompt (`libs/shared/src/mentor/mentor-prompt.ts`): include `budget` so hints can say "a réplica custa $190 e cabe".

### Acceptance criteria
1. Given a problem with `costBudget` and the graph's reference cost ≤ cap with capacity OK → no budget issue; `report.status` is `under` or `near`.
2. Given hard enforcement and cost > cap → the structural report contains a `blocker` with code `COST_OVER_BUDGET`, and the final verdict is `FAIL` even if the LLM mock returns 95.
3. Given soft enforcement and cost 110 % of cap → penalty = 5 and a `major` issue. Final score = consensus − 5. The verdict follows AD-016 on the penalised score.
4. Changing `graph.simulation` (traffic/readRps) does **not** change `evaluateCostBudget(...).costUsd`.
5. `requireCapacity` and `findHeadroom.factor < 1` at the reference workload → blocker `BUDGET_CAPACITY` naming the bottleneck label.
6. Problems without `costBudget` produce byte-identical judge results to today (regression on the golden submissions).
7. The purse renders only when the problem has a budget. Its text equals `formatUsd(report.costUsd)/formatUsd(cap)` in the active locale, and its `aria-valuenow` matches.
8. Every reference graph fixture passes its own budget (catalogue test).

### Files
`libs/shared/src/schema/problem.ts`, `libs/shared/src/judge/evaluate-cost-budget.ts` (+test), `libs/shared/src/judge/evaluate-structural-rubric.ts`, `libs/shared/src/schema/judge.ts`, `libs/shared/src/problems/{easy,medium,hard}.ts` (+ `budget-fixtures.ts` for tests), `libs/shared/src/index.ts`, `server/src/judge/dual-judge.ts`, `libs/shared/src/mentor/mentor-prompt.ts`, `client/src/ui/session-header.ts`, `client/src/ui/budget-purse.ts` (new), `client/src/ui/briefing-panel.ts`, `client/src/ui/problem-library.ts`, `client/src/ui/result-panel.ts`, i18n catalogs.

### Tests
Shared: `evaluate-cost-budget.test.ts` (AC1–5, rounding, locale text). `budget-catalog.test.ts` (AC8). Server: `dual-judge.test.ts` (AC2, AC3 with the mock LLM), `golden-submissions.test.ts` unchanged (AC6). Client: `budget-purse.test.ts` (AC7, colour state by ratio via `data-state`), library filter test.

---

## F2 · Compare two designs (Versões)

### Behaviour
The player **seals** the current graph as a version (auto-named "v3 · 14:32", renamable). The list keeps the last 12 per problem (sandbox: per sandbox session). After a submit, the judge score/verdict is attached to the version that was submitted (an auto-seal on submit). Picking two versions opens **Comparar**: same workload for both, metrics side by side, a "better" marker per row, and Restore A/B (one undoable history step).

### Types / engine
```ts
// libs/shared/src/compare/compare-designs.ts (new, pure)
export interface DesignMetrics {
  headroomFactor: number; maxRps: number; bottleneckLabel: string | null;
  readP50: number; readP99: number; writeP99: number;
  availability: number; monthlyCostUsd: number;
  structuralScore: number | null;          // evaluateStructuralRubric.scoreHint when a problem is given
  judgeScore: number | null;               // from the version, if judged
  findings: { blocker: number; major: number; minor: number };
}
export type Better = 'a' | 'b' | 'tie';
export interface DesignComparison { a: DesignMetrics; b: DesignMetrics; better: Record<keyof DesignMetrics, Better>; workload: { readRps: number; writeRps: number } }
export function compareDesigns(a: ArchitectureGraph, b: ArchitectureGraph,
  opts: { workload: { readRps: number; writeRps: number }; problem?: Problem; locale: Locale; judged?: { a?: number; b?: number } }): DesignComparison;
```
Direction table: higher is better for headroom, maxRps, availability, scores. Lower is better for latencies, cost, findings. Tie threshold: 2 % relative (or 0.01 pp availability).
Workload: `problem.costBudget?.workload` → else the problem metrics scaled to the current traffic tier → else A's current `simulation`. Both sides always use the same workload (shown in the header: "Comparado a 8.000 RPS, 90 % leitura").

Client storage: `client/src/storage/versions.ts`, key `sdq-versions:<problemId>`, value `{ versions: DesignVersion[] }`, where `DesignVersion = { id, name, createdAt, graph /* normalizeGraph, running:false */, judge?: { score, verdict } }`. Cap 12, FIFO, but judged versions are evicted last. The size guard reuses `share/codec.ts` limits (a version over 200 KB is refused with a toast).

### UI
`ui/versions-drawer.ts` (new; opened from "Versões" in the bar; on mobile it lives in the overflow menu), `ui/compare-view.ts` (new overlay), `ui/mini-map.ts` (new: an SVG of rune dots + lines scaled to 220×140, `aria-hidden`, with a text list for screen readers). Sessions dashboard: a "Comparar" action on two rows of the same problem (reuses `compare-view`).

### Acceptance criteria
1. "Selar versão atual" adds a version whose graph deep-equals `normalizeGraph(current)` with `simulation.running === false`. The list shows ≤ 12 entries per problem, and the 13th evicts the oldest unjudged one.
2. A submit attaches `{score, verdict}` to an auto-sealed version named "Submetida · hh:mm".
3. `compareDesigns(g, g)` returns `tie` on every row.
4. Adding a cache in B (same workload) → B is better on `readP99` and `headroomFactor` when the DB was the bottleneck (fixture), and worse or tie on `monthlyCostUsd`.
5. Both sides are evaluated at the identical workload object reported in `comparison.workload`. Changing A's slider settings does not change B's metrics.
6. Restore B replaces the canvas graph and pushes exactly one history entry (undo returns to the previous graph).
7. The better marker is not colour-only: each better cell has `data-better="true"` and sr-only text "melhor".
8. Works in Sandbox, Practice and Speedrun (read-only compare is fine in Speedrun; Restore is allowed because it is the player's own work).

### Files
`libs/shared/src/compare/compare-designs.ts` (+test), `libs/shared/src/index.ts`, `client/src/storage/versions.ts` (+test), `client/src/ui/versions-drawer.ts`, `client/src/ui/compare-view.ts`, `client/src/ui/mini-map.ts`, `client/src/ui/session-header.ts` (button), `client/src/session/phase-navigation.ts` (auto-seal on submit, restore through the canvas `setGraph` + `canvas/history.ts`), `client/src/ui/sessions-dashboard.ts`, `client/src/test-hook.ts` (`versions: number` in `__GAME_STATE__`), i18n.

### Tests
Shared AC3–5 (fixtures: url-shortener with and without cache). Client storage AC1, AC2 (eviction order, judged retention, corrupt JSON → empty). UI AC6 (history length), AC7 (attributes). e2e (optional): seal → modify → compare → restore through `__SDQ_E2E__`.

---

## F3 · Progression: XP, levels, achievements

### Rules (pure, shared)
- **Base XP by tier:** easy 100 · medium 200 · hard 350.
- **Quest XP** for a judged attempt: `base × q`, where `q = score/100` for PASS, `0.6 × score/100` for PARTIAL, and 0 for FAIL.
  Bonuses (multiplicative on base, then summed): speedrun ≤ est. speedrun minutes **+25 %**, ≤ 50 % of it **+50 %** (instead of +25). Budget quest with ratio ≤ 0.85 **+10 %**. Round to an integer.
- **No farming:** the problem record keeps `bestXp`. Awarded = `max(0, newXp − bestXp)`. Shown as "Já ganho antes nesta missão −N".
- **Incident XP** (F4): grade S/A/B/C/D → 120/90/60/30/10, once per (problem|sandbox, eventId) best. Postmortem grade adds 0–50.
- **Achievements:** a flat XP (25–100) once each.
- **Levels:** cumulative thresholds ×100 Fibonacci: L2 100 · L3 200 · L4 300 · L5 500 · L6 800 · L7 1 300 · L8 2 100 · L9 3 400 · L10 5 500 · L11 8 900 · L12 14 400 (then keep the sequence). Titles: 1–2 Aprendiz · 3–4 Artífice · 5–6 Arquiteto · 7–8 Mestre-arquiteto · 9–10 Arquimago · 11+ Lenda (EN: Apprentice, Artisan, Architect, Master Architect, Archmage, Legend), matching the mockups ("Lv4 Artífice").

Achievements v1 (id · condition, all derivable from records + events):
`first_seal` first PASS · `no_spof` PASS with zero SPOF findings at submit · `light_purse` PASS on a budget quest with ratio ≤ 0.85 · `act_1|act_2|act_3` all easy/medium/hard PASS · `swift` speedrun ≤ 50 % est. · `flawless` score ≥ 95 · `cartographer` first comparison · `survivor` incident grade ≥ A · `scribe` postmortem grade ≥ A · `chaos_tamer` 5 distinct chaos events SURVIVED in the Resilience Report · `polyglot` played a quest in both locales.

```ts
// libs/shared/src/progress/progress.ts (new)
export interface QuestRecord { problemId: string; bestScore: number; bestVerdict: Verdict; bestXp: number; firstPassAt?: string; updatedAt: string; modes: GameMode[]; locales: Locale[] }
export interface IncidentRecord { key: string /* problemId|eventId */; bestGrade: IncidentGrade; xp: number; updatedAt: string }
export interface ProgressState { v: 2; quests: Record<string, QuestRecord>; incidents: Record<string, IncidentRecord>; achievements: Record<AchievementId, string /* unlockedAt */>; counters: { comparisons: number; survivedEvents: ChaosEventId[] } }
export type ProgressEvent =
  | { kind: 'judged'; problem: Problem; result: JudgeResult; mode: GameMode; elapsedMs?: number; findings: ArchitectureFinding[]; locale: Locale; at: string }
  | { kind: 'compared'; at: string }
  | { kind: 'incident'; key: string; grade: IncidentGrade; postmortemGrade?: IncidentGrade; at: string }
  | { kind: 'resilience'; eventId: ChaosEventId; verdict: ResilienceVerdict; at: string };
export function applyProgressEvent(s: ProgressState, e: ProgressEvent): { state: ProgressState; xpGained: number; breakdown: XpLine[]; unlocked: AchievementId[] };
export function totalXp(s: ProgressState): number;            // Σ quest.bestXp + Σ incident.xp + Σ achievement xp
export function levelOf(xp: number): { level: number; title: TitleKey; floor: number; next: number };
export function mergeProgress(a: ProgressState, b: ProgressState): ProgressState; // max/union, idempotent, commutative
export function migrateV1(v1: { completions: Record<string, ProblemCompletion> }): ProgressState;
```

### Persistence
- Local: `client/src/storage/progress.ts` → key `sdq-progress` with `v: 2`. `migrateV1` runs on load (the current `completions` become `QuestRecord`s with `bestXp` computed from the stored score/verdict). The `isProblemCompleted` / `completionPercentByDifficulty` API stays (library and tests use it).
- Server (signed in, AD-026): a new route `GET/PUT /api/progress`, `server/src/vercel/api-progress.ts` (7th function; Hobby allows 12) + Fastify `server/src/routes/progress.ts`. KV key `prog:<userId>`. `PUT` body = `ProgressState`. Validate it (shape, sizes: ≤ 200 quests, ≤ 500 incidents), then `merged = mergeProgress(stored, body)`, store, and return `{ state: merged, xp: totalXp, level }`. Totals are always recomputed server-side. Auth uses `requireAuthedUserWithNick`. Errors are logged per AD-044. Body cap 64 KB.
- Sync: on boot when signed in, GET → merge with local → PUT if it differs. After each `applyProgressEvent`, save locally and fire-and-forget the PUT (retry on next boot). On first sign-in, reuse the existing merge prompt (`auth.merge.*`) and include progress in it.
- Trust: a determined client can forge records. That is acceptable (single-player progression), and **the leaderboard keeps its own server-side rules** (AD-016). Write this down in the AD.

### UI
Crest in the library header (`ui/problem-library.ts`) → `ui/profile-panel.ts` (new: level, Fibonacci track, achievements grid). Result screen XP box + unlocked cards (`ui/result-panel.ts`). Level-up toast (`role="status"`, 600 ms glow, reduced-motion safe). Quest card "+XP" uses `questXpPreview(problem)`.

### Acceptance criteria
1. PASS 85 on an easy quest, first time → `xpGained = 85`, `quests[id].bestXp = 85`.
2. The same quest later at PASS 90 → `xpGained = 5`. At PASS 80 → 0 (never negative), and `bestXp` stays 85.
3. Speedrun easy PASS 100 in 5 min (est. 12) → 100 + 50 = 150. In 11 min → 125.
4. `levelOf(299).level = 3`, `levelOf(300).level = 4`, `levelOf(5500).level = 10`.
5. `mergeProgress` is commutative, associative and idempotent (property test with seeded random states). The merge keeps the max `bestXp` and the earliest `unlockedAt`.
6. `migrateV1` of `{completions:{'url-shortener':{verdict:'PASS',score:88}}}` → a record with `bestXp = 88`, and `isProblemCompleted('url-shortener')` stays true.
7. `PUT /api/progress` without a cookie → 401. With a valid user → 200 and `xp === totalXp(merged)`, even if the body contains a bogus `xp` field. Oversized body → 413. KV failure → 503 + one JSON log line (AD-044).
8. Achievements unlock exactly once: replaying the same event does not add XP.
9. Signed out, everything works locally. Signing in merges without losing local XP.

### Files
`libs/shared/src/progress/{progress,achievements,xp}.ts` (+tests), `libs/shared/src/index.ts`, `client/src/storage/progress.ts` (+migration test), `client/src/progress/progress-api.ts` (new), `client/src/progress/progress-sync.ts` (new), `client/src/ui/profile-panel.ts`, `client/src/ui/problem-library.ts`, `client/src/ui/result-panel.ts`, `client/src/session/phase-navigation.ts` (emit `judged`), `client/src/auth/auth-ui.ts` (merge prompt), `server/src/progress/{store,kv-store,service}.ts`, `server/src/routes/progress.ts`, `server/src/vercel/api-progress.ts`, `server/src/main.ts`, `scripts/vercel-build.sh` (`bundle_api … api/progress.js`), `api/progress.js` placeholder, `vercel.json` (no rewrite needed), i18n.

### Tests
Shared: AC1–6, AC8 (table-driven + property test). Server: `api-progress.test.ts`, `progress/kv-store.test.ts` (mock KvClient, same pattern as sessions) AC7. Client: storage migration AC6, sync merge AC9 (fetch mocked), result XP box rendering (breakdown lines from `breakdown`).

---

## F4 · Incident mode (Modo incidente + postmortem)

### Behaviour
From the Caos drawer ("Iniciar incidente"), the library lab card ("Simular incidente"), or the result screen ("Testar este desenho num incidente"):
1. **Calm** (T+0–10 s game time): the simulation runs at the current workload.
2. **Onset** (T+10): one chaos event is injected. It is either picked by a seeded scenario (event + target through `pickChaosTarget` with pressure) or chosen by the player ("escolher incidente"). The banner and the timeline open, and the target node gets the cursed outline.
3. **Detection**: an alert fires at the first tick where an SLO breaks (availability < target, or p99 > target), or "sem impacto" if none breaks within 15 s. **Acknowledge** is a button (records TTA).
4. **Mitigation** (until T+130 or "Encerrar"): the player edits live (replicas, nodes, edges, configs). Each graph change is diffed into a timeline entry ("App Server réplicas 2 → 3", "+ Cache (Redis)", "Postgres topologyRole standalone → primary"). The event stays active: mitigation must make the design survive it (AD-041), not remove it.
5. **Recovery**: SLO met for 5 consecutive ticks → "Mitigado em T+0:52" (TTM). At the end the event clears.
6. **Postmortem**: a template form, then a grade.

Game clock: 1 tick = 1 simulated second. Ticks advance at `speed` ticks per real second (Speed slider), driven by an injected `Clock` (`setInterval` in prod, manual `advance(n)` in tests). Pausing is allowed. `prefers-reduced-motion` does not change the logic.

### Engine
```ts
// libs/shared/src/incident/incident.ts (new, pure)
export interface IncidentScenario { seed: number; eventId: ChaosEventId; targetNodeId: string | null; onsetAt: number; endAt: number; slo: Required<SloTargets> }
export type TimelineKind = 'incident' | 'alert' | 'ack' | 'action' | 'recover' | 'end';
export interface TimelineEntry { t: number; kind: TimelineKind; textKey: string; vars: Record<string, string | number> }  // i18n at render time
export interface IncidentTick { t: number; availability: number; p99: number; servedRps: number; failedRps: number; sloMet: boolean }
export interface IncidentState { scenario: IncidentScenario; t: number; ticks: IncidentTick[]; timeline: TimelineEntry[]; alertAt: number | null; ackAt: number | null; mitigatedAt: number | null; failedRequests: number; errorBudgetUsedPct: number; status: 'calm' | 'active' | 'mitigated' | 'ended' }
export function createScenario(graph: ArchitectureGraph, opts: { seed: number; eventId?: ChaosEventId; slo: SloTargets; onsetAt?: number; durationS?: number }): IncidentScenario;
export function stepIncident(s: IncidentState, graph: ArchitectureGraph, dt: number): IncidentState; // calls evaluateSimulation(graph, chaos-if-active)
export function recordAction(s: IncidentState, prev: ArchitectureGraph, next: ArchitectureGraph): IncidentState; // diffGraphs → action entries
export function diffGraphs(prev: ArchitectureGraph, next: ArchitectureGraph): GraphChange[];
export function gradeIncident(s: IncidentState): { grade: IncidentGrade /* S|A|B|C|D */; ttdS: number | null; ttaS: number | null; ttmS: number | null; failedRequests: number; budgetUsedPct: number };
```
- Error budget for the drill window = `(1 − target) × Σ servedRps × dt`. `budgetUsedPct = failed / budget × 100`.
- Grade: S = mitigated ≤ 30 s after onset and budget ≤ 50 %. A ≤ 60 s and ≤ 100 %. B mitigated at all. C not mitigated but ack ≤ 20 s. D otherwise. "Sem impacto" (the design survived untouched) = S with the flag `resilientByDesign` (achievement `survivor`).
- A seeded PRNG (mulberry32) so scenarios are reproducible: `seed` is shown in the postmortem and shareable.
- AD-037 holds: one active failure, the state is ephemeral (`__GAME_STATE__.incident`), never persisted on `ArchitectureGraph`, not available in Speedrun. Quick Chaos chips are disabled while an incident runs (one source of chaos).

### Postmortem
Template (PT/EN): **Resumo** · **Impacto** (prefilled numbers: duration, failed requests, min availability, peak p99, editable) · **Linha do tempo** (prefilled, read-only + free notes) · **Causa raiz** · **O que funcionou / o que não** · **Ações** (list; each one has type `prevenir | detectar | mitigar` + owner-free text) · **Lições**.
Deterministic rubric (`libs/shared/src/incident/postmortem-rubric.ts`), 100 points:
- summary ≥ 40 chars (10)
- impact cites ≥ 2 numbers (10)
- root cause mentions the event or its target (label/type/keywords from the failure catalogue PT+EN) (25)
- ≥ 2 actions, including ≥ 1 `prevenir` (20)
- ≥ 1 action matches a real improvement for this graph: keywords mapped from `analyzeTopology` findings and from the event, e.g. SPOF → réplica/replica/failover/multi-AZ; MISSING_CACHE → cache; QUEUE_BACKLOG → workers/consumer/partitions (25)
- blameless: no `culpa|culpado|blame|fault of` near a person word (10)

The grade maps the same as S/A/B/C/D (≥ 90/75/60/40). Optional AI review: `POST /api/mentor` with a new `action: 'postmortem'` and `postmortem` + `incidentSummary` fields (no new lambda). Mock fallback = the rubric text. BYOK mentor gets the same action (`mentor/byok/own-model-mentor.ts`). The AI comment never changes the deterministic grade (the AD-027 spirit: deterministic first).

### API / types
`libs/shared/src/schema/mentor.ts`: `MentorAction += 'postmortem'`, `MentorInput.postmortem?: PostmortemDraft`, `MentorInput.incident?: IncidentSummary`. `server/src/mentor/mentor-service.ts` `parseMentorRequestBody` validates them (field caps: 4 KB per section, 12 actions). `libs/shared/src/mentor/mentor-prompt.ts` adds the postmortem prompt branch. `DesignSessionRecord.incidents?: IncidentSummary[]` (optional, so the Crônicas can list drills).

### UI
`ui/incident-panel.ts` (new; drawer on desktop, sheet on mobile; tabs Linha do tempo / Presságios; stat tiles; Ack / Pedir dica / Encerrar), `ui/incident-banner.ts`, `ui/postmortem-form.ts`, `ui/postmortem-result.ts`. Node flag via `node-card.ts` (`data-cursed`). Entry points: `chaos-lab-panel.ts`, `problem-library.ts` lab card, `result-panel.ts`.

### Acceptance criteria
1. With seed 42 on a fixed graph, `createScenario` always returns the same event and target (snapshot).
2. `stepIncident` before `onsetAt` evaluates without chaos. From `onsetAt` it evaluates with `{eventId, targetNodeId}`. After `endAt` the status is `ended`.
3. A graph with one app replica + `instance_crash` → the alert fires at the first tick after onset (availability < target), and a `alert` timeline entry is added at that `t`.
4. Raising replicas 1 → 3 during the incident → `recordAction` adds one `action` entry with vars `{label:'App Server', from:1, to:3}`. If SLO then holds for 5 ticks, `mitigatedAt = t₀ + 5` and the status is `mitigated`.
5. `gradeIncident` on fixtures returns S/A/B/C/D at the documented boundaries (table test).
6. The Quick Chaos chips are disabled while an incident is active. Starting an incident in Speedrun is impossible (button absent; guarded in code).
7. The clock is injected: tests advance 130 ticks without real timers, and every test runs in < 1 s.
8. The rubric gives 25/25 on "root cause" when the text mentions the target label or the event keyword in either locale, and 0 otherwise.
9. `POST /api/mentor` with `action:'postmortem'` and no LLM key → 200 with the mock body derived from the rubric. Invalid sizes → 400.
10. After finishing, `ProgressEvent{kind:'incident'}` is emitted once and XP follows F3.

### Files
`libs/shared/src/incident/{incident,diff-graphs,postmortem-rubric,prng}.ts` (+tests), `libs/shared/src/schema/mentor.ts`, `libs/shared/src/mentor/mentor-prompt.ts`, `libs/shared/src/index.ts`, `server/src/mentor/{mentor-service,handle-mentor-request}.ts` (+tests), `client/src/incident/incident-controller.ts` (clock + loop + graph subscription), `client/src/ui/incident-*.ts`, `client/src/ui/postmortem-*.ts`, `client/src/ui/chaos-lab-panel.ts`, `client/src/ui/quick-chaos-toolbar.ts`, `client/src/blueprint/node-card.ts`, `client/src/test-hook.ts` (`incident` slice), `client/src/mentor/byok/own-model-mentor.ts`, i18n.

### Tests
Shared AC1–5, AC8 (pure). Client: controller with a fake clock (AC6, AC7), panel rendering of timeline entries (i18n keys → text in both locales). Server AC9. Optional e2e: lab → incident → +replicas through `__SDQ_E2E__.setGraph` → postmortem with the mocked mentor.
