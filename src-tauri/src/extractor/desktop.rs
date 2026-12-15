use super::{
    BoxFuture, ChannelFeedResult, ChannelInfo, ExtractorError, ExtractorErrorCode, ExtractorHealth,
    ExtractorService, SearchResult, StreamFormat, UpdateResult, VideoDetail, VideoSummary,
};
use crate::storage::AppSettings;
use serde_json::Value;
use std::io::ErrorKind;
use std::process::Command;
use std::time::Duration;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub struct YtDlpDesktopExtractor;

impl YtDlpDesktopExtractor {
    pub fn new() -> Self {
        Self
    }

    fn resolve_binary(settings: &AppSettings) -> String {
        let configured = settings.yt_dlp_path.trim();
        if configured.is_empty() {
            "yt-dlp".to_string()
        } else {
            configured.to_string()
        }
    }

    async fn run_yt_dlp(
        &self,
        settings: &AppSettings,
        args: Vec<String>,
        timeout_secs: u64,
    ) -> Result<String, ExtractorError> {
        let bin = Self::resolve_binary(settings);
        let mut full_args = args;
        if !settings.js_runtime.trim().is_empty() {
            full_args.push("--js-runtimes".to_string());
            full_args.push(settings.js_runtime.trim().to_string());
        }

        let handle = tokio::task::spawn_blocking(move || {
            let mut cmd = Command::new(&bin);
            cmd.args(&full_args);
            #[cfg(target_os = "windows")]
            {
                cmd.creation_flags(CREATE_NO_WINDOW);
            }
            cmd.output()
        });

        let output_res = tokio::time::timeout(Duration::from_secs(timeout_secs), handle)
            .await
            .map_err(|_| {
                ExtractorError::new(
                    ExtractorErrorCode::Timeout,
                    format!("yt-dlp timed out after {timeout_secs}s."),
                    Some(
                        "Check your network connection or increase timeout / use cached feed."
                            .into(),
                    ),
                )
            })?
            .map_err(|e| {
                ExtractorError::new(
                    ExtractorErrorCode::CommandFailed,
                    format!("Failed to join yt-dlp task: {e}"),
                    None,
                )
            })?;

        let output = match output_res {
            Ok(out) => out,
            Err(err) if err.kind() == ErrorKind::NotFound => {
                return Err(ExtractorError::new(
                    ExtractorErrorCode::YtDlpNotFound,
                    format!("yt-dlp binary not found at '{}'.", Self::resolve_binary(settings)),
                    Some("Install yt-dlp (e.g. brew install yt-dlp / pipx install yt-dlp / winget install yt-dlp) or set its path in Settings.".into()),
                ));
            }
            Err(err) => {
                return Err(ExtractorError::new(
                    ExtractorErrorCode::CommandFailed,
                    format!("Failed to launch yt-dlp: {err}"),
                    None,
                ));
            }
        };

        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();

        if !output.status.success() {
            return Err(classify_yt_dlp_stderr(&stderr));
        }

        Ok(stdout)
    }

    pub async fn update_yt_dlp(
        &self,
        settings: &AppSettings,
    ) -> Result<UpdateResult, ExtractorError> {
        let bin = Self::resolve_binary(settings);
        let handle = tokio::task::spawn_blocking(move || {
            let mut cmd = Command::new(&bin);
            cmd.arg("-U");
            #[cfg(target_os = "windows")]
            {
                cmd.creation_flags(CREATE_NO_WINDOW);
            }
            cmd.output()
        });

        let output = tokio::time::timeout(Duration::from_secs(30), handle)
            .await
            .map_err(|_| {
                ExtractorError::new(
                    ExtractorErrorCode::Timeout,
                    "yt-dlp update timed out.",
                    None,
                )
            })?
            .map_err(|e| {
                ExtractorError::new(
                    ExtractorErrorCode::CommandFailed,
                    format!("Failed to run updater: {e}"),
                    None,
                )
            })?
            .map_err(|e| {
                ExtractorError::new(
                    ExtractorErrorCode::YtDlpNotFound,
                    format!("Could not run yt-dlp -U: {e}"),
                    None,
                )
            })?;

        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        )
        .trim()
        .to_string();

        Ok(UpdateResult {
            updated: output.status.success(),
            output: combined,
        })
    }
}

impl ExtractorService for YtDlpDesktopExtractor {
    fn resolve_channel<'a>(
        &'a self,
        input: &'a str,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ChannelInfo, ExtractorError>> {
        Box::pin(async move {
            let url = normalize_channel_url(input);
            let args = vec![
                "--dump-single-json".into(),
                "--flat-playlist".into(),
                "--playlist-end".into(),
                "1".into(),
                "--no-warnings".into(),
                url.clone(),
            ];
            let stdout = self.run_yt_dlp(settings, args, 25).await?;
            let json: Value = serde_json::from_str(&stdout).map_err(|e| {
                ExtractorError::new(
                    ExtractorErrorCode::ParseError,
                    format!("Failed to parse channel JSON: {e}"),
                    None,
                )
            })?;

            Ok(parse_channel_info(&json, &url))
        })
    }

    fn fetch_channel_videos<'a>(
        &'a self,
        channel_input: &'a str,
        limit: usize,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ChannelFeedResult, ExtractorError>> {
        Box::pin(async move {
            let base_url = normalize_channel_url(channel_input);
            let videos_url = if base_url.ends_with("/videos") {
                base_url.clone()
            } else {
                format!("{}/videos", base_url.trim_end_matches('/'))
            };

            let args = vec![
                "--dump-single-json".into(),
                "--flat-playlist".into(),
                "--playlist-end".into(),
                limit.clamp(1, 50).to_string(),
                "--no-warnings".into(),
                videos_url.clone(),
            ];
            let stdout = self.run_yt_dlp(settings, args, 30).await?;
            let json: Value = serde_json::from_str(&stdout).map_err(|e| {
                ExtractorError::new(
                    ExtractorErrorCode::ParseError,
                    format!("Failed to parse channel feed JSON: {e}"),
                    None,
                )
            })?;

            let channel = parse_channel_info(&json, &base_url);
            let entries = json
                .get("entries")
                .and_then(|e| e.as_array())
                .cloned()
                .unwrap_or_default();

            let videos = entries
                .iter()
                .filter_map(|entry| parse_video_summary(entry, Some(&channel)))
                .collect();

            Ok(ChannelFeedResult {
                channel,
                videos,
                from_cache: false,
            })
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
            let safe_limit = limit.clamp(1, 30);
            let search_expr = format!("ytsearch{safe_limit}:{query}");
            let args = vec![
                "--dump-single-json".into(),
                "--flat-playlist".into(),
                "--no-warnings".into(),
                search_expr,
            ];
            let stdout = self.run_yt_dlp(settings, args, 30).await?;
            let json: Value = serde_json::from_str(&stdout).map_err(|e| {
                ExtractorError::new(
                    ExtractorErrorCode::ParseError,
                    format!("Failed to parse search JSON: {e}"),
                    None,
                )
            })?;

            let entries = json
                .get("entries")
                .and_then(|e| e.as_array())
                .cloned()
                .unwrap_or_default();

            let mut videos = Vec::new();
            let mut channels = Vec::new();

            for entry in &entries {
                let ie_key = entry.get("ie_key").and_then(|v| v.as_str()).unwrap_or("");
                if ie_key == "YoutubeTab" || filter == "channels" {
                    if let Some(ch_id) = entry.get("channel_id").and_then(|v| v.as_str()) {
                        let name = entry
                            .get("channel")
                            .or_else(|| entry.get("title"))
                            .and_then(|v| v.as_str())
                            .unwrap_or(ch_id)
                            .to_string();
                        if !channels.iter().any(|c: &ChannelInfo| c.channel_id == ch_id) {
                            channels.push(ChannelInfo {
                                channel_id: ch_id.to_string(),
                                name,
                                handle: None,
                                url: format!("https://www.youtube.com/channel/{ch_id}"),
                                avatar_url: None,
                                subscriber_text: None,
                                description: None,
                            });
                        }
                    }
                }
                if filter != "channels" {
                    if let Some(vid) = parse_video_summary(entry, None) {
                        if filter == "all" {
                            if !vid.channel_id.is_empty()
                                && !channels
                                    .iter()
                                    .any(|c: &ChannelInfo| c.channel_id == vid.channel_id)
                            {
                                channels.push(ChannelInfo {
                                    channel_id: vid.channel_id.clone(),
                                    name: vid.channel_name.clone(),
                                    handle: None,
                                    url: format!(
                                        "https://www.youtube.com/channel/{}",
                                        vid.channel_id
                                    ),
                                    avatar_url: None,
                                    subscriber_text: None,
                                    description: None,
                                });
                            }
                        }
                        videos.push(vid);
                    }
                }
            }

            Ok(SearchResult {
                videos,
                channels,
                from_cache: false,
            })
        })
    }

    fn fetch_video<'a>(
        &'a self,
        video_id: &'a str,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<VideoDetail, ExtractorError>> {
        Box::pin(async move {
            let watch_url = if video_id.starts_with("http") {
                video_id.to_string()
            } else {
                format!("https://www.youtube.com/watch?v={video_id}")
            };

            let args = vec![
                "--dump-single-json".into(),
                "--no-playlist".into(),
                "--no-warnings".into(),
                watch_url,
            ];
            let stdout = self.run_yt_dlp(settings, args, 35).await?;
            let json: Value = serde_json::from_str(&stdout).map_err(|e| {
                ExtractorError::new(
                    ExtractorErrorCode::ParseError,
                    format!("Failed to parse video JSON: {e}"),
                    None,
                )
            })?;

            Ok(parse_video_detail(&json))
        })
    }

    fn check_health<'a>(
        &'a self,
        settings: &'a AppSettings,
    ) -> BoxFuture<'a, Result<ExtractorHealth, ExtractorError>> {
        Box::pin(async move {
            let mut warnings = Vec::new();
            let version_res = self.run_yt_dlp(settings, vec!["--version".into()], 8).await;
            let js_runtime_detected = detect_js_runtime(&settings.js_runtime);
            if js_runtime_detected.is_none() {
                warnings.push(
                    "No JavaScript runtime (deno or node) detected on PATH; recent yt-dlp YouTube extraction may require deno or node."
                        .to_string(),
                );
            }

            match version_res {
                Ok(ver) => {
                    let trimmed = ver.trim().to_string();
                    Ok(ExtractorHealth {
                        platform: super::current_platform().to_string(),
                        active_backend: "yt-dlp".to_string(),
                        available: true,
                        yt_dlp_version: Some(trimmed.clone()),
                        js_runtime_detected,
                        companion_reachable: None,
                        message: format!("yt-dlp {trimmed} is ready."),
                        warnings,
                    })
                }
                Err(err) => Ok(ExtractorHealth {
                    platform: super::current_platform().to_string(),
                    active_backend: "yt-dlp".to_string(),
                    available: false,
                    yt_dlp_version: None,
                    js_runtime_detected,
                    companion_reachable: None,
                    message: err.message,
                    warnings,
                }),
            }
        })
    }
}

fn detect_js_runtime(configured: &str) -> Option<String> {
    if !configured.trim().is_empty() {
        return Some(configured.trim().to_string());
    }
    for candidate in ["deno", "node", "bun"] {
        let mut cmd = Command::new(candidate);
        cmd.arg("--version");
        #[cfg(target_os = "windows")]
        {
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        if let Ok(out) = cmd.output() {
            if out.status.success() {
                let v = String::from_utf8_lossy(&out.stdout).trim().to_string();
                return Some(format!("{candidate} ({v})"));
            }
        }
    }
    None
}

fn classify_yt_dlp_stderr(stderr: &str) -> ExtractorError {
    let lower = stderr.to_lowercase();
    if lower.contains("no supported javascript runtime")
        || lower.contains("js runtime")
        || lower.contains("ejs")
    {
        return ExtractorError::new(
            ExtractorErrorCode::JsRuntimeMissing,
            "yt-dlp requires a JavaScript runtime (deno or node) for YouTube extraction.",
            Some("Install Deno or Node.js, or specify --js-runtimes in Settings.".into()),
        );
    }
    if lower.contains("unable to extract")
        || lower.contains("signature")
        || lower.contains("nsig")
        || lower.contains("403")
    {
        return ExtractorError::new(
            ExtractorErrorCode::OutdatedExtractor,
            format!(
                "YouTube extraction failed (yt-dlp may be outdated): {}",
                stderr.trim()
            ),
            Some(
                "Click 'Update yt-dlp' in Settings or upgrade yt-dlp via your package manager."
                    .into(),
            ),
        );
    }
    if lower.contains("timed out")
        || lower.contains("urlopen error")
        || lower.contains("name or service not known")
        || lower.contains("nodename nor servname")
    {
        return ExtractorError::new(
            ExtractorErrorCode::NetworkError,
            format!("Network error while running yt-dlp: {}", stderr.trim()),
            None,
        );
    }
    ExtractorError::new(
        ExtractorErrorCode::CommandFailed,
        stderr.trim().to_string(),
        None,
    )
}

pub fn normalize_channel_url(input: &str) -> String {
    let trimmed = input.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return trimmed.to_string();
    }
    if trimmed.starts_with('@') {
        return format!("https://www.youtube.com/{trimmed}");
    }
    if trimmed.starts_with("UC") && trimmed.len() >= 18 {
        return format!("https://www.youtube.com/channel/{trimmed}");
    }
    format!(
        "https://www.youtube.com/@{}",
        trimmed.trim_start_matches('@')
    )
}

fn parse_channel_info(json: &Value, fallback_url: &str) -> ChannelInfo {
    let channel_id = json
        .get("channel_id")
        .or_else(|| json.get("uploader_id"))
        .or_else(|| json.get("id"))
        .and_then(|v| v.as_str())
        .unwrap_or("unknown")
        .to_string();

    let name = json
        .get("channel")
        .or_else(|| json.get("uploader"))
        .or_else(|| json.get("title"))
        .and_then(|v| v.as_str())
        .unwrap_or(&channel_id)
        .to_string();

    let handle = json
        .get("uploader_id")
        .and_then(|v| v.as_str())
        .filter(|s| s.starts_with('@'))
        .map(|s| s.to_string());

    let url = json
        .get("channel_url")
        .or_else(|| json.get("webpage_url"))
        .and_then(|v| v.as_str())
        .unwrap_or(fallback_url)
        .to_string();

    let avatar_url = json
        .get("thumbnails")
        .and_then(|t| t.as_array())
        .and_then(|arr| arr.last())
        .and_then(|item| item.get("url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let subscriber_text = json
        .get("channel_follower_count")
        .and_then(|v| v.as_u64())
        .map(|c| format!("{c} subscribers"));

    let description = json
        .get("description")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    ChannelInfo {
        channel_id,
        name,
        handle,
        url,
        avatar_url,
        subscriber_text,
        description,
    }
}

fn parse_video_summary(
    entry: &Value,
    fallback_channel: Option<&ChannelInfo>,
) -> Option<VideoSummary> {
    let video_id = entry.get("id").and_then(|v| v.as_str())?.to_string();
    let title = entry
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled video")
        .to_string();

    let channel_id = entry
        .get("channel_id")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| fallback_channel.map(|c| c.channel_id.clone()))
        .unwrap_or_default();

    let channel_name = entry
        .get("channel")
        .or_else(|| entry.get("uploader"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| fallback_channel.map(|c| c.name.clone()))
        .unwrap_or_else(|| "Unknown Channel".to_string());

    let thumbnail_url = entry
        .get("thumbnail")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| {
            entry
                .get("thumbnails")
                .and_then(|t| t.as_array())
                .and_then(|arr| arr.last())
                .and_then(|item| item.get("url"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        })
        .unwrap_or_else(|| format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"));

    let duration_seconds = entry
        .get("duration")
        .and_then(|v| v.as_u64().or_else(|| v.as_f64().map(|f| f as u64)));
    let view_count = entry.get("view_count").and_then(|v| v.as_u64());
    let published_at = entry
        .get("upload_date")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let published_timestamp = entry.get("timestamp").and_then(|v| v.as_u64());
    let description_snippet = entry
        .get("description")
        .and_then(|v| v.as_str())
        .map(|s| s.chars().take(160).collect());

    Some(VideoSummary {
        video_id,
        title,
        channel_id,
        channel_name,
        thumbnail_url,
        duration_seconds,
        view_count,
        published_at,
        published_timestamp,
        description_snippet,
    })
}

fn parse_video_detail(json: &Value) -> VideoDetail {
    let video_id = json
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let title = json
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled video")
        .to_string();
    let channel_id = json
        .get("channel_id")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let channel_name = json
        .get("channel")
        .or_else(|| json.get("uploader"))
        .and_then(|v| v.as_str())
        .unwrap_or("Unknown Channel")
        .to_string();
    let channel_url = json
        .get("channel_url")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let thumbnail_url = json
        .get("thumbnail")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"));
    let description = json
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let duration_seconds = json.get("duration").and_then(|v| v.as_u64());
    let view_count = json.get("view_count").and_then(|v| v.as_u64());
    let published_at = json
        .get("upload_date")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let mut formats = Vec::new();
    if let Some(raw_formats) = json.get("formats").and_then(|f| f.as_array()) {
        for f in raw_formats {
            let Some(url) = f.get("url").and_then(|v| v.as_str()) else {
                continue;
            };
            let ext = f
                .get("ext")
                .and_then(|v| v.as_str())
                .unwrap_or("mp4")
                .to_string();
            let vcodec = f.get("vcodec").and_then(|v| v.as_str()).unwrap_or("none");
            let acodec = f.get("acodec").and_then(|v| v.as_str()).unwrap_or("none");
            let has_video = vcodec != "none";
            let has_audio = acodec != "none";
            if !has_video && !has_audio {
                continue;
            }
            // Prefer browser-playable containers (mp4 / webm / m4a)
            if !matches!(ext.as_str(), "mp4" | "webm" | "m4a") {
                continue;
            }
            let height = f.get("height").and_then(|v| v.as_u64()).map(|h| h as u32);
            let fps = f.get("fps").and_then(|v| v.as_u64()).map(|n| n as u32);
            let quality_label = if !has_video {
                "Audio only".to_string()
            } else if let Some(h) = height {
                format!("{h}p")
            } else {
                f.get("format_note")
                    .and_then(|v| v.as_str())
                    .unwrap_or("stream")
                    .to_string()
            };

            formats.push(StreamFormat {
                format_id: f
                    .get("format_id")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                quality_label,
                url: url.to_string(),
                ext,
                mime_type: None,
                height,
                fps,
                has_video,
                has_audio,
                bitrate_kbps: f.get("tbr").and_then(|v| v.as_u64()),
            });
        }
    }

    formats.sort_by(|a, b| {
        let a_prog = a.has_video && a.has_audio;
        let b_prog = b.has_video && b.has_audio;
        b_prog
            .cmp(&a_prog)
            .then_with(|| b.height.unwrap_or(0).cmp(&a.height.unwrap_or(0)))
    });

    VideoDetail {
        video_id,
        title,
        channel_id,
        channel_name,
        channel_url,
        channel_avatar_url: None,
        thumbnail_url,
        description,
        duration_seconds,
        view_count,
        published_at,
        formats,
        extractor_source: "yt-dlp".to_string(),
    }
}
