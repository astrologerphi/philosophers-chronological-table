import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FetchedPhilosopherResult,
  GeminiSettings,
  Gender,
  Inheritance,
  Philosopher,
  Work,
} from '../types';
import { fetchPhilosopherFromGemini } from '../services/gemini';
import { createId, formatLifespan, formatYear, normalizeName, parseYearInput } from '../utils/dates';

interface PhilosopherModalProps {
  mode: 'add' | 'edit';
  initialPhilosopher?: Philosopher | null;
  prefillFetchName?: string;
  allPhilosophers: Philosopher[];
  geminiSettings: GeminiSettings;
  hasLocalKey: boolean;
  onClose: () => void;
  onSaveManual: (philosopher: Philosopher) => void;
  onCommitFetched: (fetched: FetchedPhilosopherResult, includeLevel1Stubs: boolean) => void;
  onOpenSettings: () => void;
}

interface EditableWorkRow {
  id: string;
  yearText: string;
  title: string;
}

interface EditableInhRow {
  id: string;
  fromId: string | null;
  fromName: string;
  description: string;
}

function formatYearForInput(year: number | null, approx?: boolean): string {
  if (year === null) return '';
  if (year < 0) return `${approx ? 'c. ' : ''}${Math.abs(year)} BCE`;
  return `${approx ? 'c. ' : ''}${year}`;
}

export const PhilosopherModal: React.FC<PhilosopherModalProps> = ({
  mode,
  initialPhilosopher,
  prefillFetchName,
  allPhilosophers,
  geminiSettings,
  hasLocalKey,
  onClose,
  onSaveManual,
  onCommitFetched,
  onOpenSettings,
}) => {
  const [activeTab, setActiveTab] = useState<'gemini' | 'manual'>(
    mode === 'edit' ? 'manual' : 'gemini'
  );

  // Gemini fetch state
  const [fetchQuery, setFetchQuery] = useState(prefillFetchName || '');
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchedData, setFetchedData] = useState<FetchedPhilosopherResult | null>(null);
  const [modelUsed, setModelUsed] = useState<string>('');
  const [includeLevel1Stubs, setIncludeLevel1Stubs] = useState(true);

  // Manual form state
  const [name, setName] = useState(initialPhilosopher?.name ?? '');
  const [liveFromText, setLiveFromText] = useState(
    initialPhilosopher ? formatYearForInput(initialPhilosopher.liveFrom, initialPhilosopher.liveFromApprox) : ''
  );
  const [liveUntilText, setLiveUntilText] = useState(
    initialPhilosopher ? formatYearForInput(initialPhilosopher.liveUntil, initialPhilosopher.liveUntilApprox) : ''
  );
  const [isLiving, setIsLiving] = useState(initialPhilosopher ? initialPhilosopher.liveUntil === null : false);
  const [liveFromApprox, setLiveFromApprox] = useState(Boolean(initialPhilosopher?.liveFromApprox));
  const [liveUntilApprox, setLiveUntilApprox] = useState(Boolean(initialPhilosopher?.liveUntilApprox));
  const [gender, setGender] = useState<Gender>(initialPhilosopher?.gender ?? 'unknown');
  const [works, setWorks] = useState<EditableWorkRow[]>(
    (initialPhilosopher?.works ?? []).map((w) => ({
      id: w.id,
      yearText: formatYearForInput(w.year, w.approximate),
      title: w.title,
    }))
  );
  const [inheritances, setInheritances] = useState<EditableInhRow[]>(
    (initialPhilosopher?.inheritances ?? []).map((i) => ({ ...i }))
  );
  const [manualError, setManualError] = useState<string | null>(null);

  const existingByNormalizedName = useMemo(() => {
    const map = new Map<string, Philosopher>();
    for (const p of allPhilosophers) {
      map.set(normalizeName(p.name), p);
    }
    return map;
  }, [allPhilosophers]);

  const hasApiKeyConfigured = Boolean(geminiSettings.apiKey.trim() || hasLocalKey);

  useEffect(() => {
    if (prefillFetchName && mode === 'add') {
      setActiveTab('gemini');
      setFetchQuery(prefillFetchName);
    }
  }, [prefillFetchName, mode]);

  const runGeminiFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fetchQuery.trim();
    if (!trimmed) return;

    setIsFetching(true);
    setFetchError(null);
    setFetchedData(null);

    try {
      const { result, modelUsed: used } = await fetchPhilosopherFromGemini(
        trimmed,
        allPhilosophers.map((p) => p.name),
        geminiSettings,
        hasLocalKey
      );
      setFetchedData(result);
      setModelUsed(used);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch from Gemini API.');
    } finally {
      setIsFetching(false);
    }
  };

  const loadFetchedIntoManual = () => {
    if (!fetchedData) return;
    setName(fetchedData.name);
    setLiveFromText(formatYearForInput(fetchedData.liveFrom, fetchedData.liveFromApprox));
    setLiveUntilText(formatYearForInput(fetchedData.liveUntil, fetchedData.liveUntilApprox));
    setIsLiving(fetchedData.liveUntil === null);
    setLiveFromApprox(Boolean(fetchedData.liveFromApprox));
    setLiveUntilApprox(Boolean(fetchedData.liveUntilApprox));
    setGender(fetchedData.gender);
    setWorks(
      fetchedData.works.map((w) => ({
        id: createId('work'),
        yearText: formatYearForInput(w.year, w.approximate),
        title: w.title,
      }))
    );
    setInheritances(
      fetchedData.inheritances.map((inh) => {
        const matched = existingByNormalizedName.get(normalizeName(inh.name));
        return {
          id: createId('inh'),
          fromId: matched ? matched.id : null,
          fromName: matched ? matched.name : inh.name,
          description: inh.inheritanceDescription,
        };
      })
    );
    setActiveTab('manual');
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setManualError('Please enter a name.');
      return;
    }

    const parsedFrom = parseYearInput(liveFromText);
    if (parsedFrom.year === null) {
      setManualError('Please enter a valid start year (e.g., 1643, -470, or 470 BCE).');
      return;
    }

    let finalUntil: number | null = null;
    let finalUntilApprox = liveUntilApprox;
    if (!isLiving) {
      const parsedUntil = parseYearInput(liveUntilText);
      if (parsedUntil.year === null) {
        setManualError('Please enter a valid end year, or check "Still living / ongoing".');
        return;
      }
      if (parsedUntil.year < parsedFrom.year) {
        setManualError('End year cannot be earlier than start year.');
        return;
      }
      finalUntil = parsedUntil.year;
      finalUntilApprox = liveUntilApprox || parsedUntil.approx;
    }

    const sanitizedWorks: Work[] = [];
    for (const row of works) {
      const title = row.title.trim();
      if (!title && !row.yearText.trim()) continue;
      const parsedW = parseYearInput(row.yearText);
      if (parsedW.year === null || !title) {
        setManualError('Each work needs both a valid year and a title.');
        return;
      }
      sanitizedWorks.push({
        id: row.id || createId('work'),
        year: parsedW.year,
        title,
        approximate: parsedW.approx,
      });
    }
    sanitizedWorks.sort((a, b) => a.year - b.year);

    const sanitizedInheritances: Inheritance[] = inheritances
      .filter((i) => i.fromName.trim())
      .map((i) => {
        const matched = i.fromId
          ? allPhilosophers.find((p) => p.id === i.fromId)
          : existingByNormalizedName.get(normalizeName(i.fromName));
        return {
          id: i.id || createId('inh'),
          fromId: matched ? matched.id : null,
          fromName: matched ? matched.name : i.fromName.trim(),
          description: i.description.trim(),
        };
      });

    const saved: Philosopher = {
      id: initialPhilosopher?.id ?? createId('phil'),
      name: trimmedName,
      liveFrom: parsedFrom.year,
      liveUntil: finalUntil,
      liveFromApprox: liveFromApprox || parsedFrom.approx,
      liveUntilApprox: isLiving ? false : finalUntilApprox,
      gender,
      works: sanitizedWorks,
      inheritances: sanitizedInheritances,
    };

    onSaveManual(saved);
  };

  const candidateInfluencers = useMemo(
    () =>
      allPhilosophers
        .filter((p) => p.id !== initialPhilosopher?.id)
        .sort((a, b) => a.liveFrom - b.liveFrom),
    [allPhilosophers, initialPhilosopher?.id]
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'edit' ? `Edit ${initialPhilosopher?.name}` : 'Add Thinker to Timeline'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title">
            {mode === 'edit' ? (
              <>
                <Pencil size={18} />
                Edit {initialPhilosopher?.name}
              </>
            ) : (
              <>
                <Sparkles size={18} />
                Add Thinker to Timeline
              </>
            )}
          </h3>
          <button type="button" className="btn btn-sm btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {mode === 'add' && (
            <div className="tabs-bar">
              <button
                type="button"
                className={`tab-btn ${activeTab === 'gemini' ? 'active' : ''}`}
                onClick={() => setActiveTab('gemini')}
              >
                <Sparkles size={14} />
                Fetch with Gemini API
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'manual' ? 'active' : ''}`}
                onClick={() => setActiveTab('manual')}
              >
                <Pencil size={14} />
                Manual Entry
              </button>
            </div>
          )}

          {activeTab === 'gemini' && mode === 'add' ? (
            <>
              {!hasApiKeyConfigured ? (
                <div className="alert-box error">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    No Gemini API key detected. Configure one in Settings (or place it in{' '}
                    <code>secrets.txt</code> in local dev).{' '}
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ marginLeft: 6 }}
                      onClick={onOpenSettings}
                    >
                      <Settings size={12} />
                      Open Settings
                    </button>
                  </div>
                </div>
              ) : (
                <div className="alert-box info">
                  <Sparkles size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    Enter any philosopher, scientist, writer, mathematician, or thinker. Gemini fetches
                    structured lifespan, gender, major works, and{' '}
                    <strong>level-1 inheritances only</strong> (non-recursive).
                  </div>
                </div>
              )}

              <form onSubmit={runGeminiFetch} style={{ display: 'flex', gap: 8 }}>
                <input
                  className="form-input"
                  placeholder="e.g. Charles Darwin, Rosalind Franklin, Nagarjuna, Karl Popper..."
                  value={fetchQuery}
                  onChange={(e) => setFetchQuery(e.target.value)}
                  autoFocus
                />
                <button
                  type="submit"
                  className="btn btn-gemini"
                  disabled={isFetching || !fetchQuery.trim() || !hasApiKeyConfigured}
                >
                  {isFetching ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
                  {isFetching ? 'Fetching...' : 'Fetch'}
                </button>
              </form>

              {fetchError && (
                <div className="alert-box error">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>{fetchError}</div>
                </div>
              )}

              {fetchedData && (
                <div className="preview-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontFamily: 'var(--font-serif)', fontSize: 20, fontWeight: 700 }}>
                        {fetchedData.name}
                      </div>
                      <div className="form-hint tabular-nums">
                        {formatLifespan(fetchedData)} · Gender:{' '}
                        <span className={`gender-badge ${fetchedData.gender}`} style={{ padding: '1px 7px' }}>
                          <span className={`dot ${fetchedData.gender}`} />
                          {fetchedData.gender}
                        </span>
                      </div>
                    </div>
                    <span className="form-hint">via {modelUsed}</span>
                  </div>

                  <div>
                    <div className="form-label" style={{ marginBottom: 6 }}>
                      Major Works ({fetchedData.works.length})
                    </div>
                    {fetchedData.works.length === 0 ? (
                      <div className="form-hint">No works returned.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {fetchedData.works.map((w, idx) => (
                          <div key={idx} style={{ fontSize: 13 }}>
                            <strong className="tabular-nums">{formatYear(w.year, w.approximate)}</strong> —{' '}
                            <em>{w.title}</em>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="form-label" style={{ marginBottom: 6 }}>
                      Level-1 Inheritances ({fetchedData.inheritances.length}) — editable before saving
                    </div>
                    {fetchedData.inheritances.length === 0 ? (
                      <div className="form-hint">No inheritances returned.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {fetchedData.inheritances.map((inh, idx) => {
                          const existing = existingByNormalizedName.get(normalizeName(inh.name));
                          return (
                            <div
                              key={idx}
                              style={{
                                background: '#ffffff',
                                border: '1px solid var(--border-subtle)',
                                borderLeft: '3px solid var(--inh-incoming)',
                                borderRadius: 8,
                                padding: '8px 10px',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  marginBottom: 4,
                                }}
                              >
                                <strong style={{ fontFamily: 'var(--font-serif)', fontSize: 15 }}>
                                  {inh.name}{' '}
                                  <span className="form-hint tabular-nums" style={{ fontFamily: 'var(--font-sans)' }}>
                                    ({formatLifespan(inh)})
                                  </span>
                                </strong>
                                <span
                                  className="zoom-badge"
                                  style={{
                                    background: existing ? '#dcfce7' : '#fef3c7',
                                    color: existing ? '#166534' : '#92400e',
                                  }}
                                >
                                  {existing ? 'Already in table' : 'New level-1 entry'}
                                </span>
                              </div>
                              <textarea
                                className="form-textarea"
                                rows={2}
                                style={{ fontSize: 12.5, padding: '6px 8px' }}
                                value={inh.inheritanceDescription}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setFetchedData((prev) => {
                                    if (!prev) return prev;
                                    const nextInh = [...prev.inheritances];
                                    nextInh[idx] = { ...nextInh[idx], inheritanceDescription: nextVal };
                                    return { ...prev, inheritances: nextInh };
                                  });
                                }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {fetchedData.inheritances.some(
                    (i) => !existingByNormalizedName.has(normalizeName(i.name))
                  ) && (
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={includeLevel1Stubs}
                        onChange={(e) => setIncludeLevel1Stubs(e.target.checked)}
                      />
                      Also add missing level-1 influencers to timeline (strictly non-recursive, without their own inheritances)
                    </label>
                  )}
                </div>
              )}
            </>
          ) : (
            <form id="manual-phil-form" onSubmit={handleManualSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {manualError && (
                <div className="alert-box error">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>{manualError}</div>
                </div>
              )}

              <div className="form-grid">
                <div className="form-field full">
                  <label className="form-label">Name</label>
                  <input
                    className="form-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Galileo Galilei"
                    required
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">Live From (use negative or BCE)</label>
                  <input
                    className="form-input"
                    value={liveFromText}
                    onChange={(e) => setLiveFromText(e.target.value)}
                    placeholder="e.g. 1564 or 470 BCE"
                    required
                  />
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={liveFromApprox}
                      onChange={(e) => setLiveFromApprox(e.target.checked)}
                    />
                    Approximate date (c.)
                  </label>
                </div>

                <div className="form-field">
                  <label className="form-label">Live Until</label>
                  <input
                    className="form-input"
                    value={isLiving ? 'present' : liveUntilText}
                    onChange={(e) => setLiveUntilText(e.target.value)}
                    placeholder="e.g. 1642 or 399 BCE"
                    disabled={isLiving}
                    required={!isLiving}
                  />
                  <div style={{ display: 'flex', gap: 12 }}>
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={isLiving}
                        onChange={(e) => setIsLiving(e.target.checked)}
                      />
                      Living / ongoing
                    </label>
                    {!isLiving && (
                      <label className="inline-check">
                        <input
                          type="checkbox"
                          checked={liveUntilApprox}
                          onChange={(e) => setLiveUntilApprox(e.target.checked)}
                        />
                        Approx. (c.)
                      </label>
                    )}
                  </div>
                </div>

                <div className="form-field full">
                  <label className="form-label">Gender (timeline bar color)</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['male', 'female', 'unknown'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        className={`btn btn-sm ${gender === g ? 'btn-primary' : ''}`}
                        onClick={() => setGender(g)}
                      >
                        <span className={`dot ${g}`} />
                        {g === 'male' ? 'Male (Blue)' : g === 'female' ? 'Female (Pink)' : 'Unknown/Other (Grey)'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Works Editor */}
              <div>
                <div className="section-header" style={{ marginBottom: 6 }}>
                  <span className="form-label">Works (Year & Title)</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setWorks((prev) => [...prev, { id: createId('work'), yearText: '', title: '' }])
                    }
                  >
                    <Plus size={13} />
                    Add Work
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {works.map((w, idx) => (
                    <div key={w.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input
                        className="form-input"
                        style={{ width: 120 }}
                        placeholder="Year"
                        value={w.yearText}
                        onChange={(e) => {
                          const next = [...works];
                          next[idx] = { ...next[idx], yearText: e.target.value };
                          setWorks(next);
                        }}
                      />
                      <input
                        className="form-input"
                        style={{ flex: 1 }}
                        placeholder="Work title"
                        value={w.title}
                        onChange={(e) => {
                          const next = [...works];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setWorks(next);
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-icon"
                        onClick={() => setWorks((prev) => prev.filter((_, i) => i !== idx))}
                        title="Remove work"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  {works.length === 0 && (
                    <div className="form-hint">No works added yet. Click &ldquo;Add Work&rdquo; to include publications or achievements.</div>
                  )}
                </div>
              </div>

              {/* Inheritances Editor */}
              <div>
                <div className="section-header" style={{ marginBottom: 6 }}>
                  <span className="form-label">Inheritances (Influenced By)</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setInheritances((prev) => [
                        ...prev,
                        { id: createId('inh'), fromId: null, fromName: '', description: '' },
                      ])
                    }
                  >
                    <Plus size={13} />
                    Add Inheritance
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {inheritances.map((inh, idx) => (
                    <div
                      key={inh.id}
                      style={{
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 8,
                        padding: 10,
                        background: 'var(--bg-page)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select
                          className="form-select"
                          style={{ flex: 1 }}
                          value={inh.fromId ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            const chosen = candidateInfluencers.find((c) => c.id === val);
                            const next = [...inheritances];
                            next[idx] = {
                              ...next[idx],
                              fromId: chosen ? chosen.id : null,
                              fromName: chosen ? chosen.name : next[idx].fromName,
                            };
                            setInheritances(next);
                          }}
                        >
                          <option value="">Custom name...</option>
                          {candidateInfluencers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({formatLifespan(c)})
                            </option>
                          ))}
                        </select>
                        {!inh.fromId && (
                          <input
                            className="form-input"
                            style={{ flex: 1 }}
                            placeholder="Influencer name"
                            value={inh.fromName}
                            onChange={(e) => {
                              const next = [...inheritances];
                              next[idx] = { ...next[idx], fromName: e.target.value };
                              setInheritances(next);
                            }}
                          />
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() => setInheritances((prev) => prev.filter((_, i) => i !== idx))}
                          title="Remove inheritance"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <textarea
                        className="form-textarea"
                        rows={2}
                        placeholder="How did this thinker inspire or shape their ideas?"
                        value={inh.description}
                        onChange={(e) => {
                          const next = [...inheritances];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setInheritances(next);
                        }}
                      />
                    </div>
                  ))}
                  {inheritances.length === 0 && (
                    <div className="form-hint">No inheritances added yet.</div>
                  )}
                </div>
              </div>
            </form>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          {activeTab === 'gemini' && mode === 'add' ? (
            fetchedData && (
              <>
                <button type="button" className="btn" onClick={loadFetchedIntoManual}>
                  <Pencil size={14} />
                  Fine-tune Manually
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onCommitFetched(fetchedData, includeLevel1Stubs)}
                >
                  <CheckCircle2 size={15} />
                  Add to Timeline
                </button>
              </>
            )
          ) : (
            <button type="submit" form="manual-phil-form" className="btn btn-primary">
              <CheckCircle2 size={15} />
              {mode === 'edit' ? 'Save Changes' : 'Add Philosopher'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
