use super::{
    BoxFuture, ChannelFeedResult, ChannelInfo, ExtractorError, ExtractorErrorCode, ExtractorHealth,
    ExtractorService, SearchResult, VideoDetail,
};
use crate::storage::AppSettings;

/// Extension point for future native iOS (Swift/JavaScriptCore) or Android (Kotlin/NewPipeExtractor)
/// plugins without changing the UI or Storage layers.
pub trait NativeMobileExtractorAdapter: Send + Sync {
    fn adapter_name(&self) -> &'static str;

    fn resolve_channel<'a>(
        &'a self,
        input: &'a str,
    ) -> BoxFuture<'a, Result<ChannelInfo, ExtractorError>>;

    fn fetch_channel_videos<'a>(
        &'a self,
        channel_input: &'a str,
        limit: usize,
    ) -> BoxFuture<'a, Result<ChannelFeedResult, ExtractorError>>;

    fn search<'a>(
        &'a self,
        query: &'a str,
        filter: &'a str,
        limit: usize,
    ) -> BoxFuture<'a, Result<SearchResult, ExtractorError>>;

    fn fetch_video<'a>(
        &'a self,
        video_id: &'a str,
    ) -> BoxFuture<'a, Result<VideoDetail, ExtractorError>>;
}

pub struct StubMobileAdapter;

impl StubMobileAdapter {
    fn not_configured_err() -> ExtractorError {
        ExtractorError::new(
            ExtractorErrorCode::MobileNativeStub,
            "No Companion Extractor URL is configured on this mobile device.",
            Some("iOS and Android sandboxes do not allow spawning yt-dlp directly. Configure a self-hosted Companion server in Settings or enable Sample Mode.".into()),
        )
    }
}

impl NativeMobileExtractorAdapter for StubMobileAdapter {
    fn adapter_name(&self) -> &'static str {
        "mobile-stub"
    }

    fn resolve_channel<'a>(
        &'a self,
        _input: &'a str,
    ) -> BoxFuture<'a, Result<ChannelInfo, ExtractorError>> {
        Box::pin(async { Err(Self::not_configured_err()) })
    }

    fn fetch_channel_videos<'a>(
        &'a self,
        _channel_input: &'a str,
        _limit: usize,
    ) -> BoxFuture<'a, Result<ChannelFeedResult, ExtractorError>> {
        Box::pin(async { Err(Self::not_configured_err()) })
    }

    fn search<'a>(
        &'a self,
        _query: &'a str,
        _filter: &'a str,
        _limit: usize,
    ) -> BoxFuture<'a, Result<SearchResult, ExtractorError>> {
        Box::pin(async { Err(Self::not_configured_err()) })
    }

    fn fetch_video<'a>(
        &'a self,
        _video_id: &'a str,
    ) -> BoxFuture<'a, Result<VideoDetail, ExtractorError>> {
        Box::pin(async { Err(Self::not_configured_err()) })
    }
}

pub struct MobileExtractor {
    native_adapter: Box<dyn NativeMobileExtractorAdapter>,
}

impl MobileExtractor {
    pub fn new() -> Self {
        Self {
            native_adapter: Box::new(StubMobileAdapter),
        }
    }
}

impl Default for MobileExtractor {
    fn default() -> Self {
        Self::new()
    }
}

impl ExtractorService for MobileExtractor {
    fn resolve_channel<'a>(
        &'a self,
        input: &'a str,
        _settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ChannelInfo, ExtractorError>> {
        self.native_adapter.resolve_channel(input)
    }

    fn fetch_channel_videos<'a>(
        &'a self,
        channel_input: &'a str,
        limit: usize,
        _settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ChannelFeedResult, ExtractorError>> {
        self.native_adapter
            .fetch_channel_videos(channel_input, limit)
    }

    fn search<'a>(
        &'a self,
        query: &'a str,
        filter: &'a str,
        limit: usize,
        _settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<SearchResult, ExtractorError>> {
        self.native_adapter.search(query, filter, limit)
    }

    fn fetch_video<'a>(
        &'a self,
        video_id: &'a str,
        _settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<VideoDetail, ExtractorError>> {
        self.native_adapter.fetch_video(video_id)
    }

    fn check_health<'a>(
        &'a self,
        _settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ExtractorHealth, ExtractorError>> {
        Box::pin(async move {
            Ok(ExtractorHealth {
                platform: super::current_platform().to_string(),
                active_backend: self.native_adapter.adapter_name().to_string(),
                available: false,
                yt_dlp_version: None,
                js_runtime_detected: None,
                companion_reachable: Some(false),
                message: "Mobile sandbox active. Configure a Companion server URL or use Sample Mode.".to_string(),
                warnings: vec![
                    "External CLI binaries like yt-dlp cannot be spawned inside iOS/Android app sandboxes."
                        .to_string(),
                ],
            })
        })
    }
}
