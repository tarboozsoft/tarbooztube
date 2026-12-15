export type ExtractorMode = 'auto' | 'ytDlp' | 'companion' | 'sample';
export type ThemeMode = 'dark' | 'light' | 'amoled';
export type NavTab = 'feed' | 'subscriptions' | 'saved' | 'search' | 'settings';
export type SearchFilter = 'all' | 'videos' | 'channels';
export type ImportMode = 'merge' | 'replace';

export interface ChannelSubscription {
  channelId: string;
  name: string;
  handle?: string | null;
  url: string;
  avatarUrl?: string | null;
  subscriberText?: string | null;
  subscribedAt: number;
}

export interface SavedVideo {
  videoId: string;
  title: string;
  channelId: string;
  channelName: string;
  thumbnailUrl: string;
  durationSeconds?: number | null;
  publishedAt?: string | null;
  savedAt: number;
}

export interface LocalPlaylist {
  id: string;
  name: string;
  isSystem: boolean;
  videoIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  videoId: string;
  title: string;
  channelId: string;
  channelName: string;
  thumbnailUrl: string;
  durationSeconds?: number | null;
  watchedAt: number;
  progressSeconds: number;
}

export interface AppSettings {
  extractorMode: ExtractorMode;
  ytDlpPath: string;
  jsRuntime: string;
  companionUrl: string;
  companionToken: string;
  historyEnabled: boolean;
  cacheTtlMinutes: number;
  defaultQuality: string;
  defaultPlaybackSpeed: string;
  theme: ThemeMode;
}

export interface LocalStoreData {
  version: number;
  subscriptions: ChannelSubscription[];
  savedVideos: SavedVideo[];
  playlists: LocalPlaylist[];
  history: HistoryEntry[];
  settings: AppSettings;
}

export interface VideoSummary {
  videoId: string;
  title: string;
  channelId: string;
  channelName: string;
  thumbnailUrl: string;
  durationSeconds?: number | null;
  viewCount?: number | null;
  publishedAt?: string | null;
  publishedTimestamp?: number | null;
  descriptionSnippet?: string | null;
}

export interface StreamFormat {
  formatId: string;
  qualityLabel: string;
  url: string;
  ext: string;
  mimeType?: string | null;
  height?: number | null;
  fps?: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
  bitrateKbps?: number | null;
}

export interface VideoDetail {
  videoId: string;
  title: string;
  channelId: string;
  channelName: string;
  channelUrl: string;
  channelAvatarUrl?: string | null;
  thumbnailUrl: string;
  description: string;
  durationSeconds?: number | null;
  viewCount?: number | null;
  publishedAt?: string | null;
  formats: StreamFormat[];
  extractorSource: string;
}

export interface ChannelInfo {
  channelId: string;
  name: string;
  handle?: string | null;
  url: string;
  avatarUrl?: string | null;
  subscriberText?: string | null;
  description?: string | null;
}

export interface ChannelFeedResult {
  channel: ChannelInfo;
  videos: VideoSummary[];
  fromCache: boolean;
}

export interface SearchResult {
  videos: VideoSummary[];
  channels: ChannelInfo[];
  fromCache: boolean;
}

export interface ExtractorHealth {
  platform: string;
  activeBackend: string;
  available: boolean;
  ytDlpVersion?: string | null;
  jsRuntimeDetected?: string | null;
  companionReachable?: boolean | null;
  message: string;
  warnings: string[];
}

export interface UpdateResult {
  updated: boolean;
  output: string;
}

export interface CacheStats {
  entryCount: number;
  validCount: number;
}

export type ExtractorErrorCode =
  | 'ytDlpNotFound'
  | 'jsRuntimeMissing'
  | 'outdatedExtractor'
  | 'companionNotConfigured'
  | 'mobileNativeStub'
  | 'networkError'
  | 'timeout'
  | 'parseError'
  | 'commandFailed'
  | 'unsupportedOnPlatform';

export interface ExtractorErrorPayload {
  code: ExtractorErrorCode;
  message: string;
  hint?: string | null;
}

export type ChannelSyncStatus = 'idle' | 'loading' | 'success' | 'error';

export interface ChannelSyncState {
  channelId: string;
  channelName: string;
  status: ChannelSyncStatus;
  fromCache?: boolean;
  videoCount?: number;
  error?: string;
  hint?: string | null;
}
