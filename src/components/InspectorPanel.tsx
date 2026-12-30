import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Edit3,
  Plus,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Inheritance, Philosopher } from '../types';
import { createId, formatLifespan, formatYear, parseYearInput } from '../utils/dates';

interface InspectorPanelProps {
  philosopher: Philosopher;
  allPhilosophers: Philosopher[];
  isZoomed: boolean;
  onClose: () => void;
  onSelectPhilosopher: (id: string) => void;
  onToggleZoom: (id: string) => void;
  onZoomToWork: (id: string, targetYear: number) => void;
  onEdit: (philosopher: Philosopher) => void;
  onDelete: (id: string) => void;
  onUpdatePhilosopher: (updated: Philosopher) => void;
  onQuickFetchByName: (name: string) => void;
}

const GENDER_LABEL = {
  male: 'Male',
  female: 'Female',
  unknown: 'Unknown / Other',
} as const;

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  philosopher,
  allPhilosophers,
  isZoomed,
  onClose,
  onSelectPhilosopher,
  onToggleZoom,
  onZoomToWork,
  onEdit,
  onDelete,
  onUpdatePhilosopher,
  onQuickFetchByName,
}) => {
  const [addingInh, setAddingInh] = useState(false);
  const [inhSourceId, setInhSourceId] = useState<string>('');
  const [inhCustomName, setInhCustomName] = useState<string>('');
  const [inhDescription, setInhDescription] = useState<string>('');

  const [addingWork, setAddingWork] = useState(false);
  const [workYearText, setWorkYearText] = useState('');
  const [workTitle, setWorkTitle] = useState('');

  const byId = useMemo(() => {
    const map = new Map<string, Philosopher>();
    for (const p of allPhilosophers) map.set(p.id, p);
    return map;
  }, [allPhilosophers]);

  const outgoingConnections = useMemo(() => {
    const list: Array<{ target: Philosopher; inheritance: Inheritance }> = [];
    for (const other of allPhilosophers) {
      if (other.id === philosopher.id) continue;
      for (const inh of other.inheritances) {
        if (inh.fromId === philosopher.id) {
          list.push({ target: other, inheritance: inh });
        }
      }
    }
    return list.sort((a, b) => a.target.liveFrom - b.target.liveFrom);
  }, [allPhilosophers, philosopher.id]);

  const candidateSources = useMemo(
    () =>
      allPhilosophers
        .filter((p) => p.id !== philosopher.id)
        .sort((a, b) => a.liveFrom - b.liveFrom),
    [allPhilosophers, philosopher.id]
  );

  const handleUpdateIncomingDesc = (inhId: string, description: string) => {
    onUpdatePhilosopher({
      ...philosopher,
      inheritances: philosopher.inheritances.map((inh) =>
        inh.id === inhId ? { ...inh, description } : inh
      ),
    });
  };

  const handleDeleteIncoming = (inhId: string) => {
    onUpdatePhilosopher({
      ...philosopher,
      inheritances: philosopher.inheritances.filter((inh) => inh.id !== inhId),
    });
  };

  const handleUpdateOutgoingDesc = (target: Philosopher, inhId: string, description: string) => {
    onUpdatePhilosopher({
      ...target,
      inheritances: target.inheritances.map((inh) =>
        inh.id === inhId ? { ...inh, description } : inh
      ),
    });
  };

  const handleAddInheritance = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = inhSourceId ? byId.get(inhSourceId) : undefined;
    const finalName = chosen ? chosen.name : inhCustomName.trim();
    if (!finalName) return;

    const newInh: Inheritance = {
      id: createId('inh'),
      fromId: chosen ? chosen.id : null,
      fromName: finalName,
      description: inhDescription.trim() || `Influenced ${philosopher.name}.`,
    };

    onUpdatePhilosopher({
      ...philosopher,
      inheritances: [...philosopher.inheritances, newInh],
    });

    setInhSourceId('');
    setInhCustomName('');
    setInhDescription('');
    setAddingInh(false);
  };

  const handleAddWork = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseYearInput(workYearText);
    const title = workTitle.trim();
    if (parsed.year === null || !title) return;

    const nextWorks = [
      ...philosopher.works,
      {
        id: createId('work'),
        year: parsed.year,
        title,
        approximate: parsed.approx,
      },
    ].sort((a, b) => a.year - b.year);

    onUpdatePhilosopher({
      ...philosopher,
      works: nextWorks,
    });

    setWorkYearText('');
    setWorkTitle('');
    setAddingWork(false);
  };

  const handleDeleteWork = (workId: string) => {
    onUpdatePhilosopher({
      ...philosopher,
      works: philosopher.works.filter((w) => w.id !== workId),
    });
  };

  const sortedWorks = useMemo(
    () => [...philosopher.works].sort((a, b) => a.year - b.year),
    [philosopher.works]
  );

  return (
    <aside className="inspector" aria-label="Philosopher details">
      <div className="inspector-header">
        <div className="inspector-title-row">
          <h2 className="inspector-name">{philosopher.name}</h2>
          <button type="button" className="btn btn-sm btn-icon" onClick={onClose} title="Close panel">
            <X size={15} />
          </button>
        </div>

        <div className="inspector-meta">
          <span className="tabular-nums">{formatLifespan(philosopher)}</span>
          <span className={`gender-badge ${philosopher.gender}`}>
            <span className={`dot ${philosopher.gender}`} />
            {GENDER_LABEL[philosopher.gender]}
          </span>
        </div>

        <div className="inspector-actions">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onToggleZoom(philosopher.id)}
          >
            {isZoomed ? <ZoomOut size={13} /> : <ZoomIn size={13} />}
            {isZoomed ? 'Show All' : 'Zoom'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onEdit(philosopher)}>
            <Edit3 size={13} />
            Edit
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => {
              if (window.confirm(`Delete "${philosopher.name}" from the chronological table?`)) {
                onDelete(philosopher.id);
              }
            }}
          >
            <Trash2 size={13} />
            Remove
          </button>
        </div>
      </div>

      <div className="inspector-body">
        {/* Incoming Inheritances */}
        <section>
          <div className="section-header">
            <span className="section-title">
              <ArrowDownLeft size={14} style={{ color: 'var(--inh-incoming)' }} />
              Inherited From ({philosopher.inheritances.length})
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAddingInh((v) => !v)}
            >
              <Plus size={13} />
              Add
            </button>
          </div>

          {addingInh && (
            <form
              onSubmit={handleAddInheritance}
              className="preview-card"
              style={{ marginBottom: 10 }}
            >
              <div className="form-field">
                <label className="form-label">Select existing philosopher</label>
                <select
                  className="form-select"
                  value={inhSourceId}
                  onChange={(e) => {
                    setInhSourceId(e.target.value);
                    if (e.target.value) setInhCustomName('');
                  }}
                >
                  <option value="">— Or enter a custom name below —</option>
                  {candidateSources.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({formatLifespan(c)})
                    </option>
                  ))}
                </select>
              </div>
              {!inhSourceId && (
                <div className="form-field">
                  <label className="form-label">Predecessor name</label>
                  <input
                    className="form-input"
                    placeholder="e.g. Heraclitus"
                    value={inhCustomName}
                    onChange={(e) => setInhCustomName(e.target.value)}
                  />
                </div>
              )}
              <div className="form-field">
                <label className="form-label">Inheritance / inspiration description</label>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder="Describe the ideas inherited or transformed..."
                  value={inhDescription}
                  onChange={(e) => setInhDescription(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAddingInh(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-sm btn-primary">
                  Save Link
                </button>
              </div>
            </form>
          )}

          {philosopher.inheritances.length === 0 ? (
            <div className="empty-state">No recorded predecessors yet.</div>
          ) : (
            philosopher.inheritances.map((inh) => {
              const linked = inh.fromId ? byId.get(inh.fromId) : null;
              return (
                <div key={inh.id} className="inh-card incoming">
                  <div className="inh-card-top">
                    {linked ? (
                      <button
                        type="button"
                        className="inh-link-btn"
                        onClick={() => onSelectPhilosopher(linked.id)}
                        title={`Select ${linked.name}`}
                      >
                        <span className={`dot ${linked.gender}`} />
                        {linked.name}
                      </button>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontFamily: 'var(--font-serif)', fontWeight: 700, fontSize: 15 }}>
                          {inh.fromName}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 24, padding: '0 7px', fontSize: 11 }}
                          onClick={() => onQuickFetchByName(inh.fromName)}
                          title="Fetch this predecessor with Gemini"
                        >
                          <Sparkles size={11} />
                          Fetch
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      className="search-clear"
                      style={{ position: 'static' }}
                      onClick={() => handleDeleteIncoming(inh.id)}
                      title="Remove inheritance"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <textarea
                    className="inh-desc-textarea"
                    value={inh.description}
                    onChange={(e) => handleUpdateIncomingDesc(inh.id, e.target.value)}
                    placeholder="Click to describe this thought inheritance..."
                    aria-label={`Inheritance description from ${inh.fromName}`}
                  />
                </div>
              );
            })
          )}
        </section>

        {/* Outgoing Influences */}
        <section>
          <div className="section-header">
            <span className="section-title">
              <ArrowUpRight size={14} style={{ color: 'var(--inh-outgoing)' }} />
              Influenced ({outgoingConnections.length})
            </span>
          </div>

          {outgoingConnections.length === 0 ? (
            <div className="empty-state">No later figures in the table link to {philosopher.name} yet.</div>
          ) : (
            outgoingConnections.map(({ target, inheritance }) => (
              <div key={`${target.id}-${inheritance.id}`} className="inh-card outgoing">
                <div className="inh-card-top">
                  <button
                    type="button"
                    className="inh-link-btn"
                    onClick={() => onSelectPhilosopher(target.id)}
                  >
                    <span className={`dot ${target.gender}`} />
                    {target.name}
                  </button>
                  <span className="form-hint tabular-nums">{formatLifespan(target)}</span>
                </div>
                <textarea
                  className="inh-desc-textarea"
                  value={inheritance.description}
                  onChange={(e) =>
                    handleUpdateOutgoingDesc(target, inheritance.id, e.target.value)
                  }
                  placeholder="Edit inheritance description..."
                  aria-label={`Influence on ${target.name}`}
                />
              </div>
            ))
          )}
        </section>

        {/* Major Works */}
        <section>
          <div className="section-header">
            <span className="section-title">
              <BookOpen size={14} />
              Major Works ({sortedWorks.length})
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAddingWork((v) => !v)}
            >
              <Plus size={13} />
              Add Work
            </button>
          </div>

          {addingWork && (
            <form onSubmit={handleAddWork} className="preview-card" style={{ marginBottom: 10 }}>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">Year</label>
                  <input
                    className="form-input"
                    placeholder="e.g. 1687 or 380 BCE"
                    value={workYearText}
                    onChange={(e) => setWorkYearText(e.target.value)}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Title</label>
                  <input
                    className="form-input"
                    placeholder="Title of work"
                    value={workTitle}
                    onChange={(e) => setWorkTitle(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAddingWork(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-sm btn-primary">
                  Add Work
                </button>
              </div>
            </form>
          )}

          {sortedWorks.length === 0 ? (
            <div className="empty-state">No works recorded yet.</div>
          ) : (
            sortedWorks.map((w) => (
              <div
                key={w.id}
                className="work-list-item"
                onClick={() => onZoomToWork(philosopher.id, w.year)}
                title="Click to zoom timeline to this work"
              >
                <span className="work-item-year tabular-nums">
                  {formatYear(w.year, w.approximate)}
                </span>
                <span className="work-item-title">{w.title}</span>
                <button
                  type="button"
                  className="search-clear"
                  style={{ position: 'static' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteWork(w.id);
                  }}
                  title="Remove work"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </section>
      </div>
    </aside>
  );
};
