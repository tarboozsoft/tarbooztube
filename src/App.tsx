import { useCallback, useEffect, useMemo, useState } from 'react';
import { Layout } from './components/Layout';
import { PlayerView } from './components/PlayerView';
import { ToastMessage, ToastStack } from './components/Toast';
import { DEFAULT_SAMPLE_SUBSCRIPTIONS } from './data/sampleData';
import { FeedPage } from './pages/FeedPage';
import { SavedPage } from './pages/SavedPage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { extractorService, formatExtractorError } from './services/extractor';
import { createDefaultStoreData, storageService } from './services/storage';
import {
  AppSettings,
  ChannelSubscription,
  ChannelSyncState,
  ImportMode,
  LocalStoreData,
  NavTab,
  SavedVideo,
  VideoDetail,
  VideoSummary,
} from './types/models';

export function App() {
  const [store, setStore] = useState<LocalStoreData>(() => createDefaultStoreData(false));
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('feed');
  const [searchQuery, setSearchQuery] = useState('');

  const [feedVideos, setFeedVideos] = useState<VideoSummary[]>([]);
  const [channelStates, setChannelStates] = useState<Record<string, ChannelSyncState>>({});
  const [syncing, setSyncing] = useState(false);

  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [videoDetail, setVideoDetail] = useState<VideoDetail | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, text, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', store.settings.theme);
  }, [store.settings.theme]);

  const syncFeed = useCallback(
    async (subs: ChannelSubscription[], settings: AppSettings, forceRefresh: boolean) => {
      if (subs.length === 0) {
        setFeedVideos([]);
        setChannelStates({});
        return;
      }
      setSyncing(true);
      try {
        const res = await extractorService.fetchUnifiedFeed(subs, settings, forceRefresh, (states) => {
          setChannelStates(states);
        });
        setFeedVideos(res.videos);
        setChannelStates(res.channelStates);
      } finally {
        setSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const data = await storageService.getAll();
        if (!mounted) return;
        setStore(data);
        setLoaded(true);
        if (data.subscriptions.length > 0) {
          void syncFeed(data.subscriptions, data.settings, false);
        }
      } catch (err) {
        notify(formatExtractorError(err).message, 'error');
        setLoaded(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [notify, syncFeed]);

  const openVideo = useCallback(
    async (videoId: string, forceRefresh = false) => {
      setActiveVideoId(videoId);
      setVideoLoading(true);
      setVideoError(null);
      try {
        const detail = await extractorService.fetchVideo(videoId, forceRefresh, store.settings);
        setVideoDetail(detail);
      } catch (err) {
        const parsed = formatExtractorError(err);
        setVideoError(parsed.hint ? `${parsed.message} — ${parsed.hint}` : parsed.message);
        setVideoDetail(null);
      } finally {
        setVideoLoading(false);
      }
    },
    [store.settings]
  );

  const subscribedIds = useMemo(
    () => new Set(store.subscriptions.map((s) => s.channelId)),
    [store.subscriptions]
  );
  const savedIds = useMemo(
    () => new Set(store.savedVideos.map((v) => v.videoId)),
    [store.savedVideos]
  );
  const watchLaterIds = useMemo(() => {
    const wl = store.playlists.find((p) => p.id === 'watch-later');
    return new Set(wl?.videoIds ?? []);
  }, [store.playlists]);

  const handleSubscribe = async (sub: ChannelSubscription) => {
    const nextSubs = await storageService.subscribe(sub);
    setStore((prev) => ({ ...prev, subscriptions: nextSubs }));
  };

  const handleUnsubscribe = async (channelId: string) => {
    const nextSubs = await storageService.unsubscribe(channelId);
    setStore((prev) => ({ ...prev, subscriptions: nextSubs }));
    notify('Unsubscribed');
  };

  const handleToggleSave = async (video: SavedVideo) => {
    if (savedIds.has(video.videoId)) {
      const savedVideos = await storageService.unsaveVideo(video.videoId);
      const full = await storageService.getAll();
      setStore({ ...full, savedVideos });
      notify('Removed from Saved');
    } else {
      const savedVideos = await storageService.saveVideo(video);
      setStore((prev) => ({ ...prev, savedVideos }));
      notify('Saved locally');
    }
  };

  const handleToggleWatchLater = async (video: SavedVideo) => {
    if (watchLaterIds.has(video.videoId)) {
      const playlists = await storageService.removeFromPlaylist('watch-later', video.videoId);
      setStore((prev) => ({ ...prev, playlists }));
      notify('Removed from Watch Later');
    } else {
      const next = await storageService.addToPlaylist('watch-later', video);
      setStore(next);
      notify('Added to Watch Later');
    }
  };

  const handleAddToPlaylist = async (playlistId: string, video: SavedVideo) => {
    const next = await storageService.addToPlaylist(playlistId, video);
    setStore(next);
    notify('Added to playlist');
  };

  const handleRemoveFromPlaylist = async (playlistId: string, videoId: string) => {
    const playlists = await storageService.removeFromPlaylist(playlistId, videoId);
    setStore((prev) => ({ ...prev, playlists }));
    notify('Removed from playlist');
  };

  const handleCreatePlaylist = async (name: string) => {
    const pl = await storageService.createPlaylist(name);
    setStore((prev) => ({ ...prev, playlists: [...prev.playlists, pl] }));
    notify(`Created playlist "${pl.name}"`);
  };

  const handleDeletePlaylist = async (playlistId: string) => {
    const playlists = await storageService.deletePlaylist(playlistId);
    setStore((prev) => ({ ...prev, playlists }));
    notify('Playlist deleted');
  };

  const handleRecordHistory = async (detail: VideoDetail, progressSeconds: number) => {
    if (!store.settings.historyEnabled) return;
    const history = await storageService.recordHistory({
      videoId: detail.videoId,
      title: detail.title,
      channelId: detail.channelId,
      channelName: detail.channelName,
      thumbnailUrl: detail.thumbnailUrl,
      durationSeconds: detail.durationSeconds ?? null,
      watchedAt: Date.now(),
      progressSeconds,
    });
    setStore((prev) => ({ ...prev, history }));
  };

  const handleClearHistory = async () => {
    await storageService.clearHistory();
    setStore((prev) => ({ ...prev, history: [] }));
    notify('Watch history cleared');
  };

  const handleSaveSettings = async (next: AppSettings) => {
    const updated = await storageService.updateSettings(next);
    setStore((prev) => ({ ...prev, settings: updated }));
  };

  const handleExport = async () => {
    const json = await storageService.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarbooztube-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported local data backup');
  };

  const handleImport = async (raw: string, mode: ImportMode) => {
    try {
      const next = await storageService.importData(raw, mode);
      setStore(next);
      notify('Imported backup data');
      void syncFeed(next.subscriptions, next.settings, false);
    } catch (err) {
      notify(formatExtractorError(err).message, 'error');
    }
  };

  const handleLoadSamples = async () => {
    let latestSubs = store.subscriptions;
    for (const sample of DEFAULT_SAMPLE_SUBSCRIPTIONS) {
      latestSubs = await storageService.subscribe(sample);
    }
    const nextSettings: AppSettings = {
      ...store.settings,
      extractorMode: 'sample',
    };
    await storageService.updateSettings(nextSettings);
    setStore((prev) => ({ ...prev, subscriptions: latestSubs, settings: nextSettings }));
    notify('Loaded sample channels in Demo Mode');
    void syncFeed(latestSubs, nextSettings, true);
  };

  if (!loaded) {
    return (
      <div style={{ padding: 32, color: 'var(--text-muted)' }}>
        Loading TarboozTube local store...
      </div>
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onNavigate={(tab) => {
        setActiveVideoId(null);
        setActiveTab(tab);
      }}
      onQuickSearch={(q) => {
        setActiveVideoId(null);
        setSearchQuery(q);
        setActiveTab('search');
      }}
      subscriptionCount={store.subscriptions.length}
      savedCount={store.savedVideos.length}
      extractorMode={store.settings.extractorMode}
    >
      {activeVideoId ? (
        <PlayerView
          detail={videoDetail}
          loading={videoLoading}
          error={videoError}
          settings={store.settings}
          isSubscribed={videoDetail ? subscribedIds.has(videoDetail.channelId) : false}
          isSaved={videoDetail ? savedIds.has(videoDetail.videoId) : false}
          playlists={store.playlists}
          onBack={() => setActiveVideoId(null)}
          onRefresh={() => void openVideo(activeVideoId, true)}
          onToggleSubscribe={(sub) =>
            void (subscribedIds.has(sub.channelId)
              ? handleUnsubscribe(sub.channelId)
              : handleSubscribe(sub).then(() => notify(`Subscribed to ${sub.name}`)))
          }
          onToggleSave={(v) => void handleToggleSave(v)}
          onAddToPlaylist={(plId, v) => void handleAddToPlaylist(plId, v)}
          onRemoveFromPlaylist={(plId, vid) => void handleRemoveFromPlaylist(plId, vid)}
          onRecordHistory={(d, p) => void handleRecordHistory(d, p)}
        />
      ) : (
        <>
          {activeTab === 'feed' && (
            <FeedPage
              subscriptions={store.subscriptions}
              feedVideos={feedVideos}
              channelStates={channelStates}
              syncing={syncing}
              savedIds={savedIds}
              watchLaterIds={watchLaterIds}
              playlists={store.playlists}
              onRefresh={(force) => void syncFeed(store.subscriptions, store.settings, force)}
              onPlayVideo={(v) => void openVideo(v.videoId)}
              onToggleSave={(v) => void handleToggleSave(v)}
              onToggleWatchLater={(v) => void handleToggleWatchLater(v)}
              onGoToSubscriptions={() => setActiveTab('subscriptions')}
              onLoadSamples={() => void handleLoadSamples()}
            />
          )}

          {activeTab === 'subscriptions' && (
            <SubscriptionsPage
              subscriptions={store.subscriptions}
              settings={store.settings}
              savedIds={savedIds}
              watchLaterIds={watchLaterIds}
              onSubscribe={handleSubscribe}
              onUnsubscribe={handleUnsubscribe}
              onPlayVideo={(v) => void openVideo(v.videoId)}
              onToggleSave={(v) => void handleToggleSave(v)}
              onToggleWatchLater={(v) => void handleToggleWatchLater(v)}
              onExport={handleExport}
              onImport={handleImport}
              onLoadSamples={handleLoadSamples}
              notify={notify}
            />
          )}

          {activeTab === 'saved' && (
            <SavedPage
              savedVideos={store.savedVideos}
              playlists={store.playlists}
              history={store.history}
              historyEnabled={store.settings.historyEnabled}
              onPlayVideo={(v) => void openVideo(v.videoId)}
              onToggleSave={(v) => void handleToggleSave(v)}
              onToggleWatchLater={(v) => void handleToggleWatchLater(v)}
              onCreatePlaylist={handleCreatePlaylist}
              onDeletePlaylist={handleDeletePlaylist}
              onRemoveFromPlaylist={handleRemoveFromPlaylist}
              onClearHistory={handleClearHistory}
            />
          )}

          {activeTab === 'search' && (
            <SearchPage
              initialQuery={searchQuery}
              settings={store.settings}
              subscribedIds={subscribedIds}
              savedIds={savedIds}
              watchLaterIds={watchLaterIds}
              onPlayVideo={(v) => void openVideo(v.videoId)}
              onPlayVideoId={(id) => void openVideo(id)}
              onSubscribe={async (sub) => {
                await handleSubscribe(sub);
                notify(`Subscribed to ${sub.name}`);
              }}
              onUnsubscribe={handleUnsubscribe}
              onToggleSave={(v) => void handleToggleSave(v)}
              onToggleWatchLater={(v) => void handleToggleWatchLater(v)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              settings={store.settings}
              onSaveSettings={handleSaveSettings}
              onClearHistory={handleClearHistory}
              onExport={handleExport}
              onImport={handleImport}
              notify={notify}
            />
          )}
        </>
      )}

      <ToastStack toasts={toasts} />
    </Layout>
  );
}

export default App;
