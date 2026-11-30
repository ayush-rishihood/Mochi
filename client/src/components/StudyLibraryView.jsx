import React, { useState } from 'react';
import {
  Play,
  Pause,
  Coffee,
  Square,
  MapPin,
  Flame,
  Users,
  CheckCircle2,
  Circle,
  Plus,
  Sliders,
  Sparkles,
  PictureInPicture2,
  RotateCcw,
} from 'lucide-react';
import { formatClock, formatDurationShort, getLocationStatusText } from '../utils/time';
import SoundStudio from './SoundStudio';

const LOCATIONS = ['Library', 'Hostel / Room', 'Classroom', 'Other'];

export default function StudyLibraryView({
  timer,
  subjects,
  topics,
  techniques,
  streak,
  presence,
  onFinishSession,
  onAddTopic,
  onSaveTechnique,
  pip,
  soundProps,
}) {
  const {
    state,
    elapsedStudySeconds,
    elapsedBreakSeconds,
    phaseElapsedSeconds,
    targetPhaseSeconds,
    remainingSeconds,
    setConfig,
    startSession,
    pauseSession,
    resumeSession,
    startManualBreak,
    pauseBreak,
    resumeBreak,
    resetTimer,
  } = timer;

  const isIdle = state.status === 'idle';
  const isStudying = state.status === 'studying';
  const isPaused = state.status === 'paused';
  const isBreakActive = state.status === 'break';
  const isBreakPaused = state.status === 'break_paused';
  const isBreak = isBreakActive || isBreakPaused;

  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [showTechEditor, setShowTechEditor] = useState(false);
  const [techForm, setTechForm] = useState({
    name: 'Custom Focus',
    studyMinutes: 40,
    shortBreakMinutes: 8,
    longBreakMinutes: 20,
    cyclesBeforeLongBreak: 3,
    autoTransition: true,
  });

  const subjectTopics = topics.filter(
    (t) => (!state.subjectId || t.subjectId === state.subjectId) && t.status !== 'completed'
  );

  const togglePreTopic = (id) => {
    const curr = new Set(state.selectedTopicIds || []);
    if (curr.has(id)) curr.delete(id);
    else curr.add(id);
    setConfig({ selectedTopicIds: [...curr] });
  };

  const [confirmReset, setConfirmReset] = useState(false);

  const handleQuickAddTopic = (e) => {
    e.preventDefault();
    const clean = newTopicTitle.trim();
    if (!clean) return;
    const targetSubjId = state.subjectId || subjects[0]?.id;
    if (!targetSubjId) return;
    const created = onAddTopic(targetSubjId, clean);
    if (created?.id) {
      setConfig({ selectedTopicIds: [...(state.selectedTopicIds || []), created.id] });
    }
    setNewTopicTitle('');
  };

  const handleSaveCustomTech = (e) => {
    e.preventDefault();
    if (!techForm.name.trim()) return;
    const payload = {
      ...techForm,
      name: techForm.name.trim(),
      mode: 'pomodoro',
      studyMinutes: Math.max(1, Math.min(240, Number(techForm.studyMinutes) || 25)),
      shortBreakMinutes: Math.max(1, Math.min(60, Number(techForm.shortBreakMinutes) || 5)),
      longBreakMinutes: Math.max(1, Math.min(90, Number(techForm.longBreakMinutes) || 15)),
      cyclesBeforeLongBreak: Math.max(1, Math.min(12, Number(techForm.cyclesBeforeLongBreak) || 4)),
    };
    const saved = onSaveTechnique(payload) || payload;
    setConfig({ technique: saved, mode: 'pomodoro' });
    setShowTechEditor(false);
  };

  // Ring progress calculation
  const ringRadius = 118;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const progressRatio = Math.max(
    0,
    Math.min(
      1,
      (!isBreak && state.mode === 'stopwatch') || targetPhaseSeconds <= 0
        ? (elapsedStudySeconds % 3600) / 3600
        : phaseElapsedSeconds / targetPhaseSeconds
    )
  );
  const strokeDashoffset = ringCircumference * (1 - progressRatio);

  const liveStatusLine = isIdle
    ? `Ready to study in ${state.location}`
    : isBreak
    ? `On a break • ${state.location}`
    : getLocationStatusText(state.location, state.customLocation);

  return (
    <div className="space-y-6">
      {/* Top Library Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            <Sparkles className="w-3.5 h-3.5" />
            The Library
          </div>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] mt-0.5">
            {liveStatusLine}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <div className="surface-card rounded-2xl px-4 py-2 flex items-center gap-2">
            <Flame className="w-4 h-4 text-[var(--accent)]" />
            <div>
              <div className="text-xs font-bold text-[var(--text-primary)]">{streak} day streak</div>
              <div className="text-[10px] text-[var(--text-muted)]">Keep it alive</div>
            </div>
          </div>

          <div className="surface-card rounded-2xl px-4 py-2 flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--success)]" />
            <div>
              <div className="text-xs font-bold text-[var(--text-primary)]">
                {presence.totalStudying || 0} studying now
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                {presence.friendsStudying?.length || 0} friends online
              </div>
            </div>
          </div>

          {pip && (
            <button
              type="button"
              onClick={pip.pipMode === 'closed' ? pip.openPiP : pip.closePiP}
              title={
                pip.isDocumentPipSupported
                  ? 'Pop out floating Picture-in-Picture study window'
                  : 'Open in-app floating study window'
              }
              className={`surface-card rounded-2xl px-3.5 py-2 flex items-center gap-2 text-xs font-semibold transition border ${
                pip.pipMode !== 'closed'
                  ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <PictureInPicture2 className="w-4 h-4 text-[var(--accent)]" />
              <span>{pip.pipMode === 'closed' ? 'Study PiP' : 'Close PiP'}</span>
            </button>
          )}
        </div>
      </div>

      {pip?.pipNotice && (
        <div className="text-xs px-4 py-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)]">
          {pip.pipNotice}
        </div>
      )}

      {/* Main 12-col Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left/Center: Timer & Controls */}
        <div className="lg:col-span-7 surface-card rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-between space-y-6">
          {/* Mode Tabs */}
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]">
              {[
                { id: 'pomodoro', label: 'Pomodoro' },
                { id: 'countdown', label: 'Countdown' },
                { id: 'stopwatch', label: 'Stopwatch' },
              ].map((m) => (
                <button
                  key={m.id}
                  disabled={!isIdle}
                  onClick={() => setConfig({ mode: m.id })}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                    state.mode === m.id
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  } disabled:opacity-60`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {state.mode === 'pomodoro' && (
              <div className="flex items-center gap-2">
                <select
                  disabled={!isIdle}
                  value={state.technique?.id || ''}
                  onChange={(e) => {
                    const found = techniques.find((t) => t.id === e.target.value);
                    if (found) setConfig({ technique: found });
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-60"
                >
                  {techniques.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.studyMinutes}/{t.shortBreakMinutes}m)
                    </option>
                  ))}
                </select>
                {isIdle && (
                  <button
                    type="button"
                    onClick={() => setShowTechEditor((v) => !v)}
                    title="Create custom technique"
                    className="p-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--accent)]"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {state.mode === 'countdown' && isIdle && (
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="countdown-target-min" className="text-[var(--text-muted)]">Target:</label>
                <input
                  id="countdown-target-min"
                  type="number"
                  min={5}
                  max={240}
                  value={state.countdownMinutes}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setConfig({ countdownMinutes: raw === '' ? '' : Math.min(240, Number(raw)) });
                  }}
                  onBlur={(e) => {
                    const clamped = Math.max(5, Math.min(240, Number(e.target.value) || 45));
                    setConfig({ countdownMinutes: clamped });
                  }}
                  className="w-16 px-2.5 py-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-center font-mono-timer text-xs"
                />
                <span className="text-[var(--text-muted)]">min</span>
              </div>
            )}
          </div>

          {/* Inline Custom Technique Builder */}
          {showTechEditor && isIdle && (
            <form
              onSubmit={handleSaveCustomTech}
              className="w-full rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                New Custom Pomodoro Technique
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
                <input
                  type="text"
                  placeholder="Name"
                  maxLength={60}
                  value={techForm.name}
                  onChange={(e) => setTechForm({ ...techForm, name: e.target.value })}
                  className="col-span-2 sm:col-span-2 px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]"
                />
                <div>
                  <span className="text-[10px] text-[var(--text-muted)] block">Study (m)</span>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={techForm.studyMinutes}
                    onChange={(e) => setTechForm({ ...techForm, studyMinutes: e.target.value })}
                    className="w-full px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-[var(--text-muted)] block">Short (m)</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={techForm.shortBreakMinutes}
                    onChange={(e) => setTechForm({ ...techForm, shortBreakMinutes: e.target.value })}
                    className="w-full px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-[var(--text-muted)] block">Long (m)</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={techForm.longBreakMinutes}
                    onChange={(e) => setTechForm({ ...techForm, longBreakMinutes: e.target.value })}
                    className="w-full px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-[var(--text-muted)] block">Cycles</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={techForm.cyclesBeforeLongBreak}
                    onChange={(e) => setTechForm({ ...techForm, cyclesBeforeLongBreak: e.target.value })}
                    className="w-full px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={techForm.autoTransition}
                    onChange={(e) => setTechForm({ ...techForm, autoTransition: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                  Auto-transition between study &amp; breaks
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTechEditor(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-[var(--text-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                  >
                    Save &amp; Select
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Circular Timer Dial */}
          <div className="relative flex items-center justify-center my-2">
            <svg className="w-64 h-64 sm:w-72 sm:h-72 -rotate-90" viewBox="0 0 264 264">
              <circle
                cx="132"
                cy="132"
                r={ringRadius}
                fill="none"
                stroke="var(--ring-track)"
                strokeWidth="10"
              />
              <circle
                cx="132"
                cy="132"
                r={ringRadius}
                fill="none"
                stroke={isBreak ? 'var(--accent-rose)' : 'var(--accent)'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-300"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent)] mb-1">
                {isBreak
                  ? state.phase === 'long_break'
                    ? 'Long Break'
                    : 'Short Break'
                  : isPaused
                  ? 'Paused'
                  : state.mode === 'pomodoro'
                  ? `Cycle ${(state.completedCycles || 0) + 1} of ${state.technique?.cyclesBeforeLongBreak || 4}`
                  : state.mode === 'countdown'
                  ? 'Countdown'
                  : 'Open Focus'}
              </span>

              <div className="font-mono-timer text-5xl sm:text-6xl font-bold tracking-tight text-[var(--text-primary)]">
                {formatClock(isIdle && state.mode !== 'stopwatch' ? targetPhaseSeconds : remainingSeconds)}
              </div>

              <div className="mt-2 flex items-center gap-3 text-xs text-[var(--text-muted)]">
                <span>Studied: {formatDurationShort(elapsedStudySeconds)}</span>
                <span>•</span>
                <span>Break: {formatDurationShort(elapsedBreakSeconds)}</span>
              </div>
            </div>
          </div>

          {/* Dedicated Break Countdown Window */}
          {isBreak && (
            <div className="w-full rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-strong)] p-4 flex flex-wrap items-center justify-between gap-3 animate-fade-in">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0">
                  <Coffee className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    {state.phase === 'long_break'
                      ? `Long Break (${state.technique?.longBreakMinutes || 15}m)`
                      : `Short Break (${state.technique?.shortBreakMinutes || 5}m)`}
                    {isBreakPaused ? ' • Paused' : ''}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Break time is excluded from verified study hours.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono-timer text-lg font-bold text-[var(--accent)]">
                  {formatClock(remainingSeconds)}
                </span>
                <button
                  type="button"
                  onClick={isBreakPaused ? resumeBreak : pauseBreak}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  {isBreakPaused ? 'Resume Break' : 'Pause Break'}
                </button>
                <button
                  type="button"
                  onClick={resumeSession}
                  className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                >
                  End Break
                </button>
              </div>
            </div>
          )}

          {/* Primary Action Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 w-full">
            {isIdle && (
              <button
                onClick={() => startSession()}
                className="px-8 py-3.5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-semibold text-sm flex items-center gap-2.5 shadow-md transition"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Studying
              </button>
            )}

            {isStudying && (
              <>
                <button
                  onClick={pauseSession}
                  className="px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] font-semibold text-sm flex items-center gap-2 hover:bg-[var(--accent-soft)] transition"
                >
                  <Pause className="w-4 h-4" />
                  Pause
                </button>
                <button
                  onClick={() => startManualBreak('short_break')}
                  className="px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)] font-semibold text-sm flex items-center gap-2 hover:text-[var(--text-primary)] transition"
                >
                  <Coffee className="w-4 h-4" />
                  Take the Break ({state.technique?.shortBreakMinutes || 5}m)
                </button>
                <button
                  onClick={() => startManualBreak('long_break')}
                  className="px-4 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)] font-semibold text-xs flex items-center gap-1.5 hover:text-[var(--text-primary)] transition"
                  title="Start configured long break"
                >
                  Long ({state.technique?.longBreakMinutes || 15}m)
                </button>
                <button
                  onClick={onFinishSession}
                  className="px-5 py-3 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-semibold text-sm flex items-center gap-2 transition"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Finish
                </button>
              </>
            )}

            {(isPaused || isBreak) && (
              <>
                <button
                  onClick={resumeSession}
                  className="px-6 py-3 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-semibold text-sm flex items-center gap-2 transition"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {isBreak ? 'Return to Study' : 'Resume'}
                </button>
                {!isBreak && (
                  <button
                    onClick={() => startManualBreak('short_break')}
                    className="px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)] font-semibold text-sm flex items-center gap-2"
                  >
                    <Coffee className="w-4 h-4" />
                    Take the Break ({state.technique?.shortBreakMinutes || 5}m)
                  </button>
                )}
                {isPaused && (
                  confirmReset ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmReset(false);
                          resetTimer();
                        }}
                        className="px-3 py-3 rounded-2xl bg-red-500 text-white font-semibold text-xs transition"
                      >
                        Confirm Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="px-3 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-muted)] font-semibold text-xs transition"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="px-4 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-muted)] font-semibold text-xs flex items-center gap-1.5 hover:text-[var(--text-primary)] transition"
                      title="Discard and reset timer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )
                )}
                <button
                  onClick={onFinishSession}
                  className="px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] font-semibold text-sm flex items-center gap-2 hover:bg-red-500/10 hover:text-red-500 transition"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Finish Session
                </button>
              </>
            )}

            {!isIdle && pip && (
              <button
                type="button"
                onClick={pip.pipMode === 'closed' ? pip.openPiP : pip.closePiP}
                className={`px-4 py-3 rounded-2xl border text-sm font-semibold flex items-center gap-2 transition ${
                  pip.pipMode !== 'closed'
                    ? 'bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--accent)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
                title="Open floating Picture-in-Picture study window"
              >
                <PictureInPicture2 className="w-4 h-4 text-[var(--accent)]" />
                {pip.pipMode === 'closed' ? 'PiP Window' : 'Close PiP'}
              </button>
            )}
          </div>
        </div>

        {/* Right Column: Location, Subject/Topics & Live Peers */}
        <div className="lg:col-span-5 space-y-5">
          {/* Study Location & Subject */}
          <div className="surface-card rounded-3xl p-5 space-y-4">
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
                <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                Study Environment (Live Status)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {LOCATIONS.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setConfig({ location: loc })}
                    className={`px-3 py-2 rounded-xl text-xs font-medium border text-left transition ${
                      state.location === loc
                        ? 'bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--accent)] font-semibold'
                        : 'bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {loc}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={state.customLocation}
                onChange={(e) => setConfig({ customLocation: e.target.value })}
                placeholder="Optional detail (e.g. Quiet Wing, Desk 4)"
                className="mt-2 w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Subject
              </label>
              <select
                value={state.subjectId || ''}
                onChange={(e) => {
                  const id = e.target.value;
                  const found = subjects.find((s) => s.id === id);
                  setConfig({
                    subjectId: id || null,
                    subjectName: found ? found.name : 'General Study',
                    selectedTopicIds: [],
                  });
                }}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="">General Study</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Session Topics Checklist */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                Topics &amp; Tasks for This Session
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                {subjectTopics.length === 0 ? (
                  <div className="text-[11px] text-[var(--text-muted)] py-1">
                    No pending topics. Add one below to track it!
                  </div>
                ) : (
                  subjectTopics.map((t) => {
                    const checked = (state.selectedTopicIds || []).includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => togglePreTopic(t.id)}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-left text-xs"
                      >
                        {checked ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                        )}
                        <span className="truncate text-[var(--text-primary)]">{t.title}</span>
                        {t.carriedForwardCount > 0 && (
                          <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                            Carried
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {subjects.length > 0 && (
                <form onSubmit={handleQuickAddTopic} className="flex gap-1.5">
                  <input
                    type="text"
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    placeholder="Add topic before starting..."
                    className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Live Friends & Peers Studying */}
          <div className="surface-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Studying Alongside You
              </h3>
              <span className="text-[11px] text-[var(--success)] font-medium">
                {presence.totalStudying || 0} active
              </span>
            </div>

            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {(presence.peers || []).length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] py-4 text-center">
                  No peers studying right now. Start a session to appear live!
                </div>
              ) : (
                (presence.peers || []).map((peer) => (
                  <div
                    key={peer.userId}
                    className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-[var(--bg-subtle)]/80 border border-[var(--border)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <img
                          src={peer.avatarUrl}
                          alt={peer.displayName}
                          className="w-8 h-8 rounded-full object-cover border border-[var(--border)]"
                        />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[var(--bg-elevated)] ${
                          peer.isOnBreak ? 'bg-[var(--warning)]' : 'bg-[var(--success)]'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
                        {peer.displayName}
                        {peer.isFriend && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                            Friend
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {peer.isOnBreak ? 'On break' : `Studying in ${peer.location}`}
                        {peer.subjectName ? ` • ${peer.subjectName}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--accent)] shrink-0">
                    {peer.streak}d 🔥
                  </div>
                </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Integrated Soundscapes */}
      <SoundStudio {...soundProps} />
    </div>
  );
}
