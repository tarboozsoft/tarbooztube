import { beforeEach, describe, expect, it } from 'vitest';
import { parseImportedText, StorageService } from '../src/services/storage';

describe('StorageService (local-first, account-free, no likes)', () => {
  let storage: StorageService;

  beforeEach(() => {
    localStorage.clear();
    storage = new StorageService();
  });

  it('initializes with Watch Later playlist and history disabled by default', async () => {
    const data = await storage.getAll();
    expect(data.playlists.some((p) => p.id === 'watch-later' && p.isSystem)).toBe(true);
    expect(data.settings.historyEnabled).toBe(false);
    expect('likes' in data).toBe(false);
    expect('likedVideos' in data).toBe(false);
  });

  it('supports saving, playlists, and removing videos cleanly', async () => {
    const vid = {
      videoId: 'v123',
      title: 'Privacy Video',
      channelId: 'UCabc',
      channelName: 'Privacy Channel',
      thumbnailUrl: 'https://example.com/thumb.jpg',
      savedAt: Date.now(),
    };

    await storage.saveVideo(vid);
    const customPl = await storage.createPlaylist('Weekend Watch');
    await storage.addToPlaylist(customPl.id, vid);

    let data = await storage.getAll();
    expect(data.savedVideos).toHaveLength(1);
    expect(data.playlists.find((p) => p.id === customPl.id)?.videoIds).toEqual(['v123']);

    await storage.unsaveVideo('v123');
    data = await storage.getAll();
    expect(data.savedVideos).toHaveLength(0);
    expect(data.playlists.find((p) => p.id === customPl.id)?.videoIds).toEqual([]);
  });

  it('respects watch history toggle', async () => {
    const entry = {
      videoId: 'v1',
      title: 'Test',
      channelId: 'UC1',
      channelName: 'Ch1',
      thumbnailUrl: '',
      watchedAt: Date.now(),
      progressSeconds: 10,
    };

    let history = await storage.recordHistory(entry);
    expect(history).toHaveLength(0);

    const all = await storage.getAll();
    await storage.updateSettings({ ...all.settings, historyEnabled: true });

    history = await storage.recordHistory(entry);
    expect(history).toHaveLength(1);

    await storage.clearHistory();
    const afterClear = await storage.getAll();
    expect(afterClear.history).toHaveLength(0);
  });

  it('exports and imports TarboozTube JSON and YouTube OPML subscriptions', async () => {
    const opml = `<opml version="1.1"><body><outline text="Open Lab" title="Open Lab" xmlUrl="https://www.youtube.com/feeds/videos.xml?channel_id=UCopml12345678901234" /></body></opml>`;
    const parsedOpml = parseImportedText(opml);
    expect(parsedOpml.kind).toBe('subscriptions');
    expect(parsedOpml.subscriptions?.[0]?.channelId).toBe('UCopml12345678901234');

    await storage.importData(opml, 'merge');
    const json = await storage.exportJson();
    expect(json).toContain('UCopml12345678901234');
  });
});
