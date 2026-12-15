import { describe, expect, it } from 'vitest';
import { extractVideoId, parseChannelInput } from '../src/utils/channelParser';

describe('channelParser', () => {
  it('parses @handle inputs', () => {
    const parsed = parseChannelInput('@openkernellab');
    expect(parsed).toEqual({
      kind: 'handle',
      handle: '@openkernellab',
      normalizedUrl: 'https://www.youtube.com/@openkernellab',
      raw: '@openkernellab',
    });
  });

  it('parses UC... channel IDs', () => {
    const id = 'UCtarboozLinux0000001';
    const parsed = parseChannelInput(id);
    expect(parsed?.kind).toBe('channelId');
    expect(parsed?.channelId).toBe(id);
    expect(parsed?.normalizedUrl).toBe(`https://www.youtube.com/channel/${id}`);
  });

  it('parses full YouTube channel URLs', () => {
    const parsed = parseChannelInput('https://www.youtube.com/@zerobloat/videos');
    expect(parsed?.kind).toBe('handle');
    expect(parsed?.handle).toBe('@zerobloat');
    expect(parsed?.normalizedUrl).toBe('https://www.youtube.com/@zerobloat');
  });

  it('extracts video IDs from watch, youtu.be, and shorts links', () => {
    expect(extractVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('not a video')).toBeNull();
  });
});
