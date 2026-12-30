import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type { GeminiSettings, Philosopher } from '../types';
import { listGeminiModels, type GeminiModelInfo } from '../services/gemini';

interface SettingsModalProps {
  settings: GeminiSettings;
  hasLocalKey: boolean;
  philosophers: Philosopher[];
  onSaveSettings: (next: GeminiSettings) => void;
  onImportData: (data: Philosopher[]) => void;
  onResetSampleData: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  hasLocalKey,
  philosophers,
  onSaveSettings,
  onImportData,
  onResetSampleData,
  onClose,
}) => {
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [model, setModel] = useState(settings.model || 'auto');
  const [models, setModels] = useState<GeminiModelInfo[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'info' | 'success' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleLoadModels = async () => {
    setLoadingModels(true);
    setStatusMsg(null);
    try {
      const list = await listGeminiModels(apiKey, hasLocalKey);
      setModels(list);
      setStatusMsg({
        kind: 'success',
        text: `Loaded ${list.length} available Gemini models from your account.`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to list models.',
      });
    } finally {
      setLoadingModels(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(philosophers, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'philosophers-chronological-table.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        throw new Error('JSON file must contain an array of philosophers.');
      }
      onImportData(parsed as Philosopher[]);
      setStatusMsg({ kind: 'success', text: `Imported ${parsed.length} thinkers into localStorage.` });
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to parse JSON file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const totalWorks = philosophers.reduce((acc, p) => acc + p.works.length, 0);
  const totalLinks = philosophers.reduce((acc, p) => acc + p.inheritances.length, 0);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Settings and Data"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title">
            <KeyRound size={18} />
            Settings & Data
          </h3>
          <button type="button" className="btn btn-sm btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {hasLocalKey && (
            <div className="alert-box success">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                Local Gemini API key detected from <code>secrets.txt</code> in dev mode.
                You can leave the API key field blank below or enter an override key.
              </div>
            </div>
          )}

          {statusMsg && <div className={`alert-box ${statusMsg.kind}`}>{statusMsg.text}</div>}

          <div className="form-field">
            <label className="form-label">Gemini API Key (stored in browser localStorage)</label>
            <input
              type="password"
              className="form-input"
              placeholder={hasLocalKey ? 'Using secrets.txt by default (optional override)' : 'Paste Gemini API key (AQ.... or AIza...)'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <span className="form-hint">
              Used for fetching structured philosopher profiles directly from the Gemini REST API.
            </span>
          </div>

          <div className="form-field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <label className="form-label">Gemini Model</label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleLoadModels}
                disabled={loadingModels || (!apiKey.trim() && !hasLocalKey)}
              >
                {loadingModels ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
                Test Key & Load Models
              </button>
            </div>
            <select
              className="form-select"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              <option value="auto">Auto (best available Flash model)</option>
              <option value="gemini-3.5-flash">Gemini 3.5 Flash (gemini-3.5-flash)</option>
              <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (gemini-3.5-flash-lite)</option>
              <option value="gemini-3-flash">Gemini 3 Flash (gemini-3-flash)</option>
              <option value="gemini-helium">Gemini Helium (gemini-helium)</option>
              {models
                .filter(
                  (m) =>
                    !['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash', 'gemini-helium'].includes(
                      m.id
                    )
                )
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.id})
                  </option>
                ))}
              {model !== 'auto' &&
                !['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash', 'gemini-helium'].includes(
                  model
                ) &&
                !models.some((m) => m.id === model) && <option value={model}>{model}</option>}
            </select>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '4px 0' }} />

          <div className="preview-card">
            <div className="form-label">Local Storage Dataset</div>
            <div className="form-hint">
              Currently storing <strong>{philosophers.length}</strong> thinkers,{' '}
              <strong>{totalWorks}</strong> works, and <strong>{totalLinks}</strong> inheritance links
              in <code>localStorage</code>.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={handleExport}>
                <Download size={13} />
                Export JSON
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={handleImportFile}
              />
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  if (
                    window.confirm(
                      'Reset all data in localStorage back to the built-in sample dataset?'
                    )
                  ) {
                    onResetSampleData();
                    setStatusMsg({ kind: 'success', text: 'Restored sample dataset.' });
                  }
                }}
              >
                <RotateCcw size={13} />
                Reset Sample Data
              </button>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onSaveSettings({ apiKey: apiKey.trim(), model });
              onClose();
            }}
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
