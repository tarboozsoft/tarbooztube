import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TtlCache } from '../src/services/cache';

describe('TtlCache', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('stores and retrieves values before expiration', () => {
    const cache = new TtlCache('test_cache:');
    cache.set('feed', { items: [1, 2, 3] }, 5);
    expect(cache.get<{ items: number[] }>('feed')).toEqual({ items: [1, 2, 3] });
    expect(cache.countValid()).toBe(1);
  });

  it('expires values after TTL passes', () => {
    vi.useFakeTimers();
    try {
      const cache = new TtlCache('test_cache_ttl:');
      cache.set('short', 'abc', 1);
      expect(cache.get<string>('short')).toBe('abc');
      vi.advanceTimersByTime(61_000);
      expect(cache.get<string>('short')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears all entries', () => {
    const cache = new TtlCache('test_cache_clr:');
    cache.set('a', 1, 10);
    cache.clear();
    expect(cache.get<number>('a')).toBeNull();
  });
});
