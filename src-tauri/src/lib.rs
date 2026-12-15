pub mod cache;
pub mod commands;
pub mod extractor;
pub mod storage;

use cache::CacheStore;
use commands::AppState;
use extractor::ExtractorRouter;
use std::sync::Arc;
use storage::LocalStore;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to resolve app data directory");

            let store = Arc::new(
                LocalStore::open(&data_dir).expect("Failed to initialize TarboozTube local store"),
            );
            let cache = Arc::new(CacheStore::open(&data_dir));
            let extractor = Arc::new(ExtractorRouter::new(Arc::clone(&cache)));

            app.manage(AppState {
                store,
                cache,
                extractor,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_store_data,
            commands::get_settings,
            commands::update_settings,
            commands::subscribe_channel,
            commands::unsubscribe_channel,
            commands::save_video,
            commands::unsave_video,
            commands::create_playlist,
            commands::delete_playlist,
            commands::add_to_playlist,
            commands::remove_from_playlist,
            commands::record_history,
            commands::clear_history,
            commands::export_data,
            commands::import_data,
            commands::resolve_channel,
            commands::fetch_channel_videos,
            commands::search_youtube,
            commands::fetch_video,
            commands::check_extractor_health,
            commands::update_yt_dlp,
            commands::clear_cache,
            commands::get_cache_stats,
        ])
        .run(tauri::generate_context!())
        .expect("error while running TarboozTube");
}
