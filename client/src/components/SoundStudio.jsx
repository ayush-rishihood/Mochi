import React from 'react';
import {
  Volume2,
  VolumeX,
  Play,
  Pause,
  CloudRain,
  Flame,
  Trees,
  Headphones,
  BookOpen,
  Radio,
  Sparkles,
  Waves,
} from 'lucide-react';
import { SOUND_CATALOG } from '../utils/audioEngine';

const ICONS = {
  sakura_breeze: Sparkles,
  brown: Waves,
  pink: Radio,
  white: Radio,
  rain: CloudRain,
  library: BookOpen,
  fireplace: Flame,
  lofi: Headphones,
  forest: Trees,
  ambient: Sparkles,
};

export default function SoundStudio({
  trackStates,
  masterVolume,
  isPlaying,
  onToggleTrack,
  onTrackVolume,
  onMasterVolume,
  onTogglePlayAll,
}) {
  const activeCount = Object.values(trackStates).filter((t) => t.active).length;

  return (
    <div className="surface-card rounded-3xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Headphones className="w-4 h-4 text-[var(--accent)]" />
            Study Soundscapes
            {activeCount > 0 && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-medium">
                {activeCount} active
              </span>
            )}
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Layer multiple offline-ready ambient sounds for deep concentration.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-[var(--bg-subtle)] px-3 py-1.5 rounded-xl border border-[var(--border)]">
            {masterVolume === 0 ? (
              <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" />
            )}
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={masterVolume}
              onChange={(e) => onMasterVolume(Number(e.target.value))}
              aria-label="Master volume"
              className="w-20 accent-[var(--accent)] cursor-pointer"
            />
          </div>

          <button
            onClick={onTogglePlayAll}
            disabled={activeCount === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold disabled:opacity-40 transition"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {SOUND_CATALOG.map((item) => {
          const st = trackStates[item.id] || { active: false, volume: 0.7 };
          const Icon = ICONS[item.id] || Waves;
          return (
            <div
              key={item.id}
              className={`rounded-2xl p-3 border transition ${
                st.active
                  ? 'bg-[var(--accent-soft)]/70 border-[var(--border-strong)]'
                  : 'bg-[var(--bg-subtle)]/70 border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <button
                type="button"
                onClick={() => onToggleTrack(item.id)}
                className="w-full flex items-start gap-2.5 text-left"
              >
                <div
                  className={`p-2 rounded-xl shrink-0 transition ${
                    st.active
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {item.name}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                      {item.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                    {item.desc}
                  </p>
                </div>
              </button>

              {st.active && (
                <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex items-center gap-2">
                  <span className="text-[10px] text-[var(--text-muted)] w-7">Vol</span>
                  <input
                    type="range"
                    min="0.05"
                    max="1"
                    step="0.05"
                    value={st.volume}
                    onChange={(e) => onTrackVolume(item.id, Number(e.target.value))}
                    className="flex-1 accent-[var(--accent)] cursor-pointer h-1"
                  />
                  <span className="text-[10px] font-mono-timer text-[var(--text-secondary)] w-7 text-right">
                    {Math.round(st.volume * 100)}%
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
