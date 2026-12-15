import http from 'node:http';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';
const YT_DLP_BIN = process.env.YT_DLP_PATH ?? 'yt-dlp';
const JS_RUNTIME = process.env.YT_DLP_JS_RUNTIME ?? '';
const AUTH_TOKEN = process.env.TARBOOZTUBE_COMPANION_TOKEN ?? '';

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload));
}

function runYtDlp(args, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const finalArgs = [...args];
    if (JS_RUNTIME) {
      finalArgs.push('--js-runtimes', JS_RUNTIME);
    }
    const child = spawn(YT_DLP_BIN, finalArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`yt-dlp timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
      } else {
        resolve(stdout);
      }
    });
  });
}

function normalizeChannelUrl(input) {
  const trimmed = String(input || '').trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('@')) return `https://www.youtube.com/${trimmed}`;
  if (/^UC[\w-]{20,}$/.test(trimmed)) return `https://www.youtube.com/channel/${trimmed}`;
  return `https://www.youtube.com/@${trimmed.replace(/^@/, '')}`;
}

function mapVideoSummary(entry, fallbackChannel) {
  if (!entry?.id) return null;
  const thumbs = Array.isArray(entry.thumbnails) ? entry.thumbnails : [];
  const lastThumb = thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url : null;
  return {
    videoId: entry.id,
    title: entry.title || 'Untitled video',
    channelId: entry.channel_id || fallbackChannel?.channelId || '',
    channelName: entry.channel || entry.uploader || fallbackChannel?.name || 'Unknown Channel',
    thumbnailUrl: entry.thumbnail || lastThumb || `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`,
    durationSeconds: typeof entry.duration === 'number' ? Math.floor(entry.duration) : null,
    viewCount: typeof entry.view_count === 'number' ? entry.view_count : null,
    publishedAt: entry.upload_date || null,
    publishedTimestamp: typeof entry.timestamp === 'number' ? entry.timestamp : null,
    descriptionSnippet: entry.description ? String(entry.description).slice(0, 160) : null,
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  if (AUTH_TOKEN) {
    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${AUTH_TOKEN}`) {
      return sendJson(res, 401, { error: 'Unauthorized companion request' });
    }
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  try {
    if (url.pathname === '/api/health') {
      const version = (await runYtDlp(['--version'], 8000)).trim();
      return sendJson(res, 200, {
        ok: true,
        ytDlpVersion: version,
        jsRuntime: JS_RUNTIME || 'auto',
      });
    }

    if (url.pathname === '/api/channel/resolve') {
      const input = url.searchParams.get('input') || '';
      const target = normalizeChannelUrl(input);
      const raw = await runYtDlp(['--dump-single-json', '--flat-playlist', '--playlist-end', '1', '--no-warnings', target]);
      const data = JSON.parse(raw);
      return sendJson(res, 200, {
        channelId: data.channel_id || data.uploader_id || data.id || 'unknown',
        name: data.channel || data.uploader || data.title || input,
        handle: typeof data.uploader_id === 'string' && data.uploader_id.startsWith('@') ? data.uploader_id : null,
        url: data.channel_url || data.webpage_url || target,
        avatarUrl: Array.isArray(data.thumbnails) && data.thumbnails.length ? data.thumbnails[data.thumbnails.length - 1].url : null,
        subscriberText: data.channel_follower_count ? `${data.channel_follower_count} subscribers` : null,
        description: data.description || null,
      });
    }

    if (url.pathname === '/api/channel/videos') {
      const input = url.searchParams.get('input') || '';
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 12)));
      const base = normalizeChannelUrl(input).replace(/\/+$/, '');
      const target = base.endsWith('/videos') ? base : `${base}/videos`;
      const raw = await runYtDlp(['--dump-single-json', '--flat-playlist', '--playlist-end', String(limit), '--no-warnings', target]);
      const data = JSON.parse(raw);
      const channel = {
        channelId: data.channel_id || data.uploader_id || data.id || 'unknown',
        name: data.channel || data.uploader || data.title || input,
        handle: typeof data.uploader_id === 'string' && data.uploader_id.startsWith('@') ? data.uploader_id : null,
        url: data.channel_url || base,
        avatarUrl: null,
        subscriberText: null,
        description: data.description || null,
      };
      const videos = (Array.isArray(data.entries) ? data.entries : [])
        .map((e) => mapVideoSummary(e, channel))
        .filter(Boolean);
      return sendJson(res, 200, { channel, videos, fromCache: false });
    }

    if (url.pathname === '/api/search') {
      const q = url.searchParams.get('q') || '';
      const filter = url.searchParams.get('filter') || 'all';
      const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit') || 15)));
      const raw = await runYtDlp(['--dump-single-json', '--flat-playlist', '--no-warnings', `ytsearch${limit}:${q}`]);
      const data = JSON.parse(raw);
      const entries = Array.isArray(data.entries) ? data.entries : [];
      const videos = filter === 'channels' ? [] : entries.map((e) => mapVideoSummary(e)).filter(Boolean);
      const channels = [];
      for (const v of videos) {
        if (v.channelId && !channels.some((c) => c.channelId === v.channelId)) {
          channels.push({
            channelId: v.channelId,
            name: v.channelName,
            url: `https://www.youtube.com/channel/${v.channelId}`,
          });
        }
      }
      return sendJson(res, 200, { videos, channels: filter === 'videos' ? [] : channels, fromCache: false });
    }

    if (url.pathname === '/api/video') {
      const id = url.searchParams.get('id') || '';
      const target = /^https?:\/\//i.test(id) ? id : `https://www.youtube.com/watch?v=${id}`;
      const raw = await runYtDlp(['--dump-single-json', '--no-playlist', '--no-warnings', target], 35000);
      const data = JSON.parse(raw);
      const formats = (Array.isArray(data.formats) ? data.formats : [])
        .filter((f) => f.url && ['mp4', 'webm', 'm4a'].includes(f.ext) && (f.vcodec !== 'none' || f.acodec !== 'none'))
        .map((f) => ({
          formatId: f.format_id || '',
          qualityLabel: f.vcodec === 'none' ? 'Audio only' : f.height ? `${f.height}p` : f.format_note || 'stream',
          url: f.url,
          ext: f.ext || 'mp4',
          height: f.height || null,
          fps: f.fps || null,
          hasVideo: f.vcodec !== 'none',
          hasAudio: f.acodec !== 'none',
          bitrateKbps: f.tbr ? Math.round(f.tbr) : null,
        }))
        .sort((a, b) => Number(b.hasVideo && b.hasAudio) - Number(a.hasVideo && a.hasAudio) || (b.height || 0) - (a.height || 0));

      return sendJson(res, 200, {
        videoId: data.id || id,
        title: data.title || 'Untitled video',
        channelId: data.channel_id || '',
        channelName: data.channel || data.uploader || 'Unknown Channel',
        channelUrl: data.channel_url || '',
        thumbnailUrl: data.thumbnail || `https://i.ytimg.com/vi/${data.id || id}/hqdefault.jpg`,
        description: data.description || '',
        durationSeconds: data.duration || null,
        viewCount: data.view_count || null,
        publishedAt: data.upload_date || null,
        formats,
        extractorSource: 'companion-yt-dlp',
      });
    }

    return sendJson(res, 404, { error: 'Unknown endpoint' });
  } catch (err) {
    return sendJson(res, 500, {
      code: 'commandFailed',
      message: err instanceof Error ? err.message : String(err),
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`TarboozTube Companion Extractor listening on http://${HOST}:${PORT}`);
});
