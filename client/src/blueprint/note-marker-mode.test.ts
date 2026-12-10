import { describe, expect, it } from 'vitest';
import { POSTIT_GAP_ENTER, POSTIT_GAP_EXIT, minCardGap, noteMarkerMode, postitZoomThreshold } from './note-marker-mode';

const box = (x: number, y: number, w = 200, h = 90) => ({ x, y, w, h });

describe('noteMarkerMode (AD-137: post-it quando o vão comporta, ponto quando não)', () => {
  it('o celular do link (vão ~35 px) é ponto; vão ≥ 50 px é post-it', () => {
    expect(noteMarkerMode(35)).toBe('dot');
    expect(noteMarkerMode(POSTIT_GAP_ENTER)).toBe('postit');
    expect(noteMarkerMode(120)).toBe('postit');
  });

  it('histerese: perto do limiar o modo não troca a cada passo de zoom', () => {
    expect(POSTIT_GAP_EXIT).toBeLessThan(POSTIT_GAP_ENTER);
    const between = (POSTIT_GAP_ENTER + POSTIT_GAP_EXIT) / 2;
    expect(noteMarkerMode(between, 'postit')).toBe('postit');
    expect(noteMarkerMode(between, 'dot')).toBe('dot');
    expect(noteMarkerMode(POSTIT_GAP_EXIT - 0.5, 'postit')).toBe('dot');
    expect(noteMarkerMode(POSTIT_GAP_ENTER, 'dot')).toBe('postit');
    let mode = noteMarkerMode(30);
    const seen = [mode];
    for (const gap of [44, 47, 49, 47, 44, 50, 48, 45, 43, 45, 41]) {
      mode = noteMarkerMode(gap, mode);
      seen.push(mode);
    }
    expect(seen).toEqual(['dot', 'dot', 'dot', 'dot', 'dot', 'dot', 'postit', 'postit', 'postit', 'postit', 'postit', 'dot']);
  });

  it('o vão é o menor afastamento entre dois cartões; o limiar de zoom sai dele', () => {
    expect(minCardGap([box(0, 0), box(260, 0), box(0, 300)])).toBe(60);
    expect(minCardGap([box(0, 0), box(150, 0)])).toBe(0);
    expect(minCardGap([box(0, 0)])).toBe(Infinity);
    expect(postitZoomThreshold(100)).toBe(0.5);
    expect(noteMarkerMode(100 * postitZoomThreshold(100))).toBe('postit');
    expect(postitZoomThreshold(Infinity)).toBe(0);
  });
});
