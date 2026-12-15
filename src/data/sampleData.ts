import { ChannelInfo, ChannelSubscription, VideoDetail, VideoSummary } from '../types/models';

function makeThumbDataUrl(title: string, accent: string, bg: string): string {
  const safe = title.replace(/[<>&"']/g, '').slice(0, 38);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}"/>
        <stop offset="100%" stop-color="#111618"/>
      </linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#g)"/>
    <circle cx="540" cy="80" r="110" fill="${accent}" fill-opacity="0.18"/>
    <circle cx="110" cy="300" r="90" fill="#2e9e5b" fill-opacity="0.16"/>
    <rect x="36" y="250" width="96" height="6" rx="3" fill="${accent}"/>
    <text x="36" y="294" fill="#f3f6f4" font-family="system-ui,sans-serif" font-size="24" font-weight="700">${safe}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const SAMPLE_CHANNELS: ChannelInfo[] = [
  {
    channelId: 'UCtarboozLinux0000001',
    name: 'Open Kernel Lab',
    handle: '@openkernellab',
    url: 'https://www.youtube.com/@openkernellab',
    subscriberText: '412K subscribers',
    description: 'Deep dives into Linux internals, lightweight desktop apps, and open-source tooling.',
  },
  {
    channelId: 'UCtarboozAudio0000002',
    name: 'Synthesizer Almanac',
    handle: '@synthalmanac',
    url: 'https://www.youtube.com/@synthalmanac',
    subscriberText: '198K subscribers',
    description: 'Analog sound design, DSP experiments, and hardware teardowns.',
  },
  {
    channelId: 'UCtarboozCraft0000003',
    name: 'Zero Bloat Engineering',
    handle: '@zerobloat',
    url: 'https://www.youtube.com/@zerobloat',
    subscriberText: '645K subscribers',
    description: 'Fast software, local-first databases, and privacy-respecting client architectures.',
  },
];

const nowSec = Math.floor(Date.now() / 1000);

export const SAMPLE_VIDEOS: VideoSummary[] = [
  {
    videoId: 'tbzDemo0001',
    title: 'Why Local-First Apps Feel Instant (and Never Need a Login)',
    channelId: 'UCtarboozCraft0000003',
    channelName: 'Zero Bloat Engineering',
    thumbnailUrl: makeThumbDataUrl('Local-First Apps Feel Instant', '#ef476f', '#192328'),
    durationSeconds: 842,
    viewCount: 128400,
    publishedTimestamp: nowSec - 3600 * 5,
    descriptionSnippet: 'Exploring SQLite, atomic JSON persistence, and TTL caching in cross-platform clients.',
  },
  {
    videoId: 'tbzDemo0002',
    title: 'Tauri v2 Cross-Platform Architecture: Desktop + iOS + Android',
    channelId: 'UCtarboozLinux0000001',
    channelName: 'Open Kernel Lab',
    thumbnailUrl: makeThumbDataUrl('Tauri v2 Cross-Platform', '#2e9e5b', '#13221c'),
    durationSeconds: 1125,
    viewCount: 89200,
    publishedTimestamp: nowSec - 3600 * 18,
    descriptionSnippet: 'Structuring Rust backends with clean platform boundaries and small release binaries.',
  },
  {
    videoId: 'tbzDemo0003',
    title: 'Building an Ambient Tape Loop Machine with WebAudio & DSP',
    channelId: 'UCtarboozAudio0000002',
    channelName: 'Synthesizer Almanac',
    thumbnailUrl: makeThumbDataUrl('Ambient Tape Loop Machine', '#f4a261', '#261b18'),
    durationSeconds: 615,
    viewCount: 47100,
    publishedTimestamp: nowSec - 86400 * 2,
    descriptionSnippet: 'Zero-dependency oscillators, saturation curves, and stereo delay networks.',
  },
  {
    videoId: 'tbzDemo0004',
    title: 'Replacing Heavy Electron Wrappers with 12MB Native WebViews',
    channelId: 'UCtarboozCraft0000003',
    channelName: 'Zero Bloat Engineering',
    thumbnailUrl: makeThumbDataUrl('Replacing Heavy Wrappers', '#ef476f', '#25171e'),
    durationSeconds: 954,
    viewCount: 315000,
    publishedTimestamp: nowSec - 86400 * 4,
    descriptionSnippet: 'Measuring cold start latency, RAM footprint, and battery life on laptops.',
  },
  {
    videoId: 'tbzDemo0005',
    title: 'Understanding yt-dlp Extractors & JS Challenge Solving',
    channelId: 'UCtarboozLinux0000001',
    channelName: 'Open Kernel Lab',
    thumbnailUrl: makeThumbDataUrl('yt-dlp Extractors Explained', '#38bdf8', '#15202b'),
    durationSeconds: 730,
    viewCount: 204500,
    publishedTimestamp: nowSec - 86400 * 7,
    descriptionSnippet: 'How subprocess extraction, flat playlists, and companion endpoints work cleanly.',
  },
  {
    videoId: 'tbzDemo0006',
    title: 'FM Synthesis From Scratch in 10 Minutes',
    channelId: 'UCtarboozAudio0000002',
    channelName: 'Synthesizer Almanac',
    thumbnailUrl: makeThumbDataUrl('FM Synthesis From Scratch', '#a6e2a0', '#16241a'),
    durationSeconds: 604,
    viewCount: 93800,
    publishedTimestamp: nowSec - 86400 * 11,
    descriptionSnippet: 'Carrier/modulator ratios, sidebands, and classic electric piano patches.',
  },
];

export const DEFAULT_SAMPLE_SUBSCRIPTIONS: ChannelSubscription[] = SAMPLE_CHANNELS.map((c, idx) => ({
  channelId: c.channelId,
  name: c.name,
  handle: c.handle,
  url: c.url,
  avatarUrl: c.avatarUrl,
  subscriberText: c.subscriberText,
  subscribedAt: Date.now() - idx * 1000 * 60 * 60,
}));

export function getSampleVideoDetail(videoId: string): VideoDetail {
  const summary = SAMPLE_VIDEOS.find((v) => v.videoId === videoId) ?? SAMPLE_VIDEOS[0]!;
  const channel = SAMPLE_CHANNELS.find((c) => c.channelId === summary.channelId) ?? SAMPLE_CHANNELS[0]!;

  return {
    videoId: summary.videoId,
    title: summary.title,
    channelId: summary.channelId,
    channelName: summary.channelName,
    channelUrl: channel.url,
    channelAvatarUrl: channel.avatarUrl ?? null,
    thumbnailUrl: summary.thumbnailUrl,
    description: `${summary.descriptionSnippet ?? ''}\n\nPlayed via TarboozTube Sample Fallback Mode.\n\nChapters:\n00:00 Introduction\n01:30 Architecture & Tradeoffs\n04:15 Live Demo & Benchmarks\n08:00 Privacy Takeaways`,
    durationSeconds: summary.durationSeconds ?? 600,
    viewCount: summary.viewCount ?? 10000,
    publishedAt: new Date((summary.publishedTimestamp ?? nowSec) * 1000).toISOString(),
    extractorSource: 'sample-demo',
    formats: [
      {
        formatId: 'sample-1080',
        qualityLabel: '1080p',
        url: `sample://demo/${summary.videoId}?q=1080`,
        ext: 'mp4',
        height: 1080,
        fps: 60,
        hasVideo: true,
        hasAudio: true,
        bitrateKbps: 4200,
      },
      {
        formatId: 'sample-720',
        qualityLabel: '720p',
        url: `sample://demo/${summary.videoId}?q=720`,
        ext: 'mp4',
        height: 720,
        fps: 30,
        hasVideo: true,
        hasAudio: true,
        bitrateKbps: 2200,
      },
      {
        formatId: 'sample-480',
        qualityLabel: '480p',
        url: `sample://demo/${summary.videoId}?q=480`,
        ext: 'mp4',
        height: 480,
        fps: 30,
        hasVideo: true,
        hasAudio: true,
        bitrateKbps: 1000,
      },
      {
        formatId: 'sample-360',
        qualityLabel: '360p',
        url: `sample://demo/${summary.videoId}?q=360`,
        ext: 'mp4',
        height: 360,
        fps: 30,
        hasVideo: true,
        hasAudio: true,
        bitrateKbps: 550,
      },
    ],
  };
}
