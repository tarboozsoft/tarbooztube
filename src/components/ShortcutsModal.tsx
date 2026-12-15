import { X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  ['Space / K', 'Play or Pause video'],
  ['J / ArrowLeft', 'Rewind 10s / 5s'],
  ['L / ArrowRight', 'Forward 10s / 5s'],
  ['ArrowUp / ArrowDown', 'Volume up / down'],
  ['M', 'Mute / Unmute'],
  ['T', 'Toggle Theater mode'],
  ['F', 'Toggle Fullscreen'],
  ['?', 'Toggle this help dialog'],
];

export function ShortcutsModal({ open, onClose }: Props) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Player Keyboard Shortcuts</h3>
          <button className="btn btn-icon" onClick={onClose} aria-label="Close shortcuts">
            <X size={16} />
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {SHORTCUTS.map(([keys, desc]) => (
            <div
              key={keys}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '6px 0',
                borderBottom: '1px solid var(--border)',
                fontSize: '0.88rem',
              }}
            >
              <kbd
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  padding: '2px 8px',
                  fontSize: '0.8rem',
                }}
              >
                {keys}
              </kbd>
              <span style={{ color: 'var(--text-muted)' }}>{desc}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
