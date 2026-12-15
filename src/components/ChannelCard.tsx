import { ExternalLink, UserMinus, UserPlus } from 'lucide-react';
import { ChannelInfo, ChannelSubscription } from '../types/models';

interface Props {
  channel: ChannelInfo | ChannelSubscription;
  isSubscribed: boolean;
  onToggleSubscribe: () => void;
  onSelect?: () => void;
}

export function ChannelCard({ channel, isSubscribed, onToggleSubscribe, onSelect }: Props) {
  const initial = (channel.name || '?').slice(0, 1).toUpperCase();
  return (
    <div className="channel-card">
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, cursor: onSelect ? 'pointer' : 'default' }}
        onClick={onSelect}
      >
        <div className="channel-avatar">{initial}</div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: '0.95rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {channel.name}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {[channel.handle, channel.subscriberText].filter(Boolean).join(' • ') || channel.channelId}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {channel.url && (
          <a
            href={channel.url}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm btn-icon"
            title="Open channel on YouTube"
          >
            <ExternalLink size={14} />
          </a>
        )}
        <button
          className={`btn btn-sm ${isSubscribed ? 'btn-danger' : 'btn-primary'}`}
          onClick={onToggleSubscribe}
        >
          {isSubscribed ? (
            <>
              <UserMinus size={14} /> Unsubscribe
            </>
          ) : (
            <>
              <UserPlus size={14} /> Subscribe
            </>
          )}
        </button>
      </div>
    </div>
  );
}
