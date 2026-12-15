import { DEFAULT_SAMPLE_SUBSCRIPTIONS } from '../data/sampleData';
import {
  AppSettings,
  ChannelSubscription,
  HistoryEntry,
  ImportMode,
  LocalPlaylist,
  LocalStoreData,
  SavedVideo,
} from '../types/models';
import { invokeTauri, isTauriRuntime } from './tauriBridge';

const BROWSER_STORE_KEY = 'tarbooztube_local_store_v1';

export function createDefaultSettings(inTauri = isTauriRuntime()): AppSettings {
  return {
    extractorMode: inTauri ? 'auto' : 'sample',
    ytDlpPath: 'yt-dlp',
    jsRuntime: '',
    companionUrl: '',
    companionToken: '',
    historyEnabled: false,
    cacheTtlMinutes: 15,
    defaultQuality: '720p',
    defaultPlaybackSpeed: '1',
    theme: 'dark',
  };
}

export function createDefaultStoreData(seedSamples = !isTauriRuntime()): LocalStoreData {
  const now = Date.now();
  return {
    version: 1,
    subscriptions: seedSamples ? [...DEFAULT_SAMPLE_SUBSCRIPTIONS] : [],
    savedVideos: [],
    playlists: [
      {
        id: 'watch-later',
        name: 'Watch Later',
        isSystem: true,
        videoIds: [],
        createdAt: now,
        updatedAt: now,
      },
    ],
    history: [],
    settings: createDefaultSettings(!seedSamples && isTauriRuntime()),
  };
}

function ensureWatchLater(data: LocalStoreData): LocalStoreData {
  const hasWatchLater = data.playlists.some((p) => p.id === 'watch-later');
  if (!hasWatchLater) {
    const now = Date.now();
    data.playlists.unshift({
      id: 'watch-later',
      name: 'Watch Later',
      isSystem: true,
      videoIds: [],
      createdAt: now,
      updatedAt: now,
    });
  }
  return data;
}

function readBrowserStore(): LocalStoreData {
  if (typeof localStorage === 'undefined') {
    return createDefaultStoreData(true);
  }
  const raw = localStorage.getItem(BROWSER_STORE_KEY);
  if (!raw) {
    const initial = createDefaultStoreData(true);
    localStorage.setItem(BROWSER_STORE_KEY, JSON.stringify(initial));
    return initial;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    const defaults = createDefaultStoreData(false);
    return ensureWatchLater({
      version: parsed.version ?? 1,
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      savedVideos: Array.isArray(parsed.savedVideos) ? parsed.savedVideos : [],
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : defaults.playlists,
      history: Array.isArray(parsed.history) ? parsed.history : [],
      settings: { ...createDefaultSettings(false), ...(parsed.settings ?? {}) },
    });
  } catch {
    const fallback = createDefaultStoreData(true);
    localStorage.setItem(BROWSER_STORE_KEY, JSON.stringify(fallback));
    return fallback;
  }
}

function writeBrowserStore(data: LocalStoreData): LocalStoreData {
  const normalized = ensureWatchLater({ ...data });
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(BROWSER_STORE_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

/**
 * Supports TarboozTube JSON backups, FreeTube profile/subscription JSON, and basic OPML XML.
 */
export function parseImportedText(raw: string): {
  kind: 'tarbooztube' | 'subscriptions';
  storeData?: LocalStoreData;
  subscriptions?: ChannelSubscription[];
} {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<')) {
    // OPML XML import (<outline text="Channel" xmlUrl="https://www.youtube.com/feeds/videos.xml?channel_id=UC..." />)
    const subs: ChannelSubscription[] = [];
    const outlineRegex = /<outline\b[^>]*>/gi;
    let match: RegExpExecArray | null;
    while ((match = outlineRegex.exec(trimmed)) !== null) {
      const tag = match[0];
      const xmlUrlMatch = /xmlUrl=["']([^"']+)["']/i.exec(tag);
      const titleMatch = /(?:title|text)=["']([^"']+)["']/i.exec(tag);
      if (xmlUrlMatch?.[1]) {
        const chMatch = /channel_id=([^&"']+)/i.exec(xmlUrlMatch[1]);
        if (chMatch?.[1]) {
          subs.push({
            channelId: chMatch[1],
            name: titleMatch?.[1] ?? chMatch[1],
            url: `https://www.youtube.com/channel/${chMatch[1]}`,
            subscribedAt: Date.now(),
          });
        }
      }
    }
    if (subs.length === 0) {
      throw new Error('No YouTube channel entries found in OPML file.');
    }
    return { kind: 'subscriptions', subscriptions: subs };
  }

  const parsed = JSON.parse(trimmed) as Record<string, unknown>;

  // Full TarboozTube store export
  if (Array.isArray(parsed.subscriptions) && parsed.settings && Array.isArray(parsed.playlists)) {
    return {
      kind: 'tarbooztube',
      storeData: ensureWatchLater(parsed as unknown as LocalStoreData),
    };
  }

  // FreeTube subscription export array or { subscriptions: [...] }
  const candidateArr = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.subscriptions)
      ? parsed.subscriptions
      : null;

  if (candidateArr) {
    const subs: ChannelSubscription[] = [];
    for (const item of candidateArr) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const id = (rec.channelId ?? rec.id) as string | undefined;
        const name = (rec.name ?? rec.channelName ?? id) as string | undefined;
        if (id && name) {
          subs.push({
            channelId: id,
            name,
            handle: typeof rec.handle === 'string' ? rec.handle : null,
            url:
              typeof rec.url === 'string'
                ? rec.url
                : `https://www.youtube.com/channel/${id}`,
            avatarUrl: typeof rec.avatarUrl === 'string' ? rec.avatarUrl : null,
            subscribedAt: typeof rec.subscribedAt === 'number' ? rec.subscribedAt : Date.now(),
          });
        }
      }
    }
    if (subs.length > 0) {
      return { kind: 'subscriptions', subscriptions: subs };
    }
  }

  throw new Error('Unrecognized backup format. Expected TarboozTube JSON, FreeTube JSON, or YouTube OPML.');
}

export class StorageService {
  async getAll(): Promise<LocalStoreData> {
    if (isTauriRuntime()) {
      return invokeTauri<LocalStoreData>('get_store_data');
    }
    return readBrowserStore();
  }

  async updateSettings(settings: AppSettings): Promise<AppSettings> {
    if (isTauriRuntime()) {
      return invokeTauri<AppSettings>('update_settings', { settings });
    }
    const store = readBrowserStore();
    store.settings = settings;
    writeBrowserStore(store);
    return settings;
  }

  async subscribe(subscription: ChannelSubscription): Promise<ChannelSubscription[]> {
    if (isTauriRuntime()) {
      return invokeTauri<ChannelSubscription[]>('subscribe_channel', { subscription });
    }
    const store = readBrowserStore();
    const idx = store.subscriptions.findIndex((s) => s.channelId === subscription.channelId);
    if (idx >= 0) {
      store.subscriptions[idx] = subscription;
    } else {
      store.subscriptions.push(subscription);
    }
    writeBrowserStore(store);
    return store.subscriptions;
  }

  async unsubscribe(channelId: string): Promise<ChannelSubscription[]> {
    if (isTauriRuntime()) {
      return invokeTauri<ChannelSubscription[]>('unsubscribe_channel', { channelId });
    }
    const store = readBrowserStore();
    store.subscriptions = store.subscriptions.filter((s) => s.channelId !== channelId);
    writeBrowserStore(store);
    return store.subscriptions;
  }

  async saveVideo(video: SavedVideo): Promise<SavedVideo[]> {
    if (isTauriRuntime()) {
      return invokeTauri<SavedVideo[]>('save_video', { video });
    }
    const store = readBrowserStore();
    if (!store.savedVideos.some((v) => v.videoId === video.videoId)) {
      store.savedVideos.unshift(video);
    }
    writeBrowserStore(store);
    return store.savedVideos;
  }

  async unsaveVideo(videoId: string): Promise<SavedVideo[]> {
    if (isTauriRuntime()) {
      return invokeTauri<SavedVideo[]>('unsave_video', { videoId });
    }
    const store = readBrowserStore();
    store.savedVideos = store.savedVideos.filter((v) => v.videoId !== videoId);
    store.playlists = store.playlists.map((pl) => ({
      ...pl,
      videoIds: pl.videoIds.filter((id) => id !== videoId),
    }));
    writeBrowserStore(store);
    return store.savedVideos;
  }

  async createPlaylist(name: string): Promise<LocalPlaylist> {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Playlist name cannot be empty.');
    }
    if (isTauriRuntime()) {
      return invokeTauri<LocalPlaylist>('create_playlist', { name: trimmed });
    }
    const store = readBrowserStore();
    const now = Date.now();
    const playlist: LocalPlaylist = {
      id: `pl-${now}`,
      name: trimmed,
      isSystem: false,
      videoIds: [],
      createdAt: now,
      updatedAt: now,
    };
    store.playlists.push(playlist);
    writeBrowserStore(store);
    return playlist;
  }

  async deletePlaylist(playlistId: string): Promise<LocalPlaylist[]> {
    if (isTauriRuntime()) {
      return invokeTauri<LocalPlaylist[]>('delete_playlist', { playlistId });
    }
    const store = readBrowserStore();
    const target = store.playlists.find((p) => p.id === playlistId);
    if (target?.isSystem) {
      throw new Error('Cannot delete system playlist.');
    }
    store.playlists = store.playlists.filter((p) => p.id !== playlistId);
    writeBrowserStore(store);
    return store.playlists;
  }

  async addToPlaylist(playlistId: string, video: SavedVideo): Promise<LocalStoreData> {
    if (isTauriRuntime()) {
      return invokeTauri<LocalStoreData>('add_to_playlist', { playlistId, video });
    }
    const store = readBrowserStore();
    if (!store.savedVideos.some((v) => v.videoId === video.videoId)) {
      store.savedVideos.unshift(video);
    }
    const pl = store.playlists.find((p) => p.id === playlistId);
    if (!pl) {
      throw new Error(`Playlist not found: ${playlistId}`);
    }
    if (!pl.videoIds.includes(video.videoId)) {
      pl.videoIds.unshift(video.videoId);
      pl.updatedAt = Date.now();
    }
    return writeBrowserStore(store);
  }

  async removeFromPlaylist(playlistId: string, videoId: string): Promise<LocalPlaylist[]> {
    if (isTauriRuntime()) {
      return invokeTauri<LocalPlaylist[]>('remove_from_playlist', { playlistId, videoId });
    }
    const store = readBrowserStore();
    const pl = store.playlists.find((p) => p.id === playlistId);
    if (!pl) {
      throw new Error(`Playlist not found: ${playlistId}`);
    }
    pl.videoIds = pl.videoIds.filter((id) => id !== videoId);
    pl.updatedAt = Date.now();
    writeBrowserStore(store);
    return store.playlists;
  }

  async recordHistory(entry: HistoryEntry): Promise<HistoryEntry[]> {
    if (isTauriRuntime()) {
      return invokeTauri<HistoryEntry[]>('record_history', { entry });
    }
    const store = readBrowserStore();
    if (!store.settings.historyEnabled) {
      return store.history;
    }
    store.history = [entry, ...store.history.filter((h) => h.videoId !== entry.videoId)].slice(
      0,
      250
    );
    writeBrowserStore(store);
    return store.history;
  }

  async clearHistory(): Promise<void> {
    if (isTauriRuntime()) {
      await invokeTauri<void>('clear_history');
      return;
    }
    const store = readBrowserStore();
    store.history = [];
    writeBrowserStore(store);
  }

  async exportJson(): Promise<string> {
    if (isTauriRuntime()) {
      return invokeTauri<string>('export_data');
    }
    return JSON.stringify(readBrowserStore(), null, 2);
  }

  async importData(rawText: string, mode: ImportMode): Promise<LocalStoreData> {
    const parsed = parseImportedText(rawText);

    if (parsed.kind === 'subscriptions' && parsed.subscriptions) {
      if (mode === 'replace') {
        const current = await this.getAll();
        const next: LocalStoreData = {
          ...current,
          subscriptions: parsed.subscriptions,
        };
        if (isTauriRuntime()) {
          return invokeTauri<LocalStoreData>('import_data', {
            rawJson: JSON.stringify(next),
            mode: 'replace',
          });
        }
        return writeBrowserStore(next);
      }
      for (const sub of parsed.subscriptions) {
        await this.subscribe(sub);
      }
      return this.getAll();
    }

    const storePayload = parsed.storeData!;
    if (isTauriRuntime()) {
      return invokeTauri<LocalStoreData>('import_data', {
        rawJson: JSON.stringify(storePayload),
        mode,
      });
    }

    const current = readBrowserStore();
    if (mode === 'replace') {
      return writeBrowserStore(storePayload);
    }

    const seenSubs = new Set(current.subscriptions.map((s) => s.channelId));
    for (const sub of storePayload.subscriptions) {
      if (!seenSubs.has(sub.channelId)) {
        seenSubs.add(sub.channelId);
        current.subscriptions.push(sub);
      }
    }

    const seenSaved = new Set(current.savedVideos.map((v) => v.videoId));
    for (const v of storePayload.savedVideos) {
      if (!seenSaved.has(v.videoId)) {
        seenSaved.add(v.videoId);
        current.savedVideos.push(v);
      }
    }

    for (const incPl of storePayload.playlists) {
      const existing = current.playlists.find((p) => p.id === incPl.id);
      if (existing) {
        for (const vidId of incPl.videoIds) {
          if (!existing.videoIds.includes(vidId)) {
            existing.videoIds.push(vidId);
          }
        }
      } else {
        current.playlists.push(incPl);
      }
    }

    return writeBrowserStore(current);
  }
}

export const storageService = new StorageService();
