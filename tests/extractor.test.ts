import { beforeEach, describe, expect, it, vi } from 'vitest';
import { frontendCache } from '../src/services/cache';
import { ExtractorService } from '../src/services/extractor';
import { createDefaultSettings } from '../src/services/storage';
import { ChannelSubscription } from '../src/types/models';

describe('ExtractorService', () => {
  beforeEach(() => {
    localStorage.clear();
    frontendCache.clear();
    vi.restoreAllMocks();
  });

  it('returns sorted feed and isolates per-channel failures', async () => {
    const extractor = new ExtractorService();
    const settings = { ...createDefaultSettings(false), extractorMode: 'sample' as const };

    const subs: ChannelSubscription[] = [
      {
        channelId: 'UCtarboozLinux0000001',
        name: 'Open Kernel Lab',
        url: 'https://www.youtube.com/@openkernellab',
        subscribedAt: 1,
      },
      {
        channelId: 'UCbrokenChannel',
        name: 'Broken Channel',
        url: 'https://www.youtube.com/@broken',
        subscribedAt: 2,
      },
    ];

    const origFetch = extractor.fetchChannelVideos.bind(extractor);
    vi.spyOn(extractor, 'fetchChannelVideos').mockImplementation(async (input, limit, force, cfg) => {
      if (input.includes('broken')) {
        throw { code: 'networkError', message: 'Channel unreachable', hint: 'Try again later' };
      }
      return origFetch(input, limit, force, cfg);
    });

    const res = await extractor.fetchUnifiedFeed(subs, settings, true);
    expect(res.videos.length).toBeGreaterThan(0);
    expect(res.channelStates['UCtarboozLinux0000001']?.status).toBe('success');
    expect(res.channelStates['UCbrokenChannel']?.status).toBe('error');
    expect(res.channelStates['UCbrokenChannel']?.error).toBe('Channel unreachable');
  });

  it('routes companion mode requests to configured HTTP endpoint', async () => {
    const extractor = new ExtractorService();
    const settings = {
      ...createDefaultSettings(false),
      extractorMode: 'companion' as const,
      companionUrl: 'http://127.0.0.1:8787',
      companionToken: 'secret-token',
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ytDlpVersion: '2026.01.01', jsRuntime: 'node' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const health = await extractor.checkHealth(settings);
    expect(health.available).toBe(true);
    expect(health.activeBackend).toBe('companion');
    expect(health.ytDlpVersion).toBe('2026.01.01');
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8787/api/health', {
      headers: { Authorization: 'Bearer secret-token' },
    });
  });
});
