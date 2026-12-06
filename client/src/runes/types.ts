/**
 * One rune sheet (AD-100). Same sections in every sheet and both languages; `{name}` in any text is an
 * engine number filled at render time (facts.ts), so "No jogo" never drifts from the simulation.
 */
export interface RuneSheet {
  /** One sentence, no jargon (or jargon explained on the spot). */
  what: string;
  /** A concrete situation the rune solves. */
  problem: string;
  /** How it works inside, step by step. */
  how: string[];
  diagram: DiagramSpec;
  when: string[];
  whenNot: string[];
  /** What it costs to put it there for nothing. */
  cost: string;
  /** The classic junior mistake. */
  mistake: string;
  /** A real-world case without brands ("a delivery app"). */
  example: string;
  /** What the rune does in the simulation, with the engine's own numbers and mechanisms. */
  game: string[];
  /** "X or Y?" boxes for runes people mix up (WAF × Rate Limiter, Pub/Sub × queue). */
  versus?: Versus[];
  /** Short definitions of terms the sheet uses. A term the mission glossary already defines is a `{ glossary }` reference (AD-100). */
  terms?: RuneTermEntry[];
}

export interface Versus {
  title: string;
  body: string;
}

export interface RuneTerm {
  term: string;
  def: string;
}

/** A term the mission glossary defines (`client/src/glossary/glossary-terms.ts` id): the glossary's words are shown. */
export interface GlossaryTermRef {
  glossary: string;
}

export type RuneTermEntry = RuneTerm | GlossaryTermRef;

/**
 * Left-to-right boxes. `cols` are columns of labels; by default every box links to every box of the next
 * column. `#n` at the end of a label only keeps two boxes apart and is not drawn.
 */
export interface DiagramSpec {
  cols: string[][];
  /** Label of the box that is this rune (drawn highlighted). */
  hi: string;
  /** Explicit arrows instead of the default; `dashed` for the path that only happens sometimes. */
  edges?: DiagramEdge[];
  /** What the drawing shows, for screen readers and as the caption. */
  caption: string;
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}
