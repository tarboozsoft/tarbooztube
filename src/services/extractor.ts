import { getSampleVideoDetail, SAMPLE_CHANNELS, SAMPLE_VIDEOS } from '../data/sampleData';
import {
  AppSettings,
  CacheStats,
  ChannelFeedResult,
  ChannelInfo,
  ChannelSubscription,
  ChannelSyncState,
  ExtractorErrorPayload,
  ExtractorHealth,
  SearchFilter,
  SearchResult,
  UpdateResult,
  VideoDetail,
  VideoSummary,
} from '../types/models';
import { parseChannelInput } from '../utils/channelParser';
import { sortFeedTimestamp } from '../utils/format';
import { frontendCache } from './cache';
import { invokeTauri, isTauriRuntime } from './tauriBridge';

export function formatExtractorError(err: unknown): { message: string; hint?: string | null } {
  if (err && typeof err === 'object') {
    const rec = err as Partial<ExtractorErrorPayload>;
    if (typeof rec.message === 'string') {
      return { message: rec.message, hint: rec.hint ?? null };
    }
  }
  if (err instanceof Error) {
    return { message: err.message };
  }
  return { message: String(err) };
}

async function companionFetch<T>(
  path: string,
  settings: AppSettings
): Promise<T> {
  const base = settings.companionUrl.trim().replace(/\/+$/, '');
  if (!base) {
    throw {
      code: 'companionNotConfigured',
      message: 'Companion extractor URL is not configured.',
      hint: 'Enter your self-hosted Companion URL in Settings or switch to Sample Mode.',
    } satisfies ExtractorErrorPayload;
  }

  const headers: Record<string, string> = {};
  if (settings.companionToken.trim()) {
    headers.Authorization = `Bearer ${settings.companionToken.trim()}`;
  }

  const resp = await fetch(`${base}${path}`, { headers });
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw {
      code: 'commandFailed',
      message: `Companion HTTP ${resp.status}: ${body || resp.statusText}`,
    } satisfies ExtractorErrorPayload;
  }
  return (await resp.json()) as T;
}

function shouldUseSampleMode(settings: AppSettings): boolean {
  if (settings.extractorMode === 'sample') return true;
  if (!isTauriRuntime() && settings.extractorMode === 'auto' && !settings.companionUrl.trim()) {
    return true;
  }
  return false;
}

export class ExtractorService {
  async resolveChannel(input: string, settings: AppSettings): Promise<ChannelInfo> {
    const parsed = parseChannelInput(input);
    const normalized = parsed?.normalizedUrl ?? input.trim();

    if (shouldUseSampleMode(settings)) {
      const lower = input.toLowerCase();
      const match = SAMPLE_CHANNELS.find(
        (c) =>
          c.channelId.toLowerCase() === lower ||
          c.handle?.toLowerCase() === lower ||
          c.name.toLowerCase().includes(lower) ||
          c.url.toLowerCase() === normalized.toLowerCase()
      );
      if (match) return match;

      const label = parsed?.handle ?? parsed?.channelId ?? input.trim();
      return {
        channelId: parsed?.channelId ?? `UCcustom_${label.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || 'demo'}`,
        name: label.replace(/^@/, ''),
        handle: parsed?.handle ?? null,
        url: normalized,
        subscriberText: 'Local custom subscription',
      };
    }

    if (isTauriRuntime()) {
      return invokeTauri<ChannelInfo>('resolve_channel', { input: normalized });
    }

    return companionFetch<ChannelInfo>(
      `/api/channel/resolve?input=${encodeURIComponent(normalized)}`,
      settings
    );
  }

  async fetchChannelVideos(
    channelInput: string,
    limit: number,
    forceRefresh: boolean,
    settings: AppSettings
  ): Promise<ChannelFeedResult> {
    const cacheKey = `ch_videos:${channelInput.toLowerCase()}:${limit}`;
    if (!forceRefresh) {
      const cached = frontendCache.get<ChannelFeedResult>(cacheKey);
      if (cached) {
        return { ...cached, fromCache: true };
      }
    }

    let result: ChannelFeedResult;
    if (shouldUseSampleMode(settings)) {
      const lower = channelInput.toLowerCase();
      const channel =
        SAMPLE_CHANNELS.find(
          (c) =>
            c.channelId.toLowerCase() === lower ||
            c.url.toLowerCase() === lower ||
            c.handle?.toLowerCase() === lower
        ) ?? {
          channelId: channelInput,
          name: channelInput,
          url: channelInput,
        };
      const videos = SAMPLE_VIDEOS.filter((v) => v.channelId === channel.channelId).slice(0, limit);
      result = { channel, videos, fromCache: false };
    } else if (isTauriRuntime()) {
      result = await invokeTauri<ChannelFeedResult>('fetch_channel_videos', {
        channelInput,
        limit,
        forceRefresh,
      });
    } else {
      result = await companionFetch<ChannelFeedResult>(
        `/api/channel/videos?input=${encodeURIComponent(channelInput)}&limit=${limit}`,
        settings
      );
    }

    frontendCache.set(cacheKey, result, settings.cacheTtlMinutes);
    return result;
  }

  async fetchUnifiedFeed(
    subscriptions: ChannelSubscription[],
    settings: AppSettings,
    forceRefresh: boolean,
    onProgress?: (states: Record<string, ChannelSyncState>) => void
  ): Promise<{ videos: VideoSummary[]; channelStates: Record<string, ChannelSyncState> }> {
    const states: Record<string, ChannelSyncState> = {};
    for (const sub of subscriptions) {
      states[sub.channelId] = {
        channelId: sub.channelId,
        channelName: sub.name,
        status: 'loading',
      };
    }
    onProgress?.({ ...states });

    const allVideos: VideoSummary[] = [];
    const seenIds = new Set<string>();
    const queue = [...subscriptions];
    const concurrency = 3;

    const worker = async () => {
      while (queue.length > 0) {
        const sub = queue.shift();
        if (!sub) break;
        try {
          const res = await this.fetchChannelVideos(sub.url || sub.channelId, 12, forceRefresh, settings);
          for (const vid of res.videos) {
            if (!seenIds.has(vid.videoId)) {
              seenIds.add(vid.videoId);
              allVideos.push({
                ...vid,
                channelId: vid.channelId || sub.channelId,
                channelName: vid.channelName || sub.name,
              });
            }
          }
          states[sub.channelId] = {
            channelId: sub.channelId,
            channelName: sub.name,
            status: 'success',
            fromCache: res.fromCache,
            videoCount: res.videos.length,
          };
        } catch (err) {
          const parsed = formatExtractorError(err);
          states[sub.channelId] = {
            channelId: sub.channelId,
            channelName: sub.name,
            status: 'error',
            error: parsed.message,
            hint: parsed.hint,
          };
        }
        onProgress?.({ ...states });
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, Math.max(1, subscriptions.length)) }, () =>
        worker()
      )
    );

    allVideos.sort((a, b) => sortFeedTimestamp(b) - sortFeedTimestamp(a));
    return { videos: allVideos, channelStates: states };
  }

  async search(
    query: string,
    filter: SearchFilter,
    limit: number,
    settings: AppSettings
  ): Promise<SearchResult> {
    const q = query.trim();
    if (!q) {
      return { videos: [], channels: [], fromCache: false };
    }

    const cacheKey = `search:${filter}:${q.toLowerCase()}:${limit}`;
    const cached = frontendCache.get<SearchResult>(cacheKey);
    if (cached) {
      return { ...cached, fromCache: true };
    }

    let result: SearchResult;
    if (shouldUseSampleMode(settings)) {
      const lower = q.toLowerCase();
      const videos =
        filter === 'channels'
          ? []
          : SAMPLE_VIDEOS.filter(
              (v) =>
                v.title.toLowerCase().includes(lower) ||
                v.channelName.toLowerCase().includes(lower) ||
                (v.descriptionSnippet ?? '').toLowerCase().includes(lower)
            );
      const channels =
        filter === 'videos'
          ? []
          : SAMPLE_CHANNELS.filter(
              (c) =>
                c.name.toLowerCase().includes(lower) ||
                (c.handle ?? '').toLowerCase().includes(lower) ||
                (c.description ?? '').toLowerCase().includes(lower)
            );
      result = { videos, channels, fromCache: false };
    } else if (isTauriRuntime()) {
      result = await invokeTauri<SearchResult>('search_youtube', {
        query: q,
        filter,
        limit,
      });
    } else {
      result = await companionFetch<SearchResult>(
        `/api/search?q=${encodeURIComponent(q)}&filter=${encodeURIComponent(filter)}&limit=${limit}`,
        settings
      );
    }

    frontendCache.set(cacheKey, result, Math.min(settings.cacheTtlMinutes, 10));
    return result;
  }

  async fetchVideo(
    videoId: string,
    forceRefresh: boolean,
    settings: AppSettings
  ): Promise<VideoDetail> {
    const cacheKey = `video:${videoId}`;
    if (!forceRefresh) {
      const cached = frontendCache.get<VideoDetail>(cacheKey);
      if (cached) return cached;
    }

    let detail: VideoDetail;
    if (shouldUseSampleMode(settings) || videoId.startsWith('tbzDemo')) {
      detail = getSampleVideoDetail(videoId);
    } else if (isTauriRuntime()) {
      detail = await invokeTauri<VideoDetail>('fetch_video', { videoId, forceRefresh });
    } else {
      detail = await companionFetch<VideoDetail>(
        `/api/video?id=${encodeURIComponent(videoId)}`,
        settings
      );
    }

    frontendCache.set(cacheKey, detail, Math.min(settings.cacheTtlMinutes, 10));
    return detail;
  }

  async checkHealth(settings: AppSettings): Promise<ExtractorHealth> {
    if (shouldUseSampleMode(settings)) {
      return {
        platform: isTauriRuntime() ? 'desktop' : 'web',
        activeBackend: 'sample',
        available: true,
        message: 'Sample/Mock fallback mode active (works offline with demo videos & local storage).',
        warnings: isTauriRuntime()
          ? []
          : ['Running in standalone browser preview. For live YouTube extraction, run via `npm run tauri dev` or connect a Companion endpoint.'],
      };
    }

    if (isTauriRuntime()) {
      return invokeTauri<ExtractorHealth>('check_extractor_health');
    }

    try {
      const data = await companionFetch<{ ytDlpVersion?: string; jsRuntime?: string }>(
        '/api/health',
        settings
      );
      return {
        platform: 'web',
        activeBackend: 'companion',
        available: true,
        ytDlpVersion: data.ytDlpVersion ?? null,
        jsRuntimeDetected: data.jsRuntime ?? null,
        companionReachable: true,
        message: `Connected to Companion server at ${settings.companionUrl}`,
        warnings: [],
      };
    } catch (err) {
      const parsed = formatExtractorError(err);
      return {
        platform: 'web',
        activeBackend: 'companion',
        available: false,
        companionReachable: false,
        message: parsed.message,
        warnings: parsed.hint ? [parsed.hint] : [],
      };
    }
  }

  async updateYtDlp(): Promise<UpdateResult> {
    if (!isTauriRuntime()) {
      throw new Error('yt-dlp self-update is only available inside the TarboozTube desktop app.');
    }
    return invokeTauri<UpdateResult>('update_yt_dlp');
  }

  async clearCache(): Promise<void> {
    frontendCache.clear();
    if (isTauriRuntime()) {
      await invokeTauri<void>('clear_cache');
    }
  }

  async getCacheStats(): Promise<CacheStats> {
    if (isTauriRuntime()) {
      return invokeTauri<CacheStats>('get_cache_stats');
    }
    const count = frontendCache.countValid();
    return { entryCount: count, validCount: count };
  }
}

export const extractorService = new ExtractorService();
