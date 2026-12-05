import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss, { type AtRule, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const ast = postcss.parse(readFileSync(resolve(__dirname, 'landing.css'), 'utf8'));
const lineRules = (): Rule[] => {
  const found: Rule[] = [];
  ast.walkRules((r) => {
    if (r.selectors.some((s) => s.includes('.lp-h1-line'))) found.push(r);
  });
  return found;
};

describe('h1 entrance (LANDING-V2 §6: rises once, never hides the LCP)', () => {
  it('animates only while the visitor allows motion', () => {
    const animated = lineRules().filter((r) => r.some((d) => d.type === 'decl' && d.prop.startsWith('animation')));
    expect(animated.length).toBeGreaterThan(0);
    for (const r of animated) {
      const media = r.parent as AtRule;
      expect(media.type).toBe('atrule');
      expect(media.params).toContain('prefers-reduced-motion: no-preference');
    }
  });

  it('uses only transform and opacity, and the text is already visible on the first frame', () => {
    let keyframes: AtRule | undefined;
    ast.walkAtRules('keyframes', (k) => {
      if (k.params === 'lp-h1-rise') keyframes = k;
    });
    expect(keyframes).toBeDefined();
    const props = new Set<string>();
    keyframes!.walkDecls((d) => {
      props.add(d.prop);
    });
    expect([...props].sort()).toEqual(['opacity', 'transform']);
    const from = keyframes!.nodes!.find((n) => n.type === 'rule' && n.selector === 'from') as Rule;
    const opacity = Number(from.nodes.find((n) => n.type === 'decl' && n.prop === 'opacity')?.toString().split(':')[1]);
    expect(opacity).toBeGreaterThan(0);
  });

  it('runs once, short', () => {
    const decl = lineRules().flatMap((r) => r.nodes).find((n) => n.type === 'decl' && n.prop === 'animation');
    expect(decl?.toString()).toMatch(/lp-h1-rise \d{3}ms/);
    expect(decl?.toString()).not.toMatch(/infinite/);
  });
});
