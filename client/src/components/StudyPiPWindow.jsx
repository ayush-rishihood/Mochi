import React from 'react';
import { createPortal } from 'react-dom';
import {
  Play,
  Pause,
  Coffee,
  Square,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  ExternalLink,
  X,
  Users,
  MapPin,
  Flame,
} from 'lucide-react';
import { formatClock, getLocationStatusText } from '../utils/time';

function PiPContent({
  pipMode,
  isCompact,
  timer,
  presence,
  soundPlaying,
  onToggleSound,
  onFinishSession,
  onToggleCompact,
  onExpandToMain,
  onClosePiP,
}) {
  const {
    state,
    elapsedStudySeconds,
    remainingSeconds,
    pauseSession,
    resumeSession,
    startManualBreak,
    pauseBreak,
    resumeBreak,
  } = timer;

  const isIdle = state.status === 'idle';
  const isStudying = state.status === 'studying';
  const isPaused = state.status === 'paused';
  const isBreakActive = state.status === 'break';
  const isBreakPaused = state.status === 'break_paused';
  const isBreak = isBreakActive || isBreakPaused;

  const displayTime =
    !isBreak && state.mode === 'stopwatch' ? formatClock(elapsedStudySeconds) : formatClock(remainingSeconds);

  const modeLabel = isIdle
    ? 'Ready'
    : isBreakPaused
    ? 'Break Paused'
    : isBreak
    ? state.phase === 'long_break'
      ? 'Long Break'
      : 'Short Break'
    : isPaused
    ? 'Paused'
    : 'Focus';

  const statusText = isIdle
    ? `Ready in ${state.location}`
    : isBreak
    ? `Taking a break • ${state.location}`
    : getLocationStatusText(state.location, state.customLocation);

  const peers = presence?.peers || [];
  const totalStudying = presence?.totalStudying || 0;

  const handleFinish = async () => {
    try {
      await onFinishSession?.();
      onExpandToMain?.();
    } catch {}
  };

  const isDocWindow = pipMode === 'document';

  return (
    <div
      className={`${
        isDocWindow
          ? 'min-h-screen w-full p-3.5 flex flex-col justify-between bg-[var(--bg-base)]'
          : 'w-full rounded-3xl surface-elevated p-4 shadow-2xl border border-[var(--border-strong)]'
      } text-[var(--text-primary)] select-none transition-all duration-200`}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isStudying
                ? 'bg-[var(--success)] animate-pulse'
                : isBreak
                ? 'bg-[var(--warning)]'
                : 'bg-[var(--text-muted)]'
            }`}
          />
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)] truncate">
            {modeLabel}
          </span>
          {state.mode === 'pomodoro' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-semibold shrink-0">
              Cycle {(state.completedCycles || 0) + 1}/{state.technique?.cyclesBeforeLongBreak || 4}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleCompact}
            title={isCompact ? 'Expand participant view' : 'Compact view'}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition"
          >
            {isCompact ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onExpandToMain}
            title="Open main study window"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClosePiP}
            title="Close PiP (keeps session running)"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-subtle)] transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Timer & Status */}
      <div className="py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono-timer text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)] leading-none">
            {displayTime}
          </div>
          {!isCompact && (
            <div className="text-[11px] text-[var(--text-secondary)] mt-1.5 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-[var(--accent)] shrink-0" />
              <span className="truncate">{statusText}</span>
            </div>
          )}
        </div>

        <div className="text-right shrink-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold">
            <Users className="w-3.5 h-3.5 text-[var(--success)]" />
            <span>{totalStudying}</span>
          </div>
          <div className="text-[10px] text-[var(--text-muted)] mt-1">studying now</div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-1.5 pb-2">
        {isStudying && (
          <>
            <button
              type="button"
              onClick={pauseSession}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold hover:border-[var(--border-strong)] transition"
            >
              <Pause className="w-3.5 h-3.5" />
              Pause
            </button>
            <button
              type="button"
              onClick={() => startManualBreak('short_break')}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold transition"
            >
              <Coffee className="w-3.5 h-3.5" />
              Break
            </button>
          </>
        )}

        {isBreak && (
          <button
            type="button"
            onClick={isBreakPaused ? resumeBreak : pauseBreak}
            className="flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold transition"
          >
            {isBreakPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {isBreakPaused ? 'Resume' : 'Pause'}
          </button>
        )}

        {(isPaused || isBreak) && (
          <button
            type="button"
            onClick={resumeSession}
            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold transition"
          >
            <Play className="w-3.5 h-3.5" />
            {isBreak ? 'End Break' : 'Resume'}
          </button>
        )}

        {!isIdle && (
          <button
            type="button"
            onClick={handleFinish}
            className="flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition"
            title="Finish session & open report"
          >
            <Square className="w-3 h-3" />
            Finish
          </button>
        )}

        <button
          type="button"
          onClick={onToggleSound}
          title={soundPlaying ? 'Mute ambient sounds' : 'Unmute ambient sounds'}
          className={`p-2 rounded-xl border transition ${
            soundPlaying
              ? 'bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--accent)]'
              : 'bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-muted)]'
          }`}
        >
          {soundPlaying ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Expanded Participant List */}
      {!isCompact && (
        <div className="pt-2.5 border-t border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
            <span>Studying Together</span>
            <div className="flex -space-x-1.5">
              {peers.slice(0, 5).map((p) => (
                <img
                  key={p.userId}
                  src={p.avatarUrl}
                  alt={p.displayName}
                  className="w-5 h-5 rounded-full border border-[var(--bg-elevated)] bg-[var(--bg-subtle)]"
                />
              ))}
            </div>
          </div>

          {peers.length === 0 ? (
            <div className="text-[11px] text-[var(--text-muted)] py-2 text-center">
              Quiet study room — you&apos;re setting the pace.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
              {peers.slice(0, 6).map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={p.avatarUrl}
                      alt={p.displayName}
                      className="w-6 h-6 rounded-full border border-[var(--border)] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                        {p.displayName}
                        {p.isSelf ? ' (You)' : ''}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        {p.isOnBreak ? 'On break' : p.location}
                        {p.subjectName ? ` • ${p.subjectName}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 text-[10px] font-semibold text-[var(--accent)] shrink-0">
                    <Flame className="w-3 h-3" />
                    {p.streak || 0}d
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function StudyPiPWindow({
  pipMode,
  isCompact,
  pipContainer,
  timer,
  presence,
  soundPlaying,
  onToggleSound,
  onFinishSession,
  onToggleCompact,
  onExpandToMain,
  onClosePiP,
}) {
  if (pipMode === 'closed') return null;

  const content = (
    <PiPContent
      pipMode={pipMode === 'document' && pipContainer ? 'document' : 'fallback'}
      isCompact={isCompact}
      timer={timer}
      presence={presence}
      soundPlaying={soundPlaying}
      onToggleSound={onToggleSound}
      onFinishSession={onFinishSession}
      onToggleCompact={onToggleCompact}
      onExpandToMain={onExpandToMain}
      onClosePiP={onClosePiP}
    />
  );

  if (pipMode === 'document' && pipContainer) {
    return createPortal(content, pipContainer);
  }

  // Graceful in-app floating fallback
  return (
    <div
      className={`fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 transition-all duration-200 ${
        isCompact ? 'w-72' : 'w-80 sm:w-96'
      }`}
    >
      {content}
    </div>
  );
}
