import type { ArchitectureGraph } from '../../schema/architecture-graph';
import type { Mission, MissionId } from '../types';
import { F1_FIXTURES, F1_MISSION } from './f1-url-shortener';
import { F2_FIXTURES, F2_MISSION } from './f2-rate-limiter';
import { M1_FIXTURES, M1_MISSION } from './m1-chat-system';
import { M2_FIXTURES, M2_MISSION } from './m2-news-feed';
import { D1_FIXTURES, D1_MISSION } from './d1-delivery-app';
export { MISSION_PROBLEM_COPY_EN } from './problem-copy';

/** The v2 missions in track order (MISSOES-V2 §3.2). */
export const MISSIONS: readonly Mission[] = [F1_MISSION, F2_MISSION, M1_MISSION, M2_MISSION, D1_MISSION];

const BY_ID = new Map<string, Mission>(MISSIONS.map((m) => [m.id, m]));

export function getMission(id: string): Mission | undefined {
  return BY_ID.get(id);
}

/** Reference drawings by `ReferenceDesign.graphFixture` ("<mission id>/<bad|ok|great>"). */
export const MISSION_FIXTURES: Readonly<Record<string, ArchitectureGraph>> = Object.fromEntries(
  (
    [
      ['url-shortener', F1_FIXTURES],
      ['rate-limiter', F2_FIXTURES],
      ['chat-system', M1_FIXTURES],
      ['news-feed', M2_FIXTURES],
      ['delivery-app', D1_FIXTURES],
    ] as const
  ).flatMap(([id, fixtures]) => Object.entries(fixtures).map(([level, graph]) => [`${id}/${level}`, graph])),
);

export function missionIds(): MissionId[] {
  return MISSIONS.map((m) => m.id);
}
