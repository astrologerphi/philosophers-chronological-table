import React, { useEffect, useMemo, useState } from 'react';
import { BookMarked, Plus, Search, Settings, Sparkles, X } from 'lucide-react';
import type {
  FetchedPhilosopherResult,
  GeminiSettings,
  Gender,
  Inheritance,
  Philosopher,
} from './types';
import {
  loadGeminiSettings,
  loadPhilosophers,
  resetPhilosophers,
  saveGeminiSettings,
  savePhilosophers,
} from './utils/storage';
import { checkLocalGeminiStatus } from './services/gemini';
import { createId, formatLifespan, normalizeName } from './utils/dates';
import { TimelineCanvas } from './components/TimelineCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { PhilosopherModal } from './components/PhilosopherModal';
import { SettingsModal } from './components/SettingsModal';

export const App: React.FC = () => {
  const [philosophers, setPhilosophers] = useState<Philosopher[]>(() => loadPhilosophers());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoomedLineageId, setZoomedLineageId] = useState<string | null>(null);
  const [genderFilter, setGenderFilter] = useState<Gender | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const [geminiSettings, setGeminiSettings] = useState<GeminiSettings>(() => loadGeminiSettings());
  const [hasLocalKey, setHasLocalKey] = useState(false);

  const [modalState, setModalState] = useState<
    | { open: false }
    | { open: true; mode: 'add'; prefillFetchName?: string }
    | { open: true; mode: 'edit'; philosopher: Philosopher }
  >({ open: false });

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{
    philosopherId: string;
    targetYear?: number;
    zoomToWorks?: boolean;
    nonce: number;
  } | null>(null);

  // Persist dataset to localStorage on every change
  useEffect(() => {
    savePhilosophers(philosophers);
  }, [philosophers]);

  // Detect local secrets.txt via Vite dev proxy
  useEffect(() => {
    checkLocalGeminiStatus().then(setHasLocalKey);
  }, []);

  const filteredPhilosophers = useMemo(() => {
    const byGender =
      genderFilter === 'all' ? philosophers : philosophers.filter((p) => p.gender === genderFilter);

    if (!zoomedLineageId) return byGender;

    const target = philosophers.find((p) => p.id === zoomedLineageId);
    if (!target) return byGender;

    const linkedIds = new Set<string>([zoomedLineageId]);
    for (const inh of target.inheritances) {
      if (inh.fromId) linkedIds.add(inh.fromId);
    }
    for (const p of philosophers) {
      if (p.inheritances.some((inh) => inh.fromId === zoomedLineageId)) {
        linkedIds.add(p.id);
      }
    }

    return byGender.filter((p) => linkedIds.has(p.id));
  }, [genderFilter, philosophers, zoomedLineageId]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return philosophers
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.works.some((w) => w.title.toLowerCase().includes(q))
      )
      .slice(0, 10);
  }, [philosophers, searchQuery]);

  const selectedPhilosopher = useMemo(
    () => (selectedId ? philosophers.find((p) => p.id === selectedId) ?? null : null),
    [philosophers, selectedId]
  );

  const requestFocus = (philosopherId: string, opts?: { targetYear?: number; zoomToWorks?: boolean }) => {
    setFocusRequest({
      philosopherId,
      targetYear: opts?.targetYear,
      zoomToWorks: opts?.zoomToWorks,
      nonce: Date.now() + Math.random(),
    });
  };

  /**
   * Re-links any previously unlinked inheritance entries whose fromName matches a newly added philosopher.
   */
  const relinkByName = (list: Philosopher[]): Philosopher[] => {
    const byNorm = new Map<string, Philosopher>();
    for (const p of list) {
      byNorm.set(normalizeName(p.name), p);
    }
    return list.map((p) => ({
      ...p,
      inheritances: p.inheritances.map((inh) => {
        if (inh.fromId && list.some((x) => x.id === inh.fromId)) {
          return inh;
        }
        const match = byNorm.get(normalizeName(inh.fromName));
        if (match && match.id !== p.id) {
          return { ...inh, fromId: match.id, fromName: match.name };
        }
        return inh;
      }),
    }));
  };

  const handleSaveManual = (saved: Philosopher) => {
    setPhilosophers((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      const next = exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [...prev, saved];
      return relinkByName(next);
    });
    setSelectedId(saved.id);
    setModalState({ open: false });
    requestFocus(saved.id, { zoomToWorks: false });
  };

  const handleCommitFetched = (
    fetched: FetchedPhilosopherResult,
    includeLevel1Stubs: boolean
  ) => {
    let focusTargetId = '';

    setPhilosophers((prev) => {
      const next = [...prev];
      const byNorm = new Map<string, Philosopher>();
      for (const p of next) {
        byNorm.set(normalizeName(p.name), p);
      }

      const builtInheritances: Inheritance[] = [];

      for (const inhStub of fetched.inheritances) {
        const norm = normalizeName(inhStub.name);
        let source = byNorm.get(norm);

        if (!source && includeLevel1Stubs) {
          // Non-recursive level-1 insertion: store basic metadata & works, inheritances = []
          source = {
            id: createId('phil'),
            name: inhStub.name,
            liveFrom: inhStub.liveFrom,
            liveUntil: inhStub.liveUntil,
            liveFromApprox: inhStub.liveFromApprox,
            liveUntilApprox: inhStub.liveUntilApprox,
            gender: inhStub.gender,
            works: inhStub.works.map((w) => ({
              id: createId('work'),
              year: w.year,
              title: w.title,
              approximate: w.approximate,
            })),
            inheritances: [],
          };
          next.push(source);
          byNorm.set(norm, source);
        }

        builtInheritances.push({
          id: createId('inh'),
          fromId: source ? source.id : null,
          fromName: source ? source.name : inhStub.name,
          description: inhStub.inheritanceDescription,
        });
      }

      const existingMain = byNorm.get(normalizeName(fetched.name));
      const newWorks = fetched.works.map((w) => ({
        id: createId('work'),
        year: w.year,
        title: w.title,
        approximate: w.approximate,
      }));

      if (existingMain) {
        // Merge/update existing entry rather than duplicating
        const merged: Philosopher = {
          ...existingMain,
          liveFrom: fetched.liveFrom,
          liveUntil: fetched.liveUntil,
          liveFromApprox: fetched.liveFromApprox,
          liveUntilApprox: fetched.liveUntilApprox,
          gender: fetched.gender,
          works: newWorks.length > 0 ? newWorks : existingMain.works,
          inheritances: builtInheritances,
        };
        focusTargetId = merged.id;
        return relinkByName(next.map((p) => (p.id === merged.id ? merged : p)));
      }

      const created: Philosopher = {
        id: createId('phil'),
        name: fetched.name,
        liveFrom: fetched.liveFrom,
        liveUntil: fetched.liveUntil,
        liveFromApprox: fetched.liveFromApprox,
        liveUntilApprox: fetched.liveUntilApprox,
        gender: fetched.gender,
        works: newWorks,
        inheritances: builtInheritances,
      };
      focusTargetId = created.id;
      return relinkByName([...next, created]);
    });

    setModalState({ open: false });
    if (focusTargetId) {
      setSelectedId(focusTargetId);
      setTimeout(() => requestFocus(focusTargetId, { zoomToWorks: true }), 60);
    }
  };

  const handleUpdatePhilosopher = (updated: Philosopher) => {
    setPhilosophers((prev) => relinkByName(prev.map((p) => (p.id === updated.id ? updated : p))));
  };

  const handleDeletePhilosopher = (id: string) => {
    setPhilosophers((prev) =>
      prev
        .filter((p) => p.id !== id)
        .map((p) => ({
          ...p,
          inheritances: p.inheritances.map((inh) =>
            inh.fromId === id ? { ...inh, fromId: null } : inh
          ),
        }))
    );
    if (selectedId === id) {
      setSelectedId(null);
    }
    if (zoomedLineageId === id) {
      setZoomedLineageId(null);
    }
  };

  const handleSaveSettings = (next: GeminiSettings) => {
    setGeminiSettings(next);
    saveGeminiSettings(next);
  };

  return (
    <div className="app-shell">
      {/* Top Navigation & Controls */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <BookMarked size={18} />
          </div>
          <div>
            <div className="brand-title">Chronicle of Minds</div>
            <div className="brand-subtitle">
              Philosophers&rsquo; Chronological Table · {philosophers.length} thinkers
            </div>
          </div>
        </div>

        <div className="topbar-controls">
          <div className="search-box">
            <Search size={14} className="search-icon" />
            <input
              placeholder="Jump to thinker or work..."
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
            {searchOpen && searchQuery.trim() && (
              <div className="search-dropdown">
                {searchResults.length === 0 ? (
                  <div className="empty-state" style={{ padding: 10 }}>
                    No match in timeline.{' '}
                    <button
                      type="button"
                      className="btn btn-sm btn-gemini"
                      style={{ marginTop: 6 }}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setModalState({ open: true, mode: 'add', prefillFetchName: searchQuery.trim() });
                        setSearchOpen(false);
                      }}
                    >
                      <Sparkles size={12} />
                      Fetch &ldquo;{searchQuery.trim()}&rdquo; with Gemini
                    </button>
                  </div>
                ) : (
                  searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="search-dropdown-item"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setGenderFilter('all');
                        setZoomedLineageId(null);
                        setSelectedId(p.id);
                        requestFocus(p.id, { zoomToWorks: true });
                        setSearchOpen(false);
                        setSearchQuery('');
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                        <span className={`dot ${p.gender}`} />
                        <strong style={{ fontFamily: 'var(--font-serif)', fontSize: 14.5 }}>{p.name}</strong>
                      </span>
                      <span className="form-hint tabular-nums">{formatLifespan(p)}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="gender-filters" role="group" aria-label="Filter by gender">
            <button
              type="button"
              className={`filter-pill ${genderFilter === 'all' ? 'active' : ''}`}
              onClick={() => setGenderFilter('all')}
            >
              All
            </button>
            <button
              type="button"
              className={`filter-pill ${genderFilter === 'male' ? 'active' : ''}`}
              onClick={() => setGenderFilter('male')}
            >
              <span className="dot male" /> Male
            </button>
            <button
              type="button"
              className={`filter-pill ${genderFilter === 'female' ? 'active' : ''}`}
              onClick={() => setGenderFilter('female')}
            >
              <span className="dot female" /> Female
            </button>
            <button
              type="button"
              className={`filter-pill ${genderFilter === 'unknown' ? 'active' : ''}`}
              onClick={() => setGenderFilter('unknown')}
            >
              <span className="dot unknown" /> Other
            </button>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-gemini"
            onClick={() => setModalState({ open: true, mode: 'add' })}
          >
            <Plus size={15} />
            Add / Fetch
          </button>
          <button
            type="button"
            className="btn btn-icon"
            onClick={() => setSettingsOpen(true)}
            title="Gemini API Settings & Data Export/Import"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {/* Main Workspace: Horizontal Timeline + Optional Right Inspector */}
      <main className="workspace">
        <TimelineCanvas
          philosophers={filteredPhilosophers}
          allPhilosophers={philosophers}
          selectedId={selectedId}
          isZoomedLineage={zoomedLineageId !== null}
          onExitZoomLineage={() => setZoomedLineageId(null)}
          onSelect={(id) => {
            setSelectedId(id);
            if (id === null) {
              setZoomedLineageId(null);
            }
          }}
          focusRequest={focusRequest}
        />

        {selectedPhilosopher && (
          <InspectorPanel
            philosopher={selectedPhilosopher}
            allPhilosophers={philosophers}
            isZoomed={zoomedLineageId === selectedPhilosopher.id}
            geminiSettings={geminiSettings}
            hasLocalKey={hasLocalKey}
            onClose={() => {
              setSelectedId(null);
              setZoomedLineageId(null);
            }}
            onSelectPhilosopher={(id) => {
              setSelectedId(id);
              requestFocus(id, { zoomToWorks: false });
            }}
            onToggleZoom={(id) => {
              if (zoomedLineageId === id) {
                setZoomedLineageId(null);
              } else {
                setZoomedLineageId(id);
                requestFocus(id, { zoomToWorks: true });
              }
            }}
            onZoomToWork={(id, targetYear) => {
              requestFocus(id, { targetYear, zoomToWorks: true });
            }}
            onEdit={(p) => setModalState({ open: true, mode: 'edit', philosopher: p })}
            onDelete={handleDeletePhilosopher}
            onUpdatePhilosopher={handleUpdatePhilosopher}
            onQuickFetchByName={(name) =>
              setModalState({ open: true, mode: 'add', prefillFetchName: name })
            }
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      {/* Add / Fetch / Edit Modal */}
      {modalState.open && (
        <PhilosopherModal
          mode={modalState.mode}
          initialPhilosopher={modalState.mode === 'edit' ? modalState.philosopher : null}
          prefillFetchName={modalState.mode === 'add' ? modalState.prefillFetchName : undefined}
          allPhilosophers={philosophers}
          geminiSettings={geminiSettings}
          hasLocalKey={hasLocalKey}
          onClose={() => setModalState({ open: false })}
          onSaveManual={handleSaveManual}
          onCommitFetched={handleCommitFetched}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {/* Settings & Data Management Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={geminiSettings}
          hasLocalKey={hasLocalKey}
          philosophers={philosophers}
          onSaveSettings={handleSaveSettings}
          onImportData={(imported) => {
            setPhilosophers(relinkByName(imported));
            setSelectedId(null);
            setZoomedLineageId(null);
          }}
          onResetSampleData={() => {
            const fresh = resetPhilosophers();
            setPhilosophers(fresh);
            setSelectedId(null);
            setZoomedLineageId(null);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
};
export default App;
