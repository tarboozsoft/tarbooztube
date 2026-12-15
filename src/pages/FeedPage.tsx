import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import {
  ChannelSubscription,
  ChannelSyncState,
  LocalPlaylist,
  SavedVideo,
  VideoSummary,
} from '../types/models';
import { VideoCard } from '../components/VideoCard';

interface Props {
  subscriptions: ChannelSubscription[];
  feedVideos: VideoSummary[];
  channelStates: Record<string, ChannelSyncState>;
  syncing: boolean;
  savedIds: Set<string>;
  watchLaterIds: Set<string>;
  playlists: LocalPlaylist[];
  onRefresh: (force: boolean) => void;
  onPlayVideo: (video: VideoSummary) => void;
  onToggleSave: (video: SavedVideo) => void;
  onToggleWatchLater: (video: SavedVideo) => void;
  onGoToSubscriptions: () => void;
  onLoadSamples: () => void;
}

export function FeedPage({
  subscriptions,
  feedVideos,
  channelStates,
  syncing,
  savedIds,
  watchLaterIds,
  onRefresh,
  onPlayVideo,
  onToggleSave,
  onToggleWatchLater,
  onGoToSubscriptions,
  onLoadSamples,
}: Props) {
  const statesList = Object.values(channelStates);
  const errorStates = statesList.filter((s) => s.status === 'error');

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Subscriptions Feed</h1>
          <p className="page-subtitle">
            Chronological uploads across {subscriptions.length} local subscription
            {subscriptions.length === 1 ? '' : 's'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn btn-primary"
            onClick={() => onRefresh(true)}
            disabled={syncing || subscriptions.length === 0}
          >
            <RefreshCw size={15} className={syncing ? 'spin' : ''} />
            {syncing ? 'Syncing...' : 'Sync Feed'}
          </button>
        </div>
      </div>

      {statesList.length > 0 && (
        <div className="card-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
            <strong>Channel Sync Status</strong>
            <span style={{ color: 'var(--text-muted)' }}>
              {statesList.filter((s) => s.status === 'success').length}/{statesList.length} synced
              {errorStates.length > 0 ? ` • ${errorStates.length} failed (feed unaffected)` : ''}
            </span>
          </div>
          <div className="status-pills">
            {statesList.map((st) => (
              <span
                key={st.channelId}
                className={`status-pill ${st.status}`}
                title={st.error ? `${st.error}${st.hint ? ` — ${st.hint}` : ''}` : undefined}
              >
                {st.status === 'loading' && <Loader2 size={12} />}
                {st.status === 'success' && <CheckCircle2 size={12} />}
                {st.status === 'error' && <AlertTriangle size={12} />}
                <span>{st.channelName}</span>
                {st.status === 'success' && (
                  <span style={{ opacity: 0.75 }}>
                    ({st.videoCount ?? 0}
                    {st.fromCache ? ', cached' : ''})
                  </span>
                )}
                {st.status === 'error' && <span style={{ opacity: 0.85 }}>• failed</span>}
              </span>
            ))}
          </div>

          {errorStates.length > 0 && (
            <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--danger)' }}>
              {errorStates.map((e) => (
                <div key={e.channelId}>
                  <strong>{e.channelName}:</strong> {e.error}
                  {e.hint ? ` (${e.hint})` : ''}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subscriptions.length === 0 ? (
        <div className="empty-state">
          <h3 style={{ marginTop: 0, color: 'var(--text)' }}>No subscriptions yet</h3>
          <p>Subscribe to YouTube channels by URL, @handle, or channel ID — stored locally on your device.</p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={onGoToSubscriptions}>
              Add Channels
            </button>
            <button className="btn" onClick={onLoadSamples}>
              Load Sample Channels
            </button>
          </div>
        </div>
      ) : feedVideos.length === 0 && !syncing ? (
        <div className="empty-state">
          <h3 style={{ marginTop: 0, color: 'var(--text)' }}>Feed has no videos yet</h3>
          <p>Click Sync Feed above to fetch recent uploads from your subscribed channels.</p>
          <button className="btn btn-primary" onClick={() => onRefresh(true)}>
            <RefreshCw size={15} /> Sync Now
          </button>
        </div>
      ) : (
        <div className="video-grid">
          {feedVideos.map((video) => (
            <VideoCard
              key={video.videoId}
              video={video}
              isSaved={savedIds.has(video.videoId)}
              inWatchLater={watchLaterIds.has(video.videoId)}
              onPlay={onPlayVideo}
              onToggleSave={onToggleSave}
              onToggleWatchLater={onToggleWatchLater}
            />
          ))}
        </div>
      )}
    </div>
  );
}
