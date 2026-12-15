import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Clock,
  FolderPlus,
  HelpCircle,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  UserMinus,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AppSettings,
  ChannelSubscription,
  LocalPlaylist,
  SavedVideo,
  StreamFormat,
  VideoDetail,
} from '../types/models';
import { formatDuration, formatPublishedDate, formatViewCount } from '../utils/format';
import { ShortcutsModal } from './ShortcutsModal';

interface Props {
  detail: VideoDetail | null;
  loading: boolean;
  error: string | null;
  settings: AppSettings;
  isSubscribed: boolean;
  isSaved: boolean;
  playlists: LocalPlaylist[];
  onBack: () => void;
  onRefresh: () => void;
  onToggleSubscribe: (sub: ChannelSubscription) => void;
  onToggleSave: (video: SavedVideo) => void;
  onAddToPlaylist: (playlistId: string, video: SavedVideo) => void;
  onRemoveFromPlaylist: (playlistId: string, videoId: string) => void;
  onRecordHistory: (detail: VideoDetail, progressSeconds: number) => void;
}

const SPEEDS = ['0.5', '0.75', '1', '1.25', '1.5', '1.75', '2'];

export function PlayerView({
  detail,
  loading,
  error,
  settings,
  isSubscribed,
  isSaved,
  playlists,
  onBack,
  onRefresh,
  onToggleSubscribe,
  onToggleSave,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onRecordHistory,
}: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [selectedFormatId, setSelectedFormatId] = useState<string>('');
  const [speed, setSpeed] = useState<string>(settings.defaultPlaybackSpeed || '1');
  const [theater, setTheater] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);

  // Pick best format matching user's defaultQuality
  const activeFormat: StreamFormat | undefined = useMemo(() => {
    if (!detail || detail.formats.length === 0) return undefined;
    const explicit = detail.formats.find((f) => f.formatId === selectedFormatId);
    if (explicit) return explicit;
    const pref = detail.formats.find((f) => f.qualityLabel === settings.defaultQuality);
    return pref ?? detail.formats[0];
  }, [detail, selectedFormatId, settings.defaultQuality]);

  const isSampleStream = !activeFormat || activeFormat.url.startsWith('sample://');

  useEffect(() => {
    setSelectedFormatId('');
    setCurrentTime(0);
    setPlaying(true);
    setDuration(detail?.durationSeconds ?? 180);
  }, [detail?.videoId, detail?.durationSeconds]);

  useEffect(() => {
    if (detail) {
      onRecordHistory(detail, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.videoId]);

  // Apply playbackRate & volume to HTML5 <video>
  useEffect(() => {
    const el = videoRef.current;
    if (!el || isSampleStream) return;
    el.playbackRate = Number(speed) || 1;
    el.volume = volume;
    el.muted = muted;
  }, [speed, volume, muted, isSampleStream]);

  // Procedural canvas renderer for offline/sample playback mode
  useEffect(() => {
    if (!isSampleStream || !detail) return;
    let rafId = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;

      if (playing) {
        setCurrentTime((prev) => {
          const next = prev + dt * (Number(speed) || 1);
          const cap = detail.durationSeconds || 180;
          return next >= cap ? 0 : next;
        });
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const t = now / 1000;
          const grad = ctx.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, '#10181b');
          grad.addColorStop(1, '#1d1118');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          // Animated waveform / watermelon accent arcs
          ctx.strokeStyle = playing ? '#ef476f' : '#64748b';
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let x = 0; x <= w; x += 12) {
            const amp = playing ? 26 : 4;
            const y = h * 0.56 + Math.sin(x * 0.015 + t * 2.4 * (Number(speed) || 1)) * amp;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();

          ctx.fillStyle = '#2e9e5b';
          ctx.font = '600 16px system-ui, sans-serif';
          ctx.fillText(`SAMPLE STREAM • ${activeFormat?.qualityLabel ?? '720p'} • ${speed}x`, 32, 46);

          ctx.fillStyle = '#eef3f1';
          ctx.font = '700 26px system-ui, sans-serif';
          ctx.fillText(detail.title.slice(0, 56), 32, 88);

          ctx.fillStyle = '#98a8ad';
          ctx.font = '500 16px system-ui, sans-serif';
          ctx.fillText(
            `${detail.channelName}  •  ${playing ? 'Playing' : 'Paused'}  •  Press ? for shortcuts`,
            32,
            h - 32
          );
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isSampleStream, detail, playing, speed, activeFormat?.qualityLabel]);

  const togglePlay = useCallback(() => {
    if (isSampleStream) {
      setPlaying((p) => !p);
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  }, [isSampleStream]);

  const seekBy = useCallback(
    (delta: number) => {
      if (isSampleStream) {
        setCurrentTime((t) => Math.max(0, Math.min(duration || 180, t + delta)));
        return;
      }
      const el = videoRef.current;
      if (el) {
        el.currentTime = Math.max(0, Math.min(el.duration || 0, el.currentTime + delta));
      }
    },
    [isSampleStream, duration]
  );

  const toggleFullscreen = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void stage.requestFullscreen?.();
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        return;
      }
      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault();
          togglePlay();
          break;
        case 'j':
        case 'J':
          e.preventDefault();
          seekBy(-10);
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          seekBy(10);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekBy(-5);
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekBy(5);
          break;
        case 'ArrowUp':
          e.preventDefault();
          setVolume((v) => Math.min(1, Number((v + 0.1).toFixed(2))));
          break;
        case 'ArrowDown':
          e.preventDefault();
          setVolume((v) => Math.max(0, Number((v - 0.1).toFixed(2))));
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          setMuted((m) => !m);
          break;
        case 't':
        case 'T':
          e.preventDefault();
          setTheater((t) => !t);
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          toggleFullscreen();
          break;
        case '?':
          e.preventDefault();
          setShortcutsOpen((o) => !o);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, seekBy, toggleFullscreen]);

  if (loading) {
    return (
      <div>
        <button className="btn" onClick={onBack} style={{ marginBottom: 16 }}>
          <ArrowLeft size={16} /> Back
        </button>
        <div className="card-panel">Loading video metadata & stream formats...</div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div>
        <button className="btn" onClick={onBack} style={{ marginBottom: 16 }}>
          <ArrowLeft size={16} /> Back
        </button>
        <div className="card-panel" style={{ borderColor: 'var(--danger)' }}>
          <h3 style={{ marginTop: 0 }}>Could not load video</h3>
          <p style={{ color: 'var(--text-muted)' }}>{error ?? 'Unknown error'}</p>
          <button className="btn btn-primary" onClick={onRefresh}>
            <RefreshCw size={15} /> Retry
          </button>
        </div>
      </div>
    );
  }

  const savedVideo: SavedVideo = {
    videoId: detail.videoId,
    title: detail.title,
    channelId: detail.channelId,
    channelName: detail.channelName,
    thumbnailUrl: detail.thumbnailUrl,
    durationSeconds: detail.durationSeconds ?? null,
    publishedAt: detail.publishedAt ?? null,
    savedAt: Date.now(),
  };

  const watchLaterPl = playlists.find((p) => p.id === 'watch-later');
  const inWatchLater = watchLaterPl?.videoIds.includes(detail.videoId) ?? false;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <button className="btn" onClick={onBack}>
          <ArrowLeft size={16} /> Back
        </button>
        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Source: <strong>{detail.extractorSource}</strong>
        </span>
      </div>

      <div className={`player-layout ${theater ? 'theater' : ''}`}>
        <div>
          <div className="video-stage" ref={stageRef}>
            {isSampleStream ? (
              <canvas
                ref={canvasRef}
                width={960}
                height={540}
                className="video-element"
                onClick={togglePlay}
                style={{ cursor: 'pointer' }}
              />
            ) : (
              <video
                ref={videoRef}
                key={activeFormat.url}
                src={activeFormat.url}
                poster={detail.thumbnailUrl}
                className="video-element"
                controls
                autoPlay
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || detail.durationSeconds || 0)}
              />
            )}
          </div>

          <div className="player-controls-bar">
            {isSampleStream && (
              <div className="seek-row">
                <span>{formatDuration(currentTime)}</span>
                <input
                  className="seek-slider"
                  type="range"
                  min={0}
                  max={duration || 180}
                  value={currentTime}
                  onChange={(e) => setCurrentTime(Number(e.target.value))}
                />
                <span>{formatDuration(duration)}</span>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-sm btn-primary" onClick={togglePlay}>
                {playing ? <Pause size={14} /> : <Play size={14} />}
                {playing ? 'Pause' : 'Play'}
              </button>

              <button className="btn btn-sm" onClick={() => setMuted((m) => !m)} aria-label="Toggle mute">
                {muted || volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}>
                Quality
                <select
                  className="select"
                  style={{ padding: '4px 8px' }}
                  value={activeFormat?.formatId ?? ''}
                  onChange={(e) => setSelectedFormatId(e.target.value)}
                >
                  {detail.formats.map((f) => (
                    <option key={f.formatId || f.url} value={f.formatId}>
                      {f.qualityLabel} ({f.ext}
                      {!f.hasAudio ? ', video-only' : !f.hasVideo ? ', audio' : ''})
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}>
                Speed
                <select
                  className="select"
                  style={{ padding: '4px 8px' }}
                  value={speed}
                  onChange={(e) => setSpeed(e.target.value)}
                >
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}x
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button className="btn btn-sm" onClick={onRefresh} title="Refresh stream URLs">
                <RefreshCw size={14} />
              </button>
              <button className="btn btn-sm" onClick={() => setTheater((t) => !t)}>
                {theater ? <Minimize size={14} /> : <Maximize size={14} />}
                {theater ? 'Default' : 'Theater'}
              </button>
              <button className="btn btn-sm" onClick={toggleFullscreen}>
                Fullscreen
              </button>
              <button className="btn btn-sm" onClick={() => setShortcutsOpen(true)} title="Keyboard shortcuts">
                <HelpCircle size={14} />
              </button>
            </div>
          </div>

          <div className="card-panel" style={{ marginTop: 14 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '1.2rem' }}>{detail.title}</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{detail.channelName}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {[
                    formatViewCount(detail.viewCount),
                    formatPublishedDate(detail.publishedAt),
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              </div>

              {/* Explicitly NO Like button — local bookmarking, Watch Later & playlists only */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, position: 'relative' }}>
                <button
                  className={`btn btn-sm ${isSubscribed ? 'btn-danger' : 'btn-primary'}`}
                  onClick={() =>
                    onToggleSubscribe({
                      channelId: detail.channelId,
                      name: detail.channelName,
                      url: detail.channelUrl || `https://www.youtube.com/channel/${detail.channelId}`,
                      subscribedAt: Date.now(),
                    })
                  }
                >
                  {isSubscribed ? <UserMinus size={14} /> : <UserPlus size={14} />}
                  {isSubscribed ? 'Unsubscribe' : 'Subscribe'}
                </button>

                <button
                  className={`btn btn-sm ${isSaved ? 'btn-green' : ''}`}
                  onClick={() => onToggleSave(savedVideo)}
                >
                  {isSaved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                  {isSaved ? 'Saved' : 'Save'}
                </button>

                <button
                  className={`btn btn-sm ${inWatchLater ? 'btn-green' : ''}`}
                  onClick={() =>
                    inWatchLater
                      ? onRemoveFromPlaylist('watch-later', detail.videoId)
                      : onAddToPlaylist('watch-later', savedVideo)
                  }
                >
                  <Clock size={14} />
                  {inWatchLater ? 'In Watch Later' : 'Watch Later'}
                </button>

                <button className="btn btn-sm" onClick={() => setPlaylistMenuOpen((o) => !o)}>
                  <FolderPlus size={14} /> Playlists
                </button>

                {playlistMenuOpen && (
                  <div
                    className="card-panel"
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: '110%',
                      width: 220,
                      zIndex: 20,
                      marginBottom: 0,
                      boxShadow: 'var(--shadow)',
                    }}
                  >
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 8 }}>
                      Local Playlists
                    </div>
                    {playlists.map((pl) => {
                      const checked = pl.videoIds.includes(detail.videoId);
                      return (
                        <label
                          key={pl.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '4px 0',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              checked
                                ? onRemoveFromPlaylist(pl.id, detail.videoId)
                                : onAddToPlaylist(pl.id, savedVideo)
                            }
                          />
                          <span>{pl.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {detail.description && (
              <pre
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: '1px solid var(--border)',
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'inherit',
                  fontSize: '0.86rem',
                  color: 'var(--text-muted)',
                  lineHeight: 1.5,
                }}
              >
                {detail.description}
              </pre>
            )}
          </div>
        </div>

        {!theater && (
          <aside className="card-panel" style={{ height: 'fit-content' }}>
            <h3 style={{ marginTop: 0, fontSize: '0.96rem' }}>Stream Info</h3>
            <div style={{ fontSize: '0.83rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div>Video ID: <code>{detail.videoId}</code></div>
              <div>Active Quality: <strong>{activeFormat?.qualityLabel ?? 'N/A'}</strong></div>
              <div>Formats Found: <strong>{detail.formats.length}</strong></div>
              <div>Playback Speed: <strong>{speed}x</strong></div>
              <div>Privacy: <strong>Account-free local playback</strong></div>
            </div>
          </aside>
        )}
      </div>

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
