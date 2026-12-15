use super::{
    BoxFuture, ChannelFeedResult, ChannelInfo, ExtractorError, ExtractorErrorCode, ExtractorHealth,
    ExtractorService, SearchResult, VideoDetail,
};
use crate::storage::AppSettings;
use reqwest::Client;
use std::time::Duration;

pub struct CompanionHttpExtractor {
    client: Client,
}

impl CompanionHttpExtractor {
    pub fn new() -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(25))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self { client }
    }

    fn base_url(settings: &AppSettings) -> Result<String, ExtractorError> {
        let trimmed = settings.companion_url.trim().trim_end_matches('/');
        if trimmed.is_empty() {
            return Err(ExtractorError::new(
                ExtractorErrorCode::CompanionNotConfigured,
                "Companion extractor URL is not configured.",
                Some("Set your self-hosted Companion Extractor endpoint URL in Settings (or switch to Sample Mode).".into()),
            ));
        }
        Ok(trimmed.to_string())
    }

    async fn get_json<T: serde::de::DeserializeOwned>(
        &self,
        url: &str,
        settings: &AppSettings,
    ) -> Result<T, ExtractorError> {
        let mut req = self.client.get(url);
        if !settings.companion_token.trim().is_empty() {
            req = req.bearer_auth(settings.companion_token.trim());
        }
        let resp = req.send().await.map_err(|e| {
            ExtractorError::new(
                ExtractorErrorCode::NetworkError,
                format!("Companion request failed: {e}"),
                Some(
                    "Verify your Companion server is running and reachable from this device."
                        .into(),
                ),
            )
        })?;

        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            return Err(ExtractorError::new(
                ExtractorErrorCode::CommandFailed,
                format!("Companion returned HTTP {status}: {body}"),
                None,
            ));
        }

        resp.json::<T>().await.map_err(|e| {
            ExtractorError::new(
                ExtractorErrorCode::ParseError,
                format!("Invalid JSON from Companion server: {e}"),
                None,
            )
        })
    }
}

impl Default for CompanionHttpExtractor {
    fn default() -> Self {
        Self::new()
    }
}

impl ExtractorService for CompanionHttpExtractor {
    fn resolve_channel<'a>(
        &'a self,
        input: &'a str,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ChannelInfo, ExtractorError>> {
        Box::pin(async move {
            let base = Self::base_url(settings)?;
            let encoded = encode_uri_component(input);
            let url = format!("{base}/api/channel/resolve?input={encoded}");
            self.get_json(&url, settings).await
        })
    }

    fn fetch_channel_videos<'a>(
        &'a self,
        channel_input: &'a str,
        limit: usize,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ChannelFeedResult, ExtractorError>> {
        Box::pin(async move {
            let base = Self::base_url(settings)?;
            let encoded = encode_uri_component(channel_input);
            let url = format!("{base}/api/channel/videos?input={encoded}&limit={limit}");
            self.get_json(&url, settings).await
        })
    }

    fn search<'a>(
        &'a self,
        query: &'a str,
        filter: &'a str,
        limit: usize,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<SearchResult, ExtractorError>> {
        Box::pin(async move {
            let base = Self::base_url(settings)?;
            let encoded_q = encode_uri_component(query);
            let encoded_f = encode_uri_component(filter);
            let url = format!("{base}/api/search?q={encoded_q}&filter={encoded_f}&limit={limit}");
            self.get_json(&url, settings).await
        })
    }

    fn fetch_video<'a>(
        &'a self,
        video_id: &'a str,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<VideoDetail, ExtractorError>> {
        Box::pin(async move {
            let base = Self::base_url(settings)?;
            let encoded = encode_uri_component(video_id);
            let url = format!("{base}/api/video?id={encoded}");
            self.get_json(&url, settings).await
        })
    }

    fn check_health<'a>(
        &'a self,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ExtractorHealth, ExtractorError>> {
        Box::pin(async move {
            let base = match Self::base_url(settings) {
                Ok(b) => b,
                Err(err) => {
                    return Ok(ExtractorHealth {
                        platform: super::current_platform().to_string(),
                        active_backend: "companion".to_string(),
                        available: false,
                        yt_dlp_version: None,
                        js_runtime_detected: None,
                        companion_reachable: Some(false),
                        message: err.message,
                        warnings: err.hint.into_iter().collect(),
                    });
                }
            };

            let url = format!("{base}/api/health");
            match self.get_json::<serde_json::Value>(&url, settings).await {
                Ok(val) => Ok(ExtractorHealth {
                    platform: super::current_platform().to_string(),
                    active_backend: "companion".to_string(),
                    available: true,
                    yt_dlp_version: val
                        .get("ytDlpVersion")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string()),
                    js_runtime_detected: val
                        .get("jsRuntime")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string()),
                    companion_reachable: Some(true),
                    message: format!("Connected to Companion server at {base}"),
                    warnings: Vec::new(),
                }),
                Err(err) => Ok(ExtractorHealth {
                    platform: super::current_platform().to_string(),
                    active_backend: "companion".to_string(),
                    available: false,
                    yt_dlp_version: None,
                    js_runtime_detected: None,
                    companion_reachable: Some(false),
                    message: err.message,
                    warnings: err.hint.into_iter().collect(),
                }),
            }
        })
    }
}

fn encode_uri_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.as_bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*byte as char);
            }
            _ => {
                out.push_str(&format!("%{byte:02X}"));
            }
        }
    }
    out
}
