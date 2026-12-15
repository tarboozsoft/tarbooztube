pub mod companion;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub mod desktop;
#[cfg(any(target_os = "android", target_os = "ios"))]
pub mod mobile;

use crate::cache::CacheStore;
use crate::storage::{AppSettings, ExtractorMode};
use serde::{Deserialize, Serialize};
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use thiserror::Error;

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ExtractorErrorCode {
    YtDlpNotFound,
    JsRuntimeMissing,
    OutdatedExtractor,
    CompanionNotConfigured,
    MobileNativeStub,
    NetworkError,
    Timeout,
    ParseError,
    CommandFailed,
    UnsupportedOnPlatform,
}

#[derive(Debug, Clone, Serialize, Deserialize, Error)]
#[error("{message}")]
#[serde(rename_all = "camelCase")]
pub struct ExtractorError {
    pub code: ExtractorErrorCode,
    pub message: String,
    pub hint: Option<String>,
}

impl ExtractorError {
    pub fn new(code: ExtractorErrorCode, message: impl Into<String>, hint: Option<String>) -> Self {
        Self {
            code,
            message: message.into(),
            hint,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoSummary {
    pub video_id: String,
    pub title: String,
    pub channel_id: String,
    pub channel_name: String,
    pub thumbnail_url: String,
    pub duration_seconds: Option<u64>,
    pub view_count: Option<u64>,
    pub published_at: Option<String>,
    pub published_timestamp: Option<u64>,
    pub description_snippet: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamFormat {
    pub format_id: String,
    pub quality_label: String,
    pub url: String,
    pub ext: String,
    pub mime_type: Option<String>,
    pub height: Option<u32>,
    pub fps: Option<u32>,
    pub has_video: bool,
    pub has_audio: bool,
    pub bitrate_kbps: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoDetail {
    pub video_id: String,
    pub title: String,
    pub channel_id: String,
    pub channel_name: String,
    pub channel_url: String,
    pub channel_avatar_url: Option<String>,
    pub thumbnail_url: String,
    pub description: String,
    pub duration_seconds: Option<u64>,
    pub view_count: Option<u64>,
    pub published_at: Option<String>,
    pub formats: Vec<StreamFormat>,
    pub extractor_source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelInfo {
    pub channel_id: String,
    pub name: String,
    pub handle: Option<String>,
    pub url: String,
    pub avatar_url: Option<String>,
    pub subscriber_text: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelFeedResult {
    pub channel: ChannelInfo,
    pub videos: Vec<VideoSummary>,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub videos: Vec<VideoSummary>,
    pub channels: Vec<ChannelInfo>,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractorHealth {
    pub platform: String,
    pub active_backend: String,
    pub available: bool,
    pub yt_dlp_version: Option<String>,
    pub js_runtime_detected: Option<String>,
    pub companion_reachable: Option<bool>,
    pub message: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateResult {
    pub updated: bool,
    pub output: String,
}

pub trait ExtractorService: Send + Sync {
    fn resolve_channel<'a>(
        &'a self,
        input: &'a str,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ChannelInfo, ExtractorError>>;

    fn fetch_channel_videos<'a>(
        &'a self,
        channel_input: &'a str,
        limit: usize,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ChannelFeedResult, ExtractorError>>;

    fn search<'a>(
        &'a self,
        query: &'a str,
        filter: &'a str,
        limit: usize,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<SearchResult, ExtractorError>>;

    fn fetch_video<'a>(
        &'a self,
        video_id: &'a str,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<VideoDetail, ExtractorError>>;

    fn check_health<'a>(
        &'a self,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ExtractorHealth, ExtractorError>>;
}

pub struct ExtractorRouter {
    cache: Arc<CacheStore>,
    companion: companion::CompanionHttpExtractor,
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    desktop: desktop::YtDlpDesktopExtractor,
    #[cfg(any(target_os = "android", target_os = "ios"))]
    mobile: mobile::MobileExtractor,
}

impl ExtractorRouter {
    pub fn new(cache: Arc<CacheStore>) -> Self {
        Self {
            cache,
            companion: companion::CompanionHttpExtractor::new(),
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            desktop: desktop::YtDlpDesktopExtractor::new(),
            #[cfg(any(target_os = "android", target_os = "ios"))]
            mobile: mobile::MobileExtractor::new(),
        }
    }

    fn backend_for(&self, settings: &AppSettings) -> Result<&dyn ExtractorService, ExtractorError> {
        match settings.extractor_mode {
            ExtractorMode::Companion => Ok(&self.companion),
            ExtractorMode::Sample => Err(ExtractorError::new(
                ExtractorErrorCode::UnsupportedOnPlatform,
                "Sample mode is handled by the frontend demo dataset.",
                None,
            )),
            ExtractorMode::YtDlp => {
                #[cfg(not(any(target_os = "android", target_os = "ios")))]
                {
                    Ok(&self.desktop)
                }
                #[cfg(any(target_os = "android", target_os = "ios"))]
                {
                    Err(ExtractorError::new(
                        ExtractorErrorCode::UnsupportedOnPlatform,
                        "Direct yt-dlp subprocess execution is not supported on iOS/Android sandboxes.",
                        Some("Configure a self-hosted Companion Extractor URL in Settings, or switch to Sample Mode.".into()),
                    ))
                }
            }
            ExtractorMode::Auto => {
                #[cfg(not(any(target_os = "android", target_os = "ios")))]
                {
                    if !settings.companion_url.trim().is_empty() {
                        // Prefer desktop yt-dlp when Auto unless user explicitly picks Companion
                        Ok(&self.desktop)
                    } else {
                        Ok(&self.desktop)
                    }
                }
                #[cfg(any(target_os = "android", target_os = "ios"))]
                {
                    if !settings.companion_url.trim().is_empty() {
                        Ok(&self.companion)
                    } else {
                        Ok(&self.mobile)
                    }
                }
            }
        }
    }

    pub async fn resolve_channel(
        &self,
        input: &str,
        settings: &AppSettings,
    ) -> Result<ChannelInfo, ExtractorError> {
        let key = format!("channel_info:{}", input.trim().to_lowercase());
        if let Some(cached) = self.cache.get::<ChannelInfo>(&key).await {
            return Ok(cached);
        }
        let backend = self.backend_for(settings)?;
        let info = backend.resolve_channel(input, settings).await?;
        let ttl = settings.cache_ttl_minutes.max(1) * 60;
        self.cache.set(&key, &info, ttl).await;
        Ok(info)
    }

    pub async fn fetch_channel_videos(
        &self,
        channel_input: &str,
        limit: usize,
        force_refresh: bool,
        settings: &AppSettings,
    ) -> Result<ChannelFeedResult, ExtractorError> {
        let key = format!(
            "channel_feed:{}:{}",
            channel_input.trim().to_lowercase(),
            limit
        );
        if !force_refresh {
            if let Some(mut cached) = self.cache.get::<ChannelFeedResult>(&key).await {
                cached.from_cache = true;
                return Ok(cached);
            }
        }
        let backend = self.backend_for(settings)?;
        let mut res = backend
            .fetch_channel_videos(channel_input, limit, settings)
            .await?;
        res.from_cache = false;
        let ttl = settings.cache_ttl_minutes.max(1) * 60;
        self.cache.set(&key, &res, ttl).await;
        Ok(res)
    }

    pub async fn search(
        &self,
        query: &str,
        filter: &str,
        limit: usize,
        settings: &AppSettings,
    ) -> Result<SearchResult, ExtractorError> {
        let key = format!(
            "search:{}:{}:{}",
            filter,
            query.trim().to_lowercase(),
            limit
        );
        if let Some(mut cached) = self.cache.get::<SearchResult>(&key).await {
            cached.from_cache = true;
            return Ok(cached);
        }
        let backend = self.backend_for(settings)?;
        let mut res = backend.search(query, filter, limit, settings).await?;
        res.from_cache = false;
        let ttl = settings.cache_ttl_minutes.min(15).max(1) * 60;
        self.cache.set(&key, &res, ttl).await;
        Ok(res)
    }

    pub async fn fetch_video(
        &self,
        video_id: &str,
        force_refresh: bool,
        settings: &AppSettings,
    ) -> Result<VideoDetail, ExtractorError> {
        let key = format!("video:{}", video_id.trim());
        if !force_refresh {
            if let Some(cached) = self.cache.get::<VideoDetail>(&key).await {
                return Ok(cached);
            }
        }
        let backend = self.backend_for(settings)?;
        let detail = backend.fetch_video(video_id, settings).await?;
        // Stream URLs expire faster than channel metadata; cap at 10 minutes
        let ttl = (settings.cache_ttl_minutes.min(10).max(1)) * 60;
        self.cache.set(&key, &detail, ttl).await;
        Ok(detail)
    }

    pub async fn check_health(
        &self,
        settings: &AppSettings,
    ) -> Result<ExtractorHealth, ExtractorError> {
        match settings.extractor_mode {
            ExtractorMode::Sample => Ok(ExtractorHealth {
                platform: current_platform().to_string(),
                active_backend: "sample".to_string(),
                available: true,
                yt_dlp_version: None,
                js_runtime_detected: None,
                companion_reachable: None,
                message: "Sample/Mock fallback mode active.".to_string(),
                warnings: Vec::new(),
            }),
            _ => {
                let backend = self.backend_for(settings)?;
                backend.check_health(settings).await
            }
        }
    }

    pub async fn update_yt_dlp(
        &self,
        settings: &AppSettings,
    ) -> Result<UpdateResult, ExtractorError> {
        #[cfg(not(any(target_os = "android", target_os = "ios")))]
        {
            self.desktop.update_yt_dlp(settings).await
        }
        #[cfg(any(target_os = "android", target_os = "ios"))]
        {
            let _ = settings;
            Err(ExtractorError::new(
                ExtractorErrorCode::UnsupportedOnPlatform,
                "yt-dlp self-update is only available on desktop platforms.",
                Some("Update yt-dlp on your self-hosted Companion server instead.".into()),
            ))
        }
    }
}

pub fn current_platform() -> &'static str {
    #[cfg(target_os = "linux")]
    return "linux";
    #[cfg(target_os = "windows")]
    return "windows";
    #[cfg(target_os = "macos")]
    return "macos";
    #[cfg(target_os = "android")]
    return "android";
    #[cfg(target_os = "ios")]
    return "ios";
    #[cfg(not(any(
        target_os = "linux",
        target_os = "windows",
        target_os = "macos",
        target_os = "android",
        target_os = "ios"
    )))]
    return "unknown";
}
