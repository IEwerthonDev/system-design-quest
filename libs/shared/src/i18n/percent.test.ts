import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOONS } from '../rogue/boons';
import { CURSES } from '../rogue/curses';
import { RELICS } from '../rogue/relics';
import { describePrereq } from '../rogue/prereq';
import { formatMetric } from '../missions/evaluate-mission';
import { hasLoosePercent, percentText } from './percent';

const ROOT = resolve(__dirname, '../../../..');
const SOURCES = ['client/src', 'libs/shared/src', 'server/src', 'api'];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|md|html)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(path);
  }
  return out;
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

describe('percentText', () => {
  it('joins the number and % with a no-break space in Portuguese and none in English', () => {
    expect(percentText('90', 'pt')).toBe('90\u00a0%');
    expect(percentText(12.5, 'pt-BR')).toBe('12.5\u00a0%');
    expect(percentText('90', 'en')).toBe('90%');
  });

  it('formatMetric and prerequisites use it', () => {
    expect(formatMetric('utilization', 0.9, 'pt-BR')).toBe('90\u00a0%');
    expect(formatMetric('utilization', 0.9, 'en')).toBe('90%');
    expect(describePrereq({ workload: { writeShareMin: 0.3 } }, 'pt')).toBe('escritas ≥ 30\u00a0% da carga');
    expect(describePrereq({ purseUseMin: 0.8 }, 'en')).toBe('cost ≥ 80% of the ceiling');
  });
});

describe('hasLoosePercent', () => {
  it('finds an ordinary space between a number or placeholder and %', () => {
    expect(hasLoosePercent('cai 90 % das vezes')).toBe(true);
    expect(hasLoosePercent('segura {pct} %')).toBe(true);
    expect(hasLoosePercent('cai 90\u00a0% das vezes')).toBe(false);
    expect(hasLoosePercent('falls 90% of the time')).toBe(false);
  });
});

describe('no "%" alone on the next line', () => {
  it('Ultimato codex texts (curses, Bênçãos, relics) keep the number with its %', () => {
    const loose = strings([CURSES, BOONS, RELICS]).filter(hasLoosePercent);
    expect(loose).toEqual([]);
  });

  it('no source string writes a number and % with an ordinary space', () => {
    const loose: string[] = [];
    for (const base of SOURCES) {
      for (const file of sourceFiles(join(ROOT, base))) {
        readFileSync(file, 'utf8')
          .split('\n')
          .forEach((line, i) => {
            if (/^\s*(\*|\/\/|\/\*)/.test(line)) return;
            if (hasLoosePercent(line)) loose.push(`${file.slice(ROOT.length + 1)}:${i + 1}`);
          });
      }
    }
    expect(loose).toEqual([]);
  });
});
