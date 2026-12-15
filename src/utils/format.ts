export function formatDuration(totalSeconds?: number | null): string {
  if (totalSeconds === undefined || totalSeconds === null || totalSeconds < 0) {
    return '--:--';
  }
  const rounded = Math.floor(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatViewCount(views?: number | null): string {
  if (views === undefined || views === null) return '';
  if (views >= 1_000_000_000) return `${(views / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B views`;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1).replace(/\.0$/, '')}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1).replace(/\.0$/, '')}K views`;
  return `${views} views`;
}

export function formatPublishedDate(publishedAt?: string | null, publishedTimestamp?: number | null): string {
  let date: Date | null = null;
  if (publishedTimestamp && publishedTimestamp > 0) {
    date = new Date(publishedTimestamp * 1000);
  } else if (publishedAt) {
    // yt-dlp upload_date is YYYYMMDD
    if (/^\d{8}$/.test(publishedAt)) {
      const y = Number(publishedAt.slice(0, 4));
      const m = Number(publishedAt.slice(4, 6)) - 1;
      const d = Number(publishedAt.slice(6, 8));
      date = new Date(Date.UTC(y, m, d));
    } else {
      const parsed = new Date(publishedAt);
      if (!Number.isNaN(parsed.getTime())) {
        date = parsed;
      }
    }
  }

  if (!date) return 'Recent';

  const diffMs = Date.now() - date.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`;
  return `${Math.floor(diffDays / 365)}y ago`;
}

export function sortFeedTimestamp(video: { publishedTimestamp?: number | null; publishedAt?: string | null }): number {
  if (video.publishedTimestamp && video.publishedTimestamp > 0) {
    return video.publishedTimestamp;
  }
  if (video.publishedAt && /^\d{8}$/.test(video.publishedAt)) {
    const y = Number(video.publishedAt.slice(0, 4));
    const m = Number(video.publishedAt.slice(4, 6)) - 1;
    const d = Number(video.publishedAt.slice(6, 8));
    return Math.floor(Date.UTC(y, m, d) / 1000);
  }
  if (video.publishedAt) {
    const t = Date.parse(video.publishedAt);
    if (!Number.isNaN(t)) return Math.floor(t / 1000);
  }
  return 0;
}
