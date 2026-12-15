export interface ParsedChannelInput {
  kind: 'channelId' | 'handle' | 'url' | 'search';
  normalizedUrl: string;
  channelId?: string;
  handle?: string;
  raw: string;
}

const CHANNEL_ID_REGEX = /^UC[\w-]{16,24}$/;
const HANDLE_REGEX = /^@[\w.-]{2,50}$/;

/**
 * Parses a YouTube channel URL, @handle, UC... channel ID, or video URL into a normalized form.
 */
export function parseChannelInput(rawInput: string): ParsedChannelInput | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  if (CHANNEL_ID_REGEX.test(raw)) {
    return {
      kind: 'channelId',
      channelId: raw,
      normalizedUrl: `https://www.youtube.com/channel/${raw}`,
      raw,
    };
  }

  if (HANDLE_REGEX.test(raw)) {
    return {
      kind: 'handle',
      handle: raw,
      normalizedUrl: `https://www.youtube.com/${raw}`,
      raw,
    };
  }

  try {
    const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const url = new URL(withProtocol);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const segments = url.pathname.split('/').filter(Boolean);
      const first = segments[0] ?? '';

      if (first.startsWith('@')) {
        return {
          kind: 'handle',
          handle: first,
          normalizedUrl: `https://www.youtube.com/${first}`,
          raw,
        };
      }

      if (first === 'channel' && segments[1] && CHANNEL_ID_REGEX.test(segments[1])) {
        return {
          kind: 'channelId',
          channelId: segments[1],
          normalizedUrl: `https://www.youtube.com/channel/${segments[1]}`,
          raw,
        };
      }

      if ((first === 'c' || first === 'user') && segments[1]) {
        return {
          kind: 'url',
          normalizedUrl: `https://www.youtube.com/${first}/${segments[1]}`,
          raw,
        };
      }
    }
  } catch {
    // Not a URL; fall through to search/handle
  }

  return {
    kind: 'search',
    normalizedUrl: raw,
    raw,
  };
}

/**
 * Extracts a 11-char YouTube video ID from a watch URL, youtu.be link, shorts URL, or raw ID.
 */
export function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[\w-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProtocol);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && /^[\w-]{11}$/.test(v)) return v;
      const segs = url.pathname.split('/').filter(Boolean);
      if ((segs[0] === 'shorts' || segs[0] === 'embed' || segs[0] === 'live') && segs[1]) {
        return /^[\w-]{11}$/.test(segs[1]) ? segs[1] : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}
