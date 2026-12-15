import { describe, expect, it } from 'vitest';
import { formatDuration, formatViewCount, sortFeedTimestamp } from '../src/utils/format';

describe('format utilities', () => {
  it('formats durations cleanly', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3661)).toBe('1:01:01');
    expect(formatDuration(null)).toBe('--:--');
  });

  it('formats view counts', () => {
    expect(formatViewCount(950)).toBe('950 views');
    expect(formatViewCount(12500)).toBe('12.5K views');
    expect(formatViewCount(2_000_000)).toBe('2M views');
  });

  it('computes sortable timestamps from timestamp or YYYYMMDD', () => {
    expect(sortFeedTimestamp({ publishedTimestamp: 1700000000 })).toBe(1700000000);
    const ymd = sortFeedTimestamp({ publishedAt: '20261201' });
    expect(ymd).toBe(Math.floor(Date.UTC(2026, 11, 1) / 1000));
  });
});
