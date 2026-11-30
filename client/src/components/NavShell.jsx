import React from 'react';
import {
  Home,
  BookOpen,
  BarChart3,
  Trophy,
  User,
  Moon,
  Sun,
  Wifi,
  WifiOff,
  RefreshCw,
  Volume2,
  VolumeX,
  PictureInPicture2,
  MessageSquare,
  Download,
} from 'lucide-react';
import { formatClock } from '../utils/time';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'study', label: 'Study', icon: BookOpen },
  { id: 'social', label: 'Social', icon: MessageSquare },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'profile', label: 'Profile', icon: User },
];

export default function NavShell({
  activeTab,
  onSelectTab,
  user,
  theme,
  onToggleTheme,
  timerState,
  elapsedStudySeconds,
  isOnline,
  syncQueueCount,
  syncing,
  onSyncNow,
  soundPlaying,
  onToggleSound,
  pipMode,
  onOpenPiP,
  socialBadge = 0,
  pwa,
  children,
}) {
  const isSessionActive = timerState?.status && timerState.status !== 'idle';
  const badgeText = socialBadge > 99 ? '99+' : `+${socialBadge}`;

  return (
    <div className="relative z-10 min-h-screen flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 lg:w-72 flex-col justify-between p-4 border-r border-[var(--border)] bg-[var(--bg-card)] backdrop-blur-xl sticky top-0 h-screen overflow-y-auto shrink-0">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center justify-between px-2 pt-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center font-display font-bold text-lg shadow-sm">
                M
              </div>
              <div>
                <div className="font-display font-bold text-lg leading-none text-[var(--text-primary)]">
                  Mochi
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {theme === 'sakura' ? 'Sakura Library' : 'Obsidian Study'}
                </div>
              </div>
            </div>
            <button
              onClick={onToggleTheme}
              title={theme === 'sakura' ? 'Switch to Crimson Dark' : 'Switch to Cherry Blossom'}
              className="p-2 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent)] transition"
            >
              {theme === 'sakura' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>

          {/* Live Timer Pill if active */}
          {isSessionActive && (
            <div className="w-full p-3 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-strong)] space-y-2">
              <button
                onClick={() => onSelectTab('study')}
                className="w-full text-left transition hover:opacity-95"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
                    {timerState.status === 'break' || timerState.status === 'break_paused'
                      ? 'On Break'
                      : timerState.status === 'paused'
                      ? 'Paused'
                      : 'Studying'}
                  </span>
                  <span className="font-mono-timer text-xs font-bold text-[var(--accent)]">
                    {formatClock(elapsedStudySeconds)}
                  </span>
                </div>
                <div className="text-xs font-medium text-[var(--text-primary)] mt-1 truncate">
                  {[timerState?.subjectName, timerState?.location].filter(Boolean).join(' • ') || 'Study Session'}
                </div>
              </button>
              {onOpenPiP && pipMode === 'closed' && (
                <button
                  type="button"
                  onClick={onOpenPiP}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)] text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--border-strong)] transition"
                >
                  <PictureInPicture2 className="w-3 h-3" />
                  Pop-out PiP
                </button>
              )}
            </div>
          )}

          {/* Nav Links */}
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <item.icon className="w-4 h-4 shrink-0" />
                  <span className="flex-1 text-left">{item.label}</span>
                  {item.id === 'social' && socialBadge > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-bold">
                      {badgeText}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Status & User */}
        <div className="space-y-3 pt-4 border-t border-[var(--border)]">
          {/* Sound & Sync Bar */}
          <div className="flex items-center justify-between px-2">
            <button
              onClick={onToggleSound}
              className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg transition ${
                soundPlaying
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {soundPlaying ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundPlaying ? 'Sound On' : 'Muted'}</span>
            </button>

            <button
              onClick={onSyncNow}
              title={isOnline ? 'Local-first synced' : 'Offline mode — queued locally'}
              className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] px-2 py-1.5 rounded-lg"
            >
              {!isOnline ? (
                <WifiOff className="w-3.5 h-3.5 text-[var(--warning)]" />
              ) : (
                <Wifi className="w-3.5 h-3.5 text-[var(--success)]" />
              )}
              <span>{syncQueueCount > 0 ? `${syncQueueCount} queued` : isOnline ? 'Synced' : 'Offline'}</span>
            </button>
          </div>

          {/* Install PWA Button if available */}
          {pwa?.canInstall && (
            <button
              type="button"
              onClick={pwa.promptInstall}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--accent)] hover:opacity-90 transition"
            >
              <Download className="w-3.5 h-3.5" />
              Install Study App
            </button>
          )}

          {/* User Chip */}
          <button
            onClick={() => onSelectTab('profile')}
            className="w-full flex items-center gap-3 p-2 rounded-2xl hover:bg-[var(--bg-subtle)] transition text-left"
          >
            <img
              src={user?.avatarUrl}
              alt={user?.displayName}
              className="w-9 h-9 rounded-full object-cover border border-[var(--border)] bg-[var(--bg-subtle)]"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                {user?.displayName}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                @{user?.username}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-6">
        {/* Mobile Top Header */}
        <header className="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 py-3 border-b border-[var(--border)] bg-[var(--bg-card)] backdrop-blur-xl">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center font-display font-bold">
              M
            </div>
            <span className="font-display font-bold text-lg text-[var(--text-primary)]">Mochi</span>
          </div>
          <div className="flex items-center gap-2">
            {isSessionActive && (
              <button
                onClick={() => onSelectTab('study')}
                className="px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-mono-timer text-xs font-semibold flex items-center gap-1.5"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                {formatClock(elapsedStudySeconds)}
              </button>
            )}
            <button
              onClick={onToggleSound}
              className="p-2 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
            >
              {soundPlaying ? <Volume2 className="w-4 h-4 text-[var(--accent)]" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              onClick={onToggleTheme}
              className="p-2 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
            >
              {theme === 'sakura' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {pwa?.needRefresh && (
            <div className="mb-4 px-4 py-3 rounded-2xl surface-card border border-[var(--border-strong)] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-medium text-[var(--text-primary)]">
                A new version of Mochi Study is ready.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={pwa.dismissUpdate}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] px-2 py-1"
                >
                  Later
                </button>
                <button
                  type="button"
                  onClick={pwa.applyUpdate}
                  className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                >
                  Update Now
                </button>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav aria-label="Mobile navigation" className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--bg-elevated)]/95 backdrop-blur-xl px-2 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] flex items-center justify-around">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition ${
                active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <item.icon className={`w-5 h-5 ${active ? 'stroke-[2.25]' : ''}`} />
              <span>{item.label}</span>
              {item.id === 'social' && socialBadge > 0 && (
                <span className="absolute top-0.5 right-1 px-1 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[9px] font-bold leading-none">
                  {badgeText}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
