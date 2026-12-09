import { describe, expect, it } from 'vitest';
import { arenaActions } from './arena-actions';

const base = { draftKind: null, current: { id: 'rate-limiter', kind: 'API que aguenta picos', tutorial: false }, firstVisit: false, diagnosisOpen: true, ultimatum: null };

describe('home arena actions (AD-120)', () => {
  it('a drawing left half-way is the way in, ahead of the next mission', () => {
    expect(arenaActions({ ...base, draftKind: 'Encurtador de links' }).primary).toEqual({ id: 'resume', kind: 'Encurtador de links' });
  });

  it('first visit starts the tutorial; afterwards the next mission; with the track sealed, the review', () => {
    expect(arenaActions({ ...base, current: { id: 'url-shortener', kind: 'Encurtador de links', tutorial: true }, firstVisit: true }).primary).toEqual({ id: 'tutorial', missionId: 'url-shortener' });
    expect(arenaActions(base).primary).toEqual({ id: 'next', missionId: 'rate-limiter', kind: 'API que aguenta picos' });
    expect(arenaActions({ ...base, current: null }).primary).toEqual({ id: 'review' });
  });

  it('the daily diagnosis (once open) and the Ultimato (when on) sit beside it, the run to resume with its round', () => {
    expect(arenaActions(base).secondary).toEqual([{ id: 'diagnosis' }]);
    expect(arenaActions({ ...base, diagnosisOpen: false, ultimatum: { round: null } }).secondary).toEqual([{ id: 'ultimatum', round: null }]);
    expect(arenaActions({ ...base, ultimatum: { round: 4 } }).secondary).toEqual([{ id: 'diagnosis' }, { id: 'ultimatum', round: 4 }]);
  });
});
