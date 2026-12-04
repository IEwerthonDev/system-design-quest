import { describe, expect, it } from 'vitest';
import { formatLatencyMs, formatLatencyPair } from './format-latency';

describe('latency formatting', () => {
  it('shows a dash instead of 0ms when nothing is served', () => {
    expect(formatLatencyMs(0, 0)).toBe('—');
    expect(formatLatencyMs(120, 0)).toBe('—');
    expect(formatLatencyPair(0, 0, 0)).toBe('—');
  });

  it('shows milliseconds while requests are served', () => {
    expect(formatLatencyMs(42.5, 99.9)).toBe('42.5ms');
    expect(formatLatencyPair(30, 85, 99)).toBe('30 / 85ms');
  });
});

describe('resilience report row', () => {
  it('does not print "p99 0ms" for an event that took availability to zero', async () => {
    const { mountResilienceReport } = await import('./resilience-report');
    const host = document.createElement('div');
    const report = mountResilienceReport(host, { onClear: () => undefined });
    report.sync([
      { eventId: 'az_failure', eventLabelEn: 'AZ failure', eventLabelPt: 'Falha de AZ', minAvailability: 0, p99Ms: 0, verdict: 'FAILED' },
    ]);
    expect(host.textContent).not.toContain('0ms');
    expect(host.textContent).toContain('p99 —');
  });
});
