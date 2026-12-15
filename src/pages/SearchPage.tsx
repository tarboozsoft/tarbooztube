import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { ChannelCard } from '../components/ChannelCard';
import { VideoCard } from '../components/VideoCard';
import { extractorService, formatExtractorError } from '../services/extractor';
import {
  AppSettings,
  ChannelInfo,
  ChannelSubscription,
  SavedVideo,
  SearchFilter,
  VideoSummary,
} from '../types/models';
import { extractVideoId } from '../utils/channelParser';

interface Props {
  initialQuery: string;
  settings: AppSettings;
  subscribedIds: Set<string>;
  savedIds: Set<string>;
  watchLaterIds: Set<string>;
  onPlayVideo: (video: VideoSummary) => void;
  onPlayVideoId: (videoId: string) => void;
  onSubscribe: (sub: ChannelSubscription) => Promise<void>;
  onUnsubscribe: (channelId: string) => Promise<void>;
  onToggleSave: (video: SavedVideo) => void;
  onToggleWatchLater: (video: SavedVideo) => void;
}

export function SearchPage({
  initialQuery,
  settings,
  subscribedIds,
  savedIds,
  watchLaterIds,
  onPlayVideo,
  onPlayVideoId,
  onSubscribe,
  onUnsubscribe,
  onToggleSave,
  onToggleWatchLater,
}: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videos, setVideos] = useState<VideoSummary[]>([]);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [fromCache, setFromCache] = useState(false);

  const runSearch = async (q: string, f: SearchFilter) => {
    const trimmed = q.trim();
    if (!trimmed) return;

    const directVideoId = extractVideoId(trimmed);
    if (directVideoId) {
      onPlayVideoId(directVideoId);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await extractorService.search(trimmed, f, 18, settings);
      setVideos(res.videos);
      setChannels(res.channels);
      setFromCache(res.fromCache);
    } catch (err) {
      setError(formatExtractorError(err).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      setQuery(initialQuery);
      void runSearch(initialQuery, filter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query, filter);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Search</h1>
          <p className="page-subtitle">
            Search YouTube videos and channels, or paste a video link to open it directly
          </p>
        </div>
      </div>

      <form className="card-panel" onSubmit={handleSubmit} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder="Search keywords or paste youtube.com/watch?v=... link"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="select"
          value={filter}
          onChange={(e) => {
            const next = e.target.value as SearchFilter;
            setFilter(next);
            if (query.trim()) void runSearch(query, next);
          }}
        >
          <option value="all">All</option>
          <option value="videos">Videos</option>
          <option value="channels">Channels</option>
        </select>
        <button className="btn btn-primary" type="submit" disabled={loading || !query.trim()}>
          <Search size={15} /> {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      {error && (
        <div className="card-panel" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
          {error}
        </div>
      )}

      {fromCache && (
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 10 }}>
          Showing cached search results
        </div>
      )}

      {channels.length > 0 && (
        <div style={{ marginBottom: 22 }}>
          <h3 style={{ marginTop: 0 }}>Channels</h3>
          <div className="channel-list">
            {channels.map((ch) => {
              const isSub = subscribedIds.has(ch.channelId);
              return (
                <ChannelCard
                  key={ch.channelId}
                  channel={ch}
                  isSubscribed={isSub}
                  onToggleSubscribe={() =>
                    isSub
                      ? onUnsubscribe(ch.channelId)
                      : onSubscribe({
                          channelId: ch.channelId,
                          name: ch.name,
                          handle: ch.handle ?? null,
                          url: ch.url,
                          avatarUrl: ch.avatarUrl ?? null,
                          subscriberText: ch.subscriberText ?? null,
                          subscribedAt: Date.now(),
                        })
                  }
                />
              );
            })}
          </div>
        </div>
      )}

      {videos.length > 0 ? (
        <div className="video-grid">
          {videos.map((v) => (
            <VideoCard
              key={v.videoId}
              video={v}
              isSaved={savedIds.has(v.videoId)}
              inWatchLater={watchLaterIds.has(v.videoId)}
              onPlay={onPlayVideo}
              onToggleSave={onToggleSave}
              onToggleWatchLater={onToggleWatchLater}
            />
          ))}
        </div>
      ) : (
        !loading &&
        channels.length === 0 && (
          <div className="empty-state">
            <h3 style={{ marginTop: 0, color: 'var(--text)' }}>Search privately without an account</h3>
            <p>Try searching for &ldquo;Tauri&rdquo;, &ldquo;Local-first&rdquo;, or paste any YouTube video URL.</p>
          </div>
        )
      )}
    </div>
  );
}
