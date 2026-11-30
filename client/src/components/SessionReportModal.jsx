import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Coffee,
  Flame,
  ArrowRight,
  Edit3,
  BookOpen,
  ShieldCheck,
} from 'lucide-react';
import { formatDurationShort, formatClock } from '../utils/time';

export default function SessionReportModal({
  session,
  subjects = [],
  topics = [],
  onSaveReport,
  onClose,
}) {
  const safeSession = session || {};
  const [subjectId, setSubjectId] = useState(safeSession.subjectId || '');
  const [subjectName, setSubjectName] = useState(safeSession.subjectName || 'General Study');
  const [notes, setNotes] = useState(safeSession.notes || '');
  const [breaks, setBreaks] = useState(safeSession.breaks || []);
  const [editingBreaks, setEditingBreaks] = useState(false);

  // Topics belonging to this subject
  const subjectTopics = (topics || []).filter((t) => !subjectId || t.subjectId === subjectId);
  const [coveredIds, setCoveredIds] = useState(() => new Set(safeSession.selectedTopicIds || []));
  const [carryForwardIds, setCarryForwardIds] = useState(() => new Set());
  const [newTopicText, setNewTopicText] = useState('');
  const [extraCovered, setExtraCovered] = useState([]);
  const [extraRemaining, setExtraRemaining] = useState([]);

  useEffect(() => {
    if (!session) return;
    setSubjectId(session.subjectId || '');
    setSubjectName(session.subjectName || 'General Study');
    setNotes(session.notes || '');
    setBreaks(session.breaks || []);
    setEditingBreaks(false);
    setCoveredIds(new Set(session.selectedTopicIds || []));
    setCarryForwardIds(new Set());
    setNewTopicText('');
    setExtraCovered([]);
    setExtraRemaining([]);
  }, [session?.id, session?.clientSessionId]);

  useEffect(() => {
    if (!session) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [session, onClose]);

  if (!session) return null;

  const originalMaxSpan =
    session.grossActiveSeconds ?? session.verifiedStudySeconds + session.verifiedBreakSeconds;
  const studyCeiling = session.initialVerifiedStudySeconds ?? session.verifiedStudySeconds;
  const totalBreakSec = breaks.reduce((sum, b) => sum + Math.max(0, Number(b.durationSeconds) || 0), 0);
  // Strict integrity: break edit can only reduce or preserve verified study time, never inflate it
  const recalculatedStudySec = Math.max(
    0,
    Math.min(studyCeiling, originalMaxSpan - totalBreakSec)
  );

  const toggleCovered = (id) => {
    const willAdd = !coveredIds.has(id);
    setCoveredIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (willAdd) {
      setCarryForwardIds((cf) => {
        if (!cf.has(id)) return cf;
        const ncf = new Set(cf);
        ncf.delete(id);
        return ncf;
      });
    }
  };

  const toggleCarryForward = (id) => {
    setCarryForwardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBreakDurationChange = (idx, minutes) => {
    const mins = Math.max(0, Math.min(240, Number(minutes) || 0));
    setBreaks((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, durationSeconds: mins * 60 } : b))
    );
  };

  const handleAddQuickTopic = (asCovered) => {
    const clean = newTopicText.trim();
    if (!clean) return;
    if (asCovered) setExtraCovered((p) => [...p, clean]);
    else setExtraRemaining((p) => [...p, clean]);
    setNewTopicText('');
  };

  const handleSave = () => {
    const coveredTitles = [
      ...subjectTopics.filter((t) => coveredIds.has(t.id)).map((t) => t.title),
      ...extraCovered,
    ];
    const remainingTitles = [
      ...subjectTopics
        .filter((t) => !coveredIds.has(t.id) && (carryForwardIds.has(t.id) || t.status !== 'completed'))
        .map((t) => t.title),
      ...extraRemaining,
    ];

    onSaveReport({
      session,
      subjectId: subjectId || null,
      subjectName,
      notes,
      breaks,
      coveredTopicIds: [...coveredIds],
      carryForwardTopicIds: [...carryForwardIds],
      topicsCovered: coveredTitles,
      topicsRemaining: remainingTitles,
      tasksCompleted: coveredTitles,
      extraRemaining,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
      <div className="surface-elevated rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--success)] bg-[var(--success)]/10 px-2.5 py-1 rounded-full mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              Verified Study Session
            </div>
            <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
              Session Report
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {session.location} • {session.techniqueName}
            </p>
          </div>
          <div className="text-right">
            <div className="font-mono-timer text-2xl font-bold text-[var(--accent)]">
              {formatClock(recalculatedStudySec)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">Verified Study Time</div>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-[var(--bg-subtle)] p-3.5 border border-[var(--border)]">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
              Study Time
            </div>
            <div className="text-lg font-bold text-[var(--text-primary)] mt-1">
              {formatDurationShort(recalculatedStudySec)}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">Locked by timer</div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-subtle)] p-3.5 border border-[var(--border)]">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <Coffee className="w-3.5 h-3.5 text-[var(--accent-rose)]" />
                Break Time
              </span>
              <button
                type="button"
                onClick={() => setEditingBreaks((v) => !v)}
                className="text-[11px] text-[var(--accent)] hover:underline flex items-center gap-0.5"
              >
                <Edit3 className="w-3 h-3" />
                {editingBreaks ? 'Done' : 'Edit'}
              </button>
            </div>
            <div className="text-lg font-bold text-[var(--text-primary)] mt-1">
              {formatDurationShort(totalBreakSec)}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">{breaks.length} break(s)</div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-subtle)] p-3.5 border border-[var(--border)]">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <Flame className="w-3.5 h-3.5 text-[var(--accent)]" />
              Cycles
            </div>
            <div className="text-lg font-bold text-[var(--text-primary)] mt-1">
              {session.completedCycles || 0}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">Pomodoro cycles</div>
          </div>
        </div>

        {/* Break editor (only breaks are editable) */}
        {editingBreaks && (
          <div className="rounded-2xl bg-[var(--bg-subtle)] p-4 border border-[var(--border-strong)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Correct Break Durations (minutes)
              </span>
              <button
                type="button"
                onClick={() =>
                  setBreaks((prev) => [
                    ...prev,
                    {
                      id: `brk_${Date.now()}`,
                      startedAt: session.startedAt,
                      endedAt: session.endedAt,
                      durationSeconds: 300,
                      isManual: true,
                    },
                  ])
                }
                className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
              >
                + Add Break
              </button>
            </div>
            {breaks.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No breaks recorded. Add a break if you stepped away without pausing.
              </p>
            ) : (
              breaks.map((b, idx) => (
                <div key={b.id || idx} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    Break #{idx + 1} ({b.isManual ? 'Manual' : 'Pomodoro'})
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={Math.round((b.durationSeconds || 0) / 60)}
                    onChange={(e) => handleBreakDurationChange(idx, e.target.value)}
                    className="w-20 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-right font-mono-timer"
                  />
                </div>
              ))
            )}
          </div>
        )}

        {/* Subject Selector */}
        <div>
          <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
            Subject Studied
          </label>
          <select
            value={subjectId}
            onChange={(e) => {
              const id = e.target.value;
              setSubjectId(id);
              const found = (subjects || []).find((s) => s.id === id);
              setSubjectName(found ? found.name : 'General Study');
              setCoveredIds(new Set());
              setCarryForwardIds(new Set());
            }}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-sm text-[var(--text-primary)]"
          >
            <option value="">General Study</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Topics Covered & Carry Forward */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[var(--accent)]" />
              Topics Covered &amp; Remaining
            </label>
            <span className="text-[11px] text-[var(--text-muted)]">
              Check completed or mark to carry forward
            </span>
          </div>

          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
            {subjectTopics.map((t) => {
              const isCovered = coveredIds.has(t.id);
              const isCarry = carryForwardIds.has(t.id);
              return (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                >
                  <button
                    type="button"
                    onClick={() => toggleCovered(t.id)}
                    className="flex items-center gap-2 text-left text-xs font-medium text-[var(--text-primary)] flex-1"
                  >
                    {isCovered ? (
                      <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span className={isCovered ? 'line-through opacity-75' : ''}>{t.title}</span>
                  </button>

                  {!isCovered && (
                    <button
                      type="button"
                      onClick={() => toggleCarryForward(t.id)}
                      className={`text-[10px] font-semibold px-2 py-1 rounded-lg transition ${
                        isCarry
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {isCarry ? 'Carrying Forward' : 'Carry Forward'}
                    </button>
                  )}
                </div>
              );
            })}

            {extraCovered.map((title, i) => (
              <div
                key={`ec_${i}`}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--success)]/10 border border-[var(--success)]/25 text-xs text-[var(--text-primary)]"
              >
                <CheckCircle2 className="w-4 h-4 text-[var(--success)]" />
                <span>{title} (Covered)</span>
              </div>
            ))}

            {extraRemaining.map((title, i) => (
              <div
                key={`er_${i}`}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--accent-soft)]/50 border border-[var(--border)] text-xs text-[var(--text-primary)]"
              >
                <ArrowRight className="w-4 h-4 text-[var(--accent)]" />
                <span>{title} (Remaining — will carry forward)</span>
              </div>
            ))}
          </div>

          {/* Quick add covered/remaining topic */}
          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={newTopicText}
              onChange={(e) => setNewTopicText(e.target.value)}
              placeholder="Add a topic covered or remaining..."
              className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={() => handleAddQuickTopic(true)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold text-[var(--success)] hover:border-[var(--success)]"
            >
              + Covered
            </button>
            <button
              type="button"
              onClick={() => handleAddQuickTopic(false)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
            >
              + Remaining
            </button>
          </div>
        </div>

        {/* Personal Notes */}
        <div>
          <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
            Personal Notes &amp; Observations (Private)
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key takeaways, formulas to revisit, or how your focus felt..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold transition"
          >
            Save Session Report
          </button>
        </div>
      </div>
    </div>
  );
}
