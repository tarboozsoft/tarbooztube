import React, { useState } from 'react';
import { Download, Plus, Upload } from 'lucide-react';
import { ChannelCard } from '../components/ChannelCard';
import { VideoCard } from '../components/VideoCard';
import {
  AppSettings,
  ChannelSubscription,
  ImportMode,
  SavedVideo,
  VideoSummary,
} from '../types/models';
import { extractorService, formatExtractorError } from '../services/extractor';
import { parseChannelInput } from '../utils/channelParser';

interface Props {
  subscriptions: ChannelSubscription[];
  settings: AppSettings;
  savedIds: Set<string>;
  watchLaterIds: Set<string>;
  onSubscribe: (sub: ChannelSubscription) => Promise<void>;
  onUnsubscribe: (channelId: string) => Promise<void>;
  onPlayVideo: (video: VideoSummary) => void;
  onToggleSave: (video: SavedVideo) => void;
  onToggleWatchLater: (video: SavedVideo) => void;
  onExport: () => Promise<void>;
  onImport: (raw: string, mode: ImportMode) => Promise<void>;
  onLoadSamples: () => Promise<void>;
  notify: (msg: string, kind?: 'info' | 'error') => void;
}

export function SubscriptionsPage({
  subscriptions,
  settings,
  savedIds,
  watchLaterIds,
  onSubscribe,
  onUnsubscribe,
  onPlayVideo,
  onToggleSave,
  onToggleWatchLater,
  onExport,
  onImport,
  onLoadSamples,
  notify,
}: Props) {
  const [input, setInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState<ChannelSubscription | null>(null);
  const [channelVideos, setChannelVideos] = useState<VideoSummary[]>([]);
  const [loadingChannel, setLoadingChannel] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseChannelInput(input);
    if (!parsed) return;

    setAdding(true);
    try {
      const info = await extractorService.resolveChannel(parsed.normalizedUrl, settings);
      await onSubscribe({
        channelId: info.channelId,
        name: info.name,
        handle: info.handle ?? parsed.handle ?? null,
        url: info.url,
        avatarUrl: info.avatarUrl ?? null,
        subscriberText: info.subscriberText ?? null,
        subscribedAt: Date.now(),
      });
      setInput('');
      notify(`Subscribed to ${info.name}`);
    } catch (err) {
      const e2 = formatExtractorError(err);
      notify(e2.message, 'error');
    } finally {
      setAdding(false);
    }
  };

  const openChannel = async (sub: ChannelSubscription) => {
    setSelectedChannel(sub);
    setLoadingChannel(true);
    try {
      const res = await extractorService.fetchChannelVideos(sub.url || sub.channelId, 15, false, settings);
      setChannelVideos(res.videos);
    } catch (err) {
      notify(formatExtractorError(err).message, 'error');
      setChannelVideos([]);
    } finally {
      setLoadingChannel(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    await onImport(text, 'merge');
    e.target.value = '';
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Subscriptions</h1>
          <p className="page-subtitle">
            Subscribe by YouTube channel URL, @handle, or UC... channel ID
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={onLoadSamples}>
            Load Sample Channels
          </button>
          <button className="btn btn-sm" onClick={onExport}>
            <Download size={14} /> Export JSON
          </button>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={14} /> Import JSON / OPML
            <input
              type="file"
              accept=".json,.opml,.xml"
              style={{ display: 'none' }}
              onChange={handleFileImport}
            />
          </label>
        </div>
      </div>

      <form className="card-panel" onSubmit={handleAdd} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder="e.g. @openkernellab, UC..., or https://www.youtube.com/@channel"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="btn btn-primary" type="submit" disabled={adding || !input.trim()}>
          <Plus size={15} /> {adding ? 'Resolving...' : 'Subscribe'}
        </button>
      </form>

      {selectedChannel && (
        <div className="card-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <strong>{selectedChannel.name}</strong>
              <span style={{ marginLeft: 8, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {selectedChannel.handle ?? selectedChannel.channelId}
              </span>
            </div>
            <button className="btn btn-sm" onClick={() => setSelectedChannel(null)}>
              Close Channel View
            </button>
          </div>
          {loadingChannel ? (
            <div>Loading channel videos...</div>
          ) : channelVideos.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              No videos returned for this channel.
            </div>
          ) : (
            <div className="video-grid">
              {channelVideos.map((v) => (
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
          )}
        </div>
      )}

      {subscriptions.length === 0 ? (
        <div className="empty-state">
          <h3 style={{ marginTop: 0, color: 'var(--text)' }}>No subscribed channels</h3>
          <p>Paste a YouTube handle, channel ID, or URL above to start building your local feed.</p>
        </div>
      ) : (
        <div className="channel-list">
          {subscriptions.map((sub) => (
            <ChannelCard
              key={sub.channelId}
              channel={sub}
              isSubscribed={true}
              onToggleSubscribe={() => onUnsubscribe(sub.channelId)}
              onSelect={() => openChannel(sub)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
