import React, { useEffect, useState } from 'react';
import { Activity, Download, RefreshCw, Trash2, Upload } from 'lucide-react';
import { extractorService, formatExtractorError } from '../services/extractor';
import { isTauriRuntime } from '../services/tauriBridge';
import {
  AppSettings,
  CacheStats,
  ExtractorHealth,
  ExtractorMode,
  ImportMode,
  ThemeMode,
} from '../types/models';

interface Props {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onExport: () => Promise<void>;
  onImport: (raw: string, mode: ImportMode) => Promise<void>;
  notify: (msg: string, kind?: 'info' | 'error') => void;
}

export function SettingsPage({
  settings,
  onSaveSettings,
  onClearHistory,
  onExport,
  onImport,
  notify,
}: Props) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [health, setHealth] = useState<ExtractorHealth | null>(null);
  const [checking, setChecking] = useState(false);
  const [updatingYtDlp, setUpdatingYtDlp] = useState(false);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const refreshDiagnostics = async () => {
    setChecking(true);
    try {
      const [h, stats] = await Promise.all([
        extractorService.checkHealth(draft),
        extractorService.getCacheStats(),
      ]);
      setHealth(h);
      setCacheStats(stats);
    } catch (err) {
      notify(formatExtractorError(err).message, 'error');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void refreshDiagnostics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async () => {
    await onSaveSettings(draft);
    await refreshDiagnostics();
    notify('Settings saved locally');
  };

  const handleUpdateYtDlp = async () => {
    setUpdatingYtDlp(true);
    try {
      const res = await extractorService.updateYtDlp();
      notify(res.output || (res.updated ? 'yt-dlp updated' : 'yt-dlp check finished'), res.updated ? 'info' : 'error');
      await refreshDiagnostics();
    } catch (err) {
      notify(formatExtractorError(err).message, 'error');
    } finally {
      setUpdatingYtDlp(false);
    }
  };

  const handleClearCache = async () => {
    await extractorService.clearCache();
    setCacheStats({ entryCount: 0, validCount: 0 });
    notify('Local metadata cache cleared');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    await onImport(text, importMode);
    e.target.value = '';
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Configure extraction backends, privacy defaults, caching, and local data backup
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleSave}>
          Save Settings
        </button>
      </div>

      <div className="settings-grid">
        <section className="card-panel">
          <h3 style={{ marginTop: 0 }}>Extractor & Platform Backend</h3>

          <div className="field">
            <label className="field-label">Extractor Mode</label>
            <select
              className="select"
              value={draft.extractorMode}
              onChange={(e) => setDraft({ ...draft, extractorMode: e.target.value as ExtractorMode })}
            >
              <option value="auto">Auto (Desktop yt-dlp / Mobile Companion)</option>
              <option value="ytDlp">Desktop yt-dlp Subprocess</option>
              <option value="companion">Self-Hosted Companion Endpoint</option>
              <option value="sample">Sample / Offline Demo Mode</option>
            </select>
            <span className="field-hint">
              Mobile sandboxes (iOS/Android) use Companion Endpoint or Sample Mode since child CLI binaries cannot be spawned.
            </span>
          </div>

          <div className="field">
            <label className="field-label">yt-dlp Binary Path (Desktop)</label>
            <input
              className="input"
              value={draft.ytDlpPath}
              onChange={(e) => setDraft({ ...draft, ytDlpPath: e.target.value })}
              placeholder="yt-dlp"
            />
          </div>

          <div className="field">
            <label className="field-label">JS Runtime (--js-runtimes, optional)</label>
            <input
              className="input"
              value={draft.jsRuntime}
              onChange={(e) => setDraft({ ...draft, jsRuntime: e.target.value })}
              placeholder="e.g. deno or node (auto-detected if blank)"
            />
          </div>

          <div className="field">
            <label className="field-label">Companion Server URL (Mobile / Remote)</label>
            <input
              className="input"
              value={draft.companionUrl}
              onChange={(e) => setDraft({ ...draft, companionUrl: e.target.value })}
              placeholder="http://192.168.1.50:8787"
            />
          </div>

          <div className="field">
            <label className="field-label">Companion Bearer Token (Optional)</label>
            <input
              className="input"
              type="password"
              value={draft.companionToken}
              onChange={(e) => setDraft({ ...draft, companionToken: e.target.value })}
              placeholder="Optional secret token"
            />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-sm" onClick={refreshDiagnostics} disabled={checking}>
              <Activity size={14} /> {checking ? 'Checking...' : 'Check Extractor Health'}
            </button>
            {isTauriRuntime() && (
              <button className="btn btn-sm" onClick={handleUpdateYtDlp} disabled={updatingYtDlp}>
                <RefreshCw size={14} /> {updatingYtDlp ? 'Updating...' : 'Update yt-dlp'}
              </button>
            )}
          </div>

          {health && (
            <div
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 10,
                background: 'var(--bg)',
                border: `1px solid ${health.available ? 'var(--green)' : 'var(--warning)'}`,
                fontSize: '0.82rem',
              }}
            >
              <div>
                <strong>Status:</strong> {health.available ? 'Ready' : 'Needs Setup'} ({health.activeBackend} on {health.platform})
              </div>
              <div style={{ marginTop: 4 }}>{health.message}</div>
              {health.ytDlpVersion && <div>yt-dlp version: {health.ytDlpVersion}</div>}
              {health.jsRuntimeDetected && <div>JS runtime: {health.jsRuntimeDetected}</div>}
              {health.warnings.map((w, i) => (
                <div key={i} style={{ color: 'var(--warning)', marginTop: 4 }}>
                  Warning: {w}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card-panel">
          <h3 style={{ marginTop: 0 }}>Privacy, Cache & Playback</h3>

          <div className="toggle-row">
            <div>
              <div className="field-label">Local Watch History</div>
              <div className="field-hint">Off by default. Stored strictly on-device when enabled.</div>
            </div>
            <input
              type="checkbox"
              checked={draft.historyEnabled}
              onChange={(e) => setDraft({ ...draft, historyEnabled: e.target.checked })}
            />
          </div>

          <div style={{ paddingTop: 10, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
            <button className="btn btn-sm btn-danger" onClick={onClearHistory}>
              <Trash2 size={14} /> Clear Watch History
            </button>
          </div>

          <div className="field" style={{ marginTop: 12 }}>
            <label className="field-label">Metadata Cache TTL (minutes)</label>
            <input
              className="input"
              type="number"
              min={1}
              max={120}
              value={draft.cacheTtlMinutes}
              onChange={(e) =>
                setDraft({ ...draft, cacheTtlMinutes: Math.max(1, Number(e.target.value) || 15) })
              }
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
              <span className="field-hint">
                Cached entries: {cacheStats?.validCount ?? 0}
              </span>
              <button className="btn btn-sm" onClick={handleClearCache}>
                Clear Cache
              </button>
            </div>
          </div>

          <div className="field">
            <label className="field-label">Default Quality</label>
            <select
              className="select"
              value={draft.defaultQuality}
              onChange={(e) => setDraft({ ...draft, defaultQuality: e.target.value })}
            >
              <option value="1080p">1080p</option>
              <option value="720p">720p</option>
              <option value="480p">480p</option>
              <option value="360p">360p</option>
              <option value="Audio only">Audio only</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label">Default Playback Speed</label>
            <select
              className="select"
              value={draft.defaultPlaybackSpeed}
              onChange={(e) => setDraft({ ...draft, defaultPlaybackSpeed: e.target.value })}
            >
              <option value="0.75">0.75x</option>
              <option value="1">1x (Normal)</option>
              <option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option>
              <option value="2">2x</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label">Theme</label>
            <select
              className="select"
              value={draft.theme}
              onChange={(e) => setDraft({ ...draft, theme: e.target.value as ThemeMode })}
            >
              <option value="dark">Tarbooz Dark</option>
              <option value="amoled">AMOLED Black</option>
              <option value="light">Light</option>
            </select>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 12 }}>
            <div className="field-label" style={{ marginBottom: 8 }}>
              Backup & Portability (No Account Required)
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="btn btn-sm" onClick={onExport}>
                <Download size={14} /> Export Backup JSON
              </button>
              <select
                className="select"
                style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as ImportMode)}
              >
                <option value="merge">Merge Import</option>
                <option value="replace">Replace Store</option>
              </select>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Import JSON / OPML
                <input
                  type="file"
                  accept=".json,.opml,.xml"
                  style={{ display: 'none' }}
                  onChange={handleImportFile}
                />
              </label>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
