import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { evaluateMission, getMission, MISSION_FIXTURES } from '@sdq/shared';
import { toCanvas } from '../mission/test-fixtures';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore, setGraph } from '../session/session-store';
import { manualClock, type ManualClock } from '../mission/manual-clock';
import { setLocale } from '../i18n/locale';

const F1 = getMission('url-shortener')!;
const GREAT = MISSION_FIXTURES['url-shortener/great']!;

describe('linha de status do HUD numa missão v2 (MISSOES-V2 §5.4)', () => {
  let container: HTMLDivElement;
  let clock: ManualClock;
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    clock = manualClock();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  it('F1, desenho ótimo com o slider em outro mix: status e meta "Aguentar o link espalhado" mostram o mesmo teto e gargalo', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph({ ...GREAT, simulation: { ...GREAT.simulation!, readRatio: 80 } });
    clock.advance(250);
    const live = evaluateMission(F1, GREAT).steps.find((s) => s.id === 'hold')!.live;
    const [, maxRps, bottleneck] = /Aguenta ([\d.]+) de [\d.]+ RPS · gargalo: (.+)$/.exec(live)!;
    const status = container.querySelector('[data-testid="canvas-capacity"]')!.textContent!;
    expect(status).toContain(`Aguenta até ${maxRps} RPS; gargalo: ${bottleneck}.`);
  });

  it('fora de missão v2 o status segue a carga do jogador', () => {
    mountPhaseNavigation(container, { problemId: '__sandbox__', mode: 'sandbox', missionClock: clock });
    setGraph({ ...GREAT, simulation: { ...GREAT.simulation!, readRatio: 80 } });
    const status = container.querySelector('[data-testid="canvas-capacity"]')?.textContent ?? '';
    expect(status).toContain('gargalo: SQL');
  });
});
