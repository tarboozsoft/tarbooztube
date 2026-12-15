import { Bookmark, BookmarkCheck, Clock, Play, Trash2 } from 'lucide-react';
import { SavedVideo, VideoSummary } from '../types/models';
import { formatDuration, formatPublishedDate, formatViewCount } from '../utils/format';

interface Props {
  video: VideoSummary;
  isSaved: boolean;
  inWatchLater: boolean;
  onPlay: (video: VideoSummary) => void;
  onToggleSave: (video: SavedVideo) => void;
  onToggleWatchLater: (video: SavedVideo) => void;
  onChannelClick?: (channelId: string) => void;
  removeLabel?: string;
  onRemoveFromView?: () => void;
}

export function toSavedVideo(v: VideoSummary): SavedVideo {
  return {
    videoId: v.videoId,
    title: v.title,
    channelId: v.channelId,
    channelName: v.channelName,
    thumbnailUrl: v.thumbnailUrl,
    durationSeconds: v.durationSeconds ?? null,
    publishedAt: v.publishedAt ?? null,
    savedAt: Date.now(),
  };
}

export function VideoCard({
  video,
  isSaved,
  inWatchLater,
  onPlay,
  onToggleSave,
  onToggleWatchLater,
  onChannelClick,
  removeLabel,
  onRemoveFromView,
}: Props) {
  const views = formatViewCount(video.viewCount);
  const dateLabel = formatPublishedDate(video.publishedAt, video.publishedTimestamp);
  const savedPayload = toSavedVideo(video);

  return (
    <article className="video-card">
      <div className="thumb-wrap" onClick={() => onPlay(video)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onPlay(video)}>
        <img className="thumb-img" src={video.thumbnailUrl} alt={video.title} loading="lazy" />
        <span className="duration-badge">{formatDuration(video.durationSeconds)}</span>
      </div>

      <div className="video-card-body">
        <h3 className="video-title" onClick={() => onPlay(video)} title={video.title}>
          {video.title}
        </h3>

        <div className="video-meta">
          <span
            style={{
              cursor: onChannelClick ? 'pointer' : 'default',
              fontWeight: 500,
              color: 'var(--text)',
            }}
            onClick={() => onChannelClick?.(video.channelId)}
          >
            {video.channelName}
          </span>
          <span>{[views, dateLabel].filter(Boolean).join(' • ')}</span>
        </div>

        <div className="video-actions">
          <button className="btn btn-sm btn-primary" onClick={() => onPlay(video)}>
            <Play size={13} /> Watch
          </button>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className={`btn btn-sm ${inWatchLater ? 'btn-green' : ''}`}
              onClick={() => onToggleWatchLater(savedPayload)}
              title={inWatchLater ? 'Remove from Watch Later' : 'Add to Watch Later'}
              aria-label="Watch Later"
            >
              <Clock size={13} />
            </button>
            <button
              className={`btn btn-sm ${isSaved ? 'btn-green' : ''}`}
              onClick={() => onToggleSave(savedPayload)}
              title={isSaved ? 'Remove bookmark' : 'Save video'}
              aria-label={isSaved ? 'Saved' : 'Save video'}
            >
              {isSaved ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
            </button>
            {onRemoveFromView && (
              <button
                className="btn btn-sm btn-danger"
                onClick={onRemoveFromView}
                title={removeLabel ?? 'Remove'}
                aria-label={removeLabel ?? 'Remove'}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
