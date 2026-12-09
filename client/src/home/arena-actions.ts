export type ArenaAction =
  | { id: 'resume'; kind: string }
  | { id: 'tutorial'; missionId: string }
  | { id: 'next'; missionId: string; kind: string }
  | { id: 'review' }
  | { id: 'diagnosis' }
  | { id: 'ultimatum'; round: number | null };

export interface ArenaActionInput {
  /** Kind of the mission of the local draft, when there is one to resume. */
  draftKind: string | null;
  current: { id: string; kind: string; tutorial: boolean } | null;
  firstVisit: boolean;
  diagnosisOpen: boolean;
  /** null = Ultimato off; `round` = a run to resume. */
  ultimatum: { round: number | null } | null;
}

/** One way in stands out (resume, else the next mission, else review the track); the daily ones sit beside it. */
export function arenaActions(input: ArenaActionInput): { primary: ArenaAction; secondary: ArenaAction[] } {
  let primary: ArenaAction;
  if (input.draftKind !== null) primary = { id: 'resume', kind: input.draftKind };
  else if (input.current?.tutorial && input.firstVisit) primary = { id: 'tutorial', missionId: input.current.id };
  else if (input.current) primary = { id: 'next', missionId: input.current.id, kind: input.current.kind };
  else primary = { id: 'review' };
  const secondary: ArenaAction[] = [];
  if (input.diagnosisOpen) secondary.push({ id: 'diagnosis' });
  if (input.ultimatum) secondary.push({ id: 'ultimatum', round: input.ultimatum.round });
  return { primary, secondary };
}
