import React, { useMemo, useState } from 'react';
import { FolderPlus, Trash2 } from 'lucide-react';
import { VideoCard } from '../components/VideoCard';
import { HistoryEntry, LocalPlaylist, SavedVideo, VideoSummary } from '../types/models';

interface Props {
  savedVideos: SavedVideo[];
  playlists: LocalPlaylist[];
  history: HistoryEntry[];
  historyEnabled: boolean;
  onPlayVideo: (video: VideoSummary) => void;
  onToggleSave: (video: SavedVideo) => void;
  onToggleWatchLater: (video: SavedVideo) => void;
  onCreatePlaylist: (name: string) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
  onRemoveFromPlaylist: (playlistId: string, videoId: string) => Promise<void>;
  onClearHistory: () => Promise<void>;
}

function savedToSummary(v: SavedVideo): VideoSummary {
  return {
    videoId: v.videoId,
    title: v.title,
    channelId: v.channelId,
    channelName: v.channelName,
    thumbnailUrl: v.thumbnailUrl,
    durationSeconds: v.durationSeconds ?? null,
    publishedAt: v.publishedAt ?? null,
  };
}

export function SavedPage({
  savedVideos,
  playlists,
  history,
  historyEnabled,
  onPlayVideo,
  onToggleSave,
  onToggleWatchLater,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemoveFromPlaylist,
  onClearHistory,
}: Props) {
  const [activeSubTab, setActiveSubTab] = useState<string>('saved');
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const savedById = useMemo(() => {
    const map = new Map<string, SavedVideo>();
    for (const v of savedVideos) map.set(v.videoId, v);
    return map;
  }, [savedVideos]);

  const savedIds = useMemo(() => new Set(savedVideos.map((v) => v.videoId)), [savedVideos]);
  const watchLater = playlists.find((p) => p.id === 'watch-later');
  const watchLaterIds = useMemo(() => new Set(watchLater?.videoIds ?? []), [watchLater]);

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    await onCreatePlaylist(newPlaylistName.trim());
    setNewPlaylistName('');
  };

  const activePlaylist = playlists.find((p) => p.id === activeSubTab);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Saved & Local Playlists</h1>
          <p className="page-subtitle">
            Local bookmarks, Watch Later, and custom playlists stored privately on your device
          </p>
        </div>
      </div>

      <div className="tabs">
        <button
          className={`tab-btn ${activeSubTab === 'saved' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('saved')}
        >
          Saved ({savedVideos.length})
        </button>
        {playlists.map((pl) => (
          <button
            key={pl.id}
            className={`tab-btn ${activeSubTab === pl.id ? 'active' : ''}`}
            onClick={() => setActiveSubTab(pl.id)}
          >
            {pl.name} ({pl.videoIds.length})
          </button>
        ))}
        <button
          className={`tab-btn ${activeSubTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('history')}
        >
          History ({history.length})
        </button>
      </div>

      <form
        className="card-panel"
        onSubmit={handleCreatePlaylist}
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
      >
        <input
          className="input"
          style={{ flex: 1, minWidth: 200 }}
          placeholder="New local playlist name..."
          value={newPlaylistName}
          onChange={(e) => setNewPlaylistName(e.target.value)}
        />
        <button className="btn" type="submit" disabled={!newPlaylistName.trim()}>
          <FolderPlus size={15} /> Create Playlist
        </button>
      </form>

      {activeSubTab === 'saved' && (
        savedVideos.length === 0 ? (
          <div className="empty-state">
            <h3 style={{ marginTop: 0, color: 'var(--text)' }}>No saved videos yet</h3>
            <p>Use the bookmark icon on any video card or player view to save it locally.</p>
          </div>
        ) : (
          <div className="video-grid">
            {savedVideos.map((v) => (
              <VideoCard
                key={v.videoId}
                video={savedToSummary(v)}
                isSaved={true}
                inWatchLater={watchLaterIds.has(v.videoId)}
                onPlay={onPlayVideo}
                onToggleSave={onToggleSave}
                onToggleWatchLater={onToggleWatchLater}
              />
            ))}
          </div>
        )
      )}

      {activePlaylist && (
        <div>
          {!activePlaylist.isSystem && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
              <button
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  await onDeletePlaylist(activePlaylist.id);
                  setActiveSubTab('saved');
                }}
              >
                <Trash2 size={14} /> Delete Playlist
              </button>
            </div>
          )}

          {activePlaylist.videoIds.length === 0 ? (
            <div className="empty-state">
              <h3 style={{ marginTop: 0, color: 'var(--text)' }}>{activePlaylist.name} is empty</h3>
              <p>Add videos using the clock icon or the Playlists menu in the video player.</p>
            </div>
          ) : (
            <div className="video-grid">
              {activePlaylist.videoIds
                .map((id) => savedById.get(id))
                .filter((v): v is SavedVideo => Boolean(v))
                .map((v) => (
                  <VideoCard
                    key={v.videoId}
                    video={savedToSummary(v)}
                    isSaved={savedIds.has(v.videoId)}
                    inWatchLater={watchLaterIds.has(v.videoId)}
                    onPlay={onPlayVideo}
                    onToggleSave={onToggleSave}
                    onToggleWatchLater={onToggleWatchLater}
                    removeLabel={`Remove from ${activePlaylist.name}`}
                    onRemoveFromView={() => onRemoveFromPlaylist(activePlaylist.id, v.videoId)}
                  />
                ))}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'history' && (
        <div>
          <div className="card-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Local watch history is currently{' '}
              <strong style={{ color: 'var(--text)' }}>
                {historyEnabled ? 'enabled' : 'disabled (privacy default)'}
              </strong>
              . Toggle this in Settings.
            </span>
            {history.length > 0 && (
              <button className="btn btn-sm btn-danger" onClick={onClearHistory}>
                <Trash2 size={14} /> Clear History
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="empty-state">
              <h3 style={{ marginTop: 0, color: 'var(--text)' }}>No watch history</h3>
              <p>
                {historyEnabled
                  ? 'Videos you open will appear here locally.'
                  : 'Watch history is turned off for maximum privacy.'}
              </p>
            </div>
          ) : (
            <div className="video-grid">
              {history.map((h) => (
                <VideoCard
                  key={h.videoId}
                  video={{
                    videoId: h.videoId,
                    title: h.title,
                    channelId: h.channelId,
                    channelName: h.channelName,
                    thumbnailUrl: h.thumbnailUrl,
                    durationSeconds: h.durationSeconds ?? null,
                  }}
                  isSaved={savedIds.has(h.videoId)}
                  inWatchLater={watchLaterIds.has(h.videoId)}
                  onPlay={onPlayVideo}
                  onToggleSave={onToggleSave}
                  onToggleWatchLater={onToggleWatchLater}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
