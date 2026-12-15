use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;
use tokio::sync::RwLock;

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Serialization error: {0}")]
    Serde(#[from] serde_json::Error),
    #[error("Item not found: {0}")]
    NotFound(String),
    #[error("Invalid input: {0}")]
    InvalidInput(String),
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChannelSubscription {
    pub channel_id: String,
    pub name: String,
    pub handle: Option<String>,
    pub url: String,
    pub avatar_url: Option<String>,
    pub subscriber_text: Option<String>,
    pub subscribed_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SavedVideo {
    pub video_id: String,
    pub title: String,
    pub channel_id: String,
    pub channel_name: String,
    pub thumbnail_url: String,
    pub duration_seconds: Option<u64>,
    pub published_at: Option<String>,
    pub saved_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalPlaylist {
    pub id: String,
    pub name: String,
    pub is_system: bool,
    pub video_ids: Vec<String>,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub video_id: String,
    pub title: String,
    pub channel_id: String,
    pub channel_name: String,
    pub thumbnail_url: String,
    pub duration_seconds: Option<u64>,
    pub watched_at: u64,
    pub progress_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ExtractorMode {
    Auto,
    YtDlp,
    Companion,
    Sample,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ThemeMode {
    Dark,
    Light,
    Amoled,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub extractor_mode: ExtractorMode,
    pub yt_dlp_path: String,
    pub js_runtime: String,
    pub companion_url: String,
    pub companion_token: String,
    pub history_enabled: bool,
    pub cache_ttl_minutes: u64,
    pub default_quality: String,
    pub default_playback_speed: String,
    pub theme: ThemeMode,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            extractor_mode: ExtractorMode::Auto,
            yt_dlp_path: "yt-dlp".to_string(),
            js_runtime: String::new(),
            companion_url: String::new(),
            companion_token: String::new(),
            history_enabled: false,
            cache_ttl_minutes: 15,
            default_quality: "720p".to_string(),
            default_playback_speed: "1".to_string(),
            theme: ThemeMode::Dark,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalStoreData {
    pub version: u32,
    pub subscriptions: Vec<ChannelSubscription>,
    pub saved_videos: Vec<SavedVideo>,
    pub playlists: Vec<LocalPlaylist>,
    pub history: Vec<HistoryEntry>,
    pub settings: AppSettings,
}

impl Default for LocalStoreData {
    fn default() -> Self {
        let now = now_millis();
        Self {
            version: 1,
            subscriptions: Vec::new(),
            saved_videos: Vec::new(),
            playlists: vec![LocalPlaylist {
                id: "watch-later".to_string(),
                name: "Watch Later".to_string(),
                is_system: true,
                video_ids: Vec::new(),
                created_at: now,
                updated_at: now,
            }],
            history: Vec::new(),
            settings: AppSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ImportMode {
    Merge,
    Replace,
}

pub struct LocalStore {
    data_path: PathBuf,
    data: RwLock<LocalStoreData>,
}

impl LocalStore {
    pub fn open(app_data_dir: &Path) -> Result<Self, StorageError> {
        fs::create_dir_all(app_data_dir)?;
        let data_path = app_data_dir.join("tarbooztube_store.json");
        let mut loaded = if data_path.exists() {
            let raw = fs::read_to_string(&data_path)?;
            serde_json::from_str::<LocalStoreData>(&raw).unwrap_or_default()
        } else {
            LocalStoreData::default()
        };

        ensure_watch_later(&mut loaded);

        let store = Self {
            data_path,
            data: RwLock::new(loaded),
        };
        if !store.data_path.exists() {
            let guard = store
                .data
                .try_read()
                .map_err(|_| StorageError::InvalidInput("Lock busy".into()))?;
            write_json_atomic(&store.data_path, &*guard)?;
        }
        Ok(store)
    }

    async fn persist(&self, snapshot: &LocalStoreData) -> Result<(), StorageError> {
        write_json_atomic(&self.data_path, snapshot)
    }

    pub async fn get_all(&self) -> LocalStoreData {
        self.data.read().await.clone()
    }

    pub async fn get_settings(&self) -> AppSettings {
        self.data.read().await.settings.clone()
    }

    pub async fn update_settings(
        &self,
        settings: AppSettings,
    ) -> Result<AppSettings, StorageError> {
        let mut guard = self.data.write().await;
        guard.settings = settings.clone();
        self.persist(&guard).await?;
        Ok(settings)
    }

    pub async fn subscribe(
        &self,
        sub: ChannelSubscription,
    ) -> Result<Vec<ChannelSubscription>, StorageError> {
        if sub.channel_id.trim().is_empty() {
            return Err(StorageError::InvalidInput("channelId is required".into()));
        }
        let mut guard = self.data.write().await;
        if let Some(existing) = guard
            .subscriptions
            .iter_mut()
            .find(|s| s.channel_id == sub.channel_id)
        {
            *existing = sub;
        } else {
            guard.subscriptions.push(sub);
        }
        let out = guard.subscriptions.clone();
        self.persist(&guard).await?;
        Ok(out)
    }

    pub async fn unsubscribe(
        &self,
        channel_id: &str,
    ) -> Result<Vec<ChannelSubscription>, StorageError> {
        let mut guard = self.data.write().await;
        guard.subscriptions.retain(|s| s.channel_id != channel_id);
        let out = guard.subscriptions.clone();
        self.persist(&guard).await?;
        Ok(out)
    }

    pub async fn save_video(&self, video: SavedVideo) -> Result<Vec<SavedVideo>, StorageError> {
        if video.video_id.trim().is_empty() {
            return Err(StorageError::InvalidInput("videoId is required".into()));
        }
        let mut guard = self.data.write().await;
        if !guard
            .saved_videos
            .iter()
            .any(|v| v.video_id == video.video_id)
        {
            guard.saved_videos.insert(0, video);
        }
        let out = guard.saved_videos.clone();
        self.persist(&guard).await?;
        Ok(out)
    }

    pub async fn unsave_video(&self, video_id: &str) -> Result<Vec<SavedVideo>, StorageError> {
        let mut guard = self.data.write().await;
        guard.saved_videos.retain(|v| v.video_id != video_id);
        for pl in &mut guard.playlists {
            pl.video_ids.retain(|id| id != video_id);
        }
        let out = guard.saved_videos.clone();
        self.persist(&guard).await?;
        Ok(out)
    }

    pub async fn create_playlist(&self, name: String) -> Result<LocalPlaylist, StorageError> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(StorageError::InvalidInput(
                "Playlist name cannot be empty".into(),
            ));
        }
        let now = now_millis();
        let playlist = LocalPlaylist {
            id: format!("pl-{}", now),
            name: trimmed.to_string(),
            is_system: false,
            video_ids: Vec::new(),
            created_at: now,
            updated_at: now,
        };
        let mut guard = self.data.write().await;
        guard.playlists.push(playlist.clone());
        self.persist(&guard).await?;
        Ok(playlist)
    }

    pub async fn delete_playlist(
        &self,
        playlist_id: &str,
    ) -> Result<Vec<LocalPlaylist>, StorageError> {
        let mut guard = self.data.write().await;
        let is_system = guard
            .playlists
            .iter()
            .find(|p| p.id == playlist_id)
            .map(|p| p.is_system)
            .unwrap_or(false);
        if is_system {
            return Err(StorageError::InvalidInput(
                "Cannot delete system playlist".into(),
            ));
        }
        guard.playlists.retain(|p| p.id != playlist_id);
        let out = guard.playlists.clone();
        self.persist(&guard).await?;
        Ok(out)
    }

    pub async fn add_to_playlist(
        &self,
        playlist_id: &str,
        video: SavedVideo,
    ) -> Result<LocalStoreData, StorageError> {
        let mut guard = self.data.write().await;
        if !guard
            .saved_videos
            .iter()
            .any(|v| v.video_id == video.video_id)
        {
            guard.saved_videos.insert(0, video.clone());
        }
        let pl = guard
            .playlists
            .iter_mut()
            .find(|p| p.id == playlist_id)
            .ok_or_else(|| StorageError::NotFound(playlist_id.to_string()))?;
        if !pl.video_ids.iter().any(|id| id == &video.video_id) {
            pl.video_ids.insert(0, video.video_id);
            pl.updated_at = now_millis();
        }
        let snapshot = guard.clone();
        self.persist(&snapshot).await?;
        Ok(snapshot)
    }

    pub async fn remove_from_playlist(
        &self,
        playlist_id: &str,
        video_id: &str,
    ) -> Result<Vec<LocalPlaylist>, StorageError> {
        let mut guard = self.data.write().await;
        let pl = guard
            .playlists
            .iter_mut()
            .find(|p| p.id == playlist_id)
            .ok_or_else(|| StorageError::NotFound(playlist_id.to_string()))?;
        pl.video_ids.retain(|id| id != video_id);
        pl.updated_at = now_millis();
        let out = guard.playlists.clone();
        self.persist(&guard).await?;
        Ok(out)
    }

    pub async fn record_history(
        &self,
        entry: HistoryEntry,
    ) -> Result<Vec<HistoryEntry>, StorageError> {
        let mut guard = self.data.write().await;
        if !guard.settings.history_enabled {
            return Ok(guard.history.clone());
        }
        guard.history.retain(|h| h.video_id != entry.video_id);
        guard.history.insert(0, entry);
        if guard.history.len() > 250 {
            guard.history.truncate(250);
        }
        let out = guard.history.clone();
        self.persist(&guard).await?;
        Ok(out)
    }

    pub async fn clear_history(&self) -> Result<(), StorageError> {
        let mut guard = self.data.write().await;
        guard.history.clear();
        self.persist(&guard).await
    }

    pub async fn export_json(&self) -> Result<String, StorageError> {
        let guard = self.data.read().await;
        Ok(serde_json::to_string_pretty(&*guard)?)
    }

    pub async fn import_json(
        &self,
        raw_json: &str,
        mode: ImportMode,
    ) -> Result<LocalStoreData, StorageError> {
        let mut incoming: LocalStoreData = serde_json::from_str(raw_json)?;
        ensure_watch_later(&mut incoming);

        let mut guard = self.data.write().await;
        match mode {
            ImportMode::Replace => {
                *guard = incoming;
            }
            ImportMode::Merge => {
                let mut seen_channels: HashSet<String> = guard
                    .subscriptions
                    .iter()
                    .map(|s| s.channel_id.clone())
                    .collect();
                for sub in incoming.subscriptions {
                    if seen_channels.insert(sub.channel_id.clone()) {
                        guard.subscriptions.push(sub);
                    }
                }

                let mut seen_saved: HashSet<String> = guard
                    .saved_videos
                    .iter()
                    .map(|v| v.video_id.clone())
                    .collect();
                for vid in incoming.saved_videos {
                    if seen_saved.insert(vid.video_id.clone()) {
                        guard.saved_videos.push(vid);
                    }
                }

                for inc_pl in incoming.playlists {
                    if let Some(existing) = guard.playlists.iter_mut().find(|p| p.id == inc_pl.id) {
                        for vid_id in inc_pl.video_ids {
                            if !existing.video_ids.contains(&vid_id) {
                                existing.video_ids.push(vid_id);
                            }
                        }
                    } else {
                        guard.playlists.push(inc_pl);
                    }
                }
            }
        }
        ensure_watch_later(&mut guard);
        let snapshot = guard.clone();
        self.persist(&snapshot).await?;
        Ok(snapshot)
    }
}

fn ensure_watch_later(data: &mut LocalStoreData) {
    if !data.playlists.iter().any(|p| p.id == "watch-later") {
        let now = now_millis();
        data.playlists.insert(
            0,
            LocalPlaylist {
                id: "watch-later".to_string(),
                name: "Watch Later".to_string(),
                is_system: true,
                video_ids: Vec::new(),
                created_at: now,
                updated_at: now,
            },
        );
    }
}

fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), StorageError> {
    let tmp_path = path.with_extension("json.tmp");
    let serialized = serde_json::to_string_pretty(value)?;
    fs::write(&tmp_path, serialized)?;
    fs::rename(&tmp_path, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tarbooztube_test_{}_{}", name, now_millis()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn test_subscriptions_saved_and_history_toggle() {
        let dir = temp_dir("store");
        let store = LocalStore::open(&dir).unwrap();

        store
            .subscribe(ChannelSubscription {
                channel_id: "UC123".into(),
                name: "Test Channel".into(),
                handle: Some("@test".into()),
                url: "https://www.youtube.com/@test".into(),
                avatar_url: None,
                subscriber_text: None,
                subscribed_at: 1000,
            })
            .await
            .unwrap();

        let all = store.get_all().await;
        assert_eq!(all.subscriptions.len(), 1);
        assert_eq!(all.playlists[0].id, "watch-later");

        // History disabled by default
        let h = store
            .record_history(HistoryEntry {
                video_id: "vid1".into(),
                title: "Video 1".into(),
                channel_id: "UC123".into(),
                channel_name: "Test Channel".into(),
                thumbnail_url: "".into(),
                duration_seconds: Some(120),
                watched_at: 2000,
                progress_seconds: 10,
            })
            .await
            .unwrap();
        assert!(h.is_empty());

        let mut settings = store.get_settings().await;
        settings.history_enabled = true;
        store.update_settings(settings).await.unwrap();

        let h2 = store
            .record_history(HistoryEntry {
                video_id: "vid1".into(),
                title: "Video 1".into(),
                channel_id: "UC123".into(),
                channel_name: "Test Channel".into(),
                thumbnail_url: "".into(),
                duration_seconds: Some(120),
                watched_at: 2000,
                progress_seconds: 10,
            })
            .await
            .unwrap();
        assert_eq!(h2.len(), 1);

        let _ = fs::remove_dir_all(&dir);
    }
}
