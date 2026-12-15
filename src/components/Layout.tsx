import React, { useState } from 'react';
import { Bookmark, Rss, Search, Settings, Users } from 'lucide-react';
import { ExtractorMode, NavTab } from '../types/models';

interface Props {
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  onQuickSearch: (query: string) => void;
  subscriptionCount: number;
  savedCount: number;
  extractorMode: ExtractorMode;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.FC<{ size?: number }> }[] = [
  { id: 'feed', label: 'Feed', icon: Rss },
  { id: 'subscriptions', label: 'Subscriptions', icon: Users },
  { id: 'saved', label: 'Saved', icon: Bookmark },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Layout({
  activeTab,
  onNavigate,
  onQuickSearch,
  subscriptionCount,
  savedCount,
  extractorMode,
  children,
}: Props) {
  const [quickQuery, setQuickQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickQuery.trim()) return;
    onQuickSearch(quickQuery.trim());
  };

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Main navigation">
        <div className="brand">
          <img className="brand-logo" src="/tarbooztube.svg" alt="TarboozTube" />
          <div className="brand-text">
            <span className="brand-name">TarboozTube</span>
            <span className="brand-tag">Local-first • Account-free</span>
          </div>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${activeTab === id ? 'active' : ''}`}
              onClick={() => onNavigate(id)}
            >
              <Icon size={18} />
              <span style={{ flex: 1 }}>{label}</span>
              {id === 'subscriptions' && subscriptionCount > 0 && (
                <span style={{ fontSize: '0.74rem', opacity: 0.75 }}>{subscriptionCount}</span>
              )}
              {id === 'saved' && savedCount > 0 && (
                <span style={{ fontSize: '0.74rem', opacity: 0.75 }}>{savedCount}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div>
            Backend: <strong style={{ color: 'var(--text)' }}>{extractorMode}</strong>
          </div>
          <div>No login • No tracking • No likes</div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <form className="topbar-search" onSubmit={handleSubmit}>
            <input
              className="input input-full"
              type="search"
              placeholder="Search videos, channels, or paste YouTube URL..."
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
            />
            <button className="btn btn-primary" type="submit">
              <Search size={15} /> Search
            </button>
          </form>
        </header>

        <main className="page-scroll">{children}</main>
      </div>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`mobile-nav-btn ${activeTab === id ? 'active' : ''}`}
            onClick={() => onNavigate(id)}
          >
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
