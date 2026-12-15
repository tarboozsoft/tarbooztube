use crate::cache::{CacheStats, CacheStore};
use crate::extractor::{
    ChannelFeedResult, ChannelInfo, ExtractorError, ExtractorHealth, ExtractorRouter, SearchResult,
    UpdateResult, VideoDetail,
};
use crate::storage::{
    AppSettings, ChannelSubscription, HistoryEntry, ImportMode, LocalPlaylist, LocalStore,
    LocalStoreData, SavedVideo,
};
use std::sync::Arc;
use tauri::State;

pub struct AppState {
    pub store: Arc<LocalStore>,
    pub cache: Arc<CacheStore>,
    pub extractor: Arc<ExtractorRouter>,
}

#[tauri::command]
pub async fn get_store_data(state: State<'_, AppState>) -> Result<LocalStoreData, String> {
    Ok(state.store.get_all().await)
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    Ok(state.store.get_settings().await)
}

#[tauri::command]
pub async fn update_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    state
        .store
        .update_settings(settings)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn subscribe_channel(
    state: State<'_, AppState>,
    subscription: ChannelSubscription,
) -> Result<Vec<ChannelSubscription>, String> {
    state
        .store
        .subscribe(subscription)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn unsubscribe_channel(
    state: State<'_, AppState>,
    channel_id: String,
) -> Result<Vec<ChannelSubscription>, String> {
    state
        .store
        .unsubscribe(&channel_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn save_video(
    state: State<'_, AppState>,
    video: SavedVideo,
) -> Result<Vec<SavedVideo>, String> {
    state
        .store
        .save_video(video)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn unsave_video(
    state: State<'_, AppState>,
    video_id: String,
) -> Result<Vec<SavedVideo>, String> {
    state
        .store
        .unsave_video(&video_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn create_playlist(
    state: State<'_, AppState>,
    name: String,
) -> Result<LocalPlaylist, String> {
    state
        .store
        .create_playlist(name)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
) -> Result<Vec<LocalPlaylist>, String> {
    state
        .store
        .delete_playlist(&playlist_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn add_to_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
    video: SavedVideo,
) -> Result<LocalStoreData, String> {
    state
        .store
        .add_to_playlist(&playlist_id, video)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn remove_from_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
    video_id: String,
) -> Result<Vec<LocalPlaylist>, String> {
    state
        .store
        .remove_from_playlist(&playlist_id, &video_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn record_history(
    state: State<'_, AppState>,
    entry: HistoryEntry,
) -> Result<Vec<HistoryEntry>, String> {
    state
        .store
        .record_history(entry)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn clear_history(state: State<'_, AppState>) -> Result<(), String> {
    state
        .store
        .clear_history()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn export_data(state: State<'_, AppState>) -> Result<String, String> {
    state.store.export_json().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn import_data(
    state: State<'_, AppState>,
    raw_json: String,
    mode: ImportMode,
) -> Result<LocalStoreData, String> {
    state
        .store
        .import_json(&raw_json, mode)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn resolve_channel(
    state: State<'_, AppState>,
    input: String,
) -> Result<ChannelInfo, ExtractorError> {
    let settings = state.store.get_settings().await;
    state.extractor.resolve_channel(&input, &settings).await
}

#[tauri::command]
pub async fn fetch_channel_videos(
    state: State<'_, AppState>,
    channel_input: String,
    limit: usize,
    force_refresh: bool,
) -> Result<ChannelFeedResult, ExtractorError> {
    let settings = state.store.get_settings().await;
    state
        .extractor
        .fetch_channel_videos(&channel_input, limit, force_refresh, &settings)
        .await
}

#[tauri::command]
pub async fn search_youtube(
    state: State<'_, AppState>,
    query: String,
    filter: String,
    limit: usize,
) -> Result<SearchResult, ExtractorError> {
    let settings = state.store.get_settings().await;
    state
        .extractor
        .search(&query, &filter, limit, &settings)
        .await
}

#[tauri::command]
pub async fn fetch_video(
    state: State<'_, AppState>,
    video_id: String,
    force_refresh: bool,
) -> Result<VideoDetail, ExtractorError> {
    let settings = state.store.get_settings().await;
    state
        .extractor
        .fetch_video(&video_id, force_refresh, &settings)
        .await
}

#[tauri::command]
pub async fn check_extractor_health(
    state: State<'_, AppState>,
) -> Result<ExtractorHealth, ExtractorError> {
    let settings = state.store.get_settings().await;
    state.extractor.check_health(&settings).await
}

#[tauri::command]
pub async fn update_yt_dlp(state: State<'_, AppState>) -> Result<UpdateResult, ExtractorError> {
    let settings = state.store.get_settings().await;
    state.extractor.update_yt_dlp(&settings).await
}

#[tauri::command]
pub async fn clear_cache(state: State<'_, AppState>) -> Result<(), String> {
    state.cache.clear().await;
    Ok(())
}

#[tauri::command]
pub async fn get_cache_stats(state: State<'_, AppState>) -> Result<CacheStats, String> {
    Ok(state.cache.stats().await)
}
