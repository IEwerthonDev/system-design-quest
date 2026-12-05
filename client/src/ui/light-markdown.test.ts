import { describe, expect, it } from 'vitest';
import { renderLightMarkdown } from './light-markdown';

describe('renderLightMarkdown', () => {
  it('turns **bold** into <strong> and leaves no asterisks behind', () => {
    const el = document.createElement('div');
    renderLightMarkdown(el, '1. **SPOF**: o API Gateway tem 1 réplica.\n2. **Cache** ok');
    expect(el.textContent).toBe('1. SPOF: o API Gateway tem 1 réplica.\n2. Cache ok');
    expect([...el.querySelectorAll('strong')].map((s) => s.textContent)).toEqual(['SPOF', 'Cache']);
  });

  it('drops heading hashes and bolds the line', () => {
    const el = document.createElement('div');
    renderLightMarkdown(el, '### Gargalos\nApp Server');
    expect(el.textContent).toBe('Gargalos\nApp Server');
    expect(el.querySelector('strong')?.textContent).toBe('Gargalos');
  });

  it('never parses HTML', () => {
    const el = document.createElement('div');
    renderLightMarkdown(el, '<img src=x onerror=alert(1)> **ok**');
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('<img src=x onerror=alert(1)> ok');
  });
});
