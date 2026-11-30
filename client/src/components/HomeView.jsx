import React from 'react';
import {
  BookOpen,
  Flame,
  Target,
  Clock,
  ArrowRight,
  Users,
  CheckCircle2,
  Circle,
  Calendar,
} from 'lucide-react';
import { formatDurationShort, toLocalDateKey, getMondayOfWeek } from '../utils/time';

export default function HomeView({
  user,
  sessions = [],
  subjects = [],
  topics = [],
  streak = 0,
  presence = {},
  onGoToStudy,
  onGoToProgress,
  onToggleTopic,
}) {
  const todayKey = toLocalDateKey(new Date());
  const mondayMs = getMondayOfWeek(new Date()).getTime();

  const todaySec = sessions
    .filter((s) => toLocalDateKey(s.startedAt) === todayKey)
    .reduce((sum, s) => sum + (s.verifiedStudySeconds || 0), 0);

  const weeklySec = sessions
    .filter((s) => new Date(s.startedAt).getTime() >= mondayMs)
    .reduce((sum, s) => sum + (s.verifiedStudySeconds || 0), 0);

  const dailyGoalSec = (user?.dailyGoalMinutes || 180) * 60;
  const weeklyGoalSec = (user?.weeklyGoalMinutes || 1260) * 60;
  const dailyPct = Math.min(100, Math.round((todaySec / Math.max(1, dailyGoalSec)) * 100));
  const weeklyPct = Math.min(100, Math.round((weeklySec / Math.max(1, weeklyGoalSec)) * 100));

  const pendingTopics = topics.filter((t) => t.status !== 'completed').slice(0, 6);

  // Daily goal ring
  const r = 46;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - dailyPct / 100);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="surface-card rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--text-primary)]">
            Welcome back, {(user?.displayName || user?.username || 'Student').split(' ')[0]}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] max-w-xl">
            {(presence.friendsStudying?.length || 0) > 0
              ? `${presence.friendsStudying.length} of your ${presence.friendsStudying.length === 1 ? 'friend is' : 'friends are'} studying right now. Take your seat in The Library.`
              : `${presence.totalStudying || 0} ${(presence.totalStudying || 0) === 1 ? 'student is' : 'students are'} focused in The Library right now.`}
          </p>
        </div>

        <button
          onClick={onGoToStudy}
          className="px-6 py-3.5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-semibold text-sm flex items-center justify-center gap-2 shadow-md shrink-0 transition"
        >
          <BookOpen className="w-4 h-4" />
          Enter The Library
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Key Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Daily Goal Ring Card */}
        <div className="surface-card rounded-3xl p-5 flex items-center gap-4">
          <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
            <svg className="w-24 h-24 -rotate-90" viewBox="0 0 108 108">
              <circle cx="54" cy="54" r={r} fill="none" stroke="var(--ring-track)" strokeWidth="8" />
              <circle
                cx="54"
                cy="54"
                r={r}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={offset}
              />
            </svg>
            <span className="absolute font-mono-timer text-sm font-bold text-[var(--text-primary)]">
              {dailyPct}%
            </span>
          </div>
          <div>
            <div className="text-xs font-medium text-[var(--text-muted)]">Today's Goal</div>
            <div className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
              {formatDurationShort(todaySec)}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              of {formatDurationShort(dailyGoalSec)} target
            </div>
          </div>
        </div>

        {/* Streak */}
        <div className="surface-card rounded-3xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Current Streak</span>
            <Flame className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div>
            <div className="text-3xl font-bold text-[var(--text-primary)] mt-2">
              {streak} <span className="text-base font-medium text-[var(--text-secondary)]">days</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-1">
              {todaySec >= 60 ? 'Today is secured ✓' : 'Study 1m+ today to extend'}
            </div>
          </div>
        </div>

        {/* Planned vs Actual Weekly */}
        <div className="surface-card rounded-3xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Weekly Target</span>
            <Target className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div>
            <div className="text-xl font-bold text-[var(--text-primary)] mt-2">
              {formatDurationShort(weeklySec)}{' '}
              <span className="text-xs font-normal text-[var(--text-muted)]">
                / {formatDurationShort(weeklyGoalSec)}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[var(--ring-track)] mt-2.5 overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all"
                style={{ width: `${weeklyPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Sessions Count */}
        <div className="surface-card rounded-3xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Verified Sessions</span>
            <Clock className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div>
            <div className="text-3xl font-bold text-[var(--text-primary)] mt-2">
              {sessions.length}
            </div>
            <button
              onClick={onGoToProgress}
              className="text-[11px] font-semibold text-[var(--accent)] hover:underline mt-1"
            >
              View full analytics →
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 2-Column: Friends Live & Upcoming Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Friends Currently Studying */}
        <div className="lg:col-span-6 surface-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--accent)]" />
              Friends Studying Now
            </h2>
            <span className="text-xs text-[var(--success)] font-medium">
              {presence.friendsStudying?.length || 0} online
            </span>
          </div>

          {(!presence.friendsStudying || presence.friendsStudying.length === 0) ? (
            <div className="rounded-2xl bg-[var(--bg-subtle)] p-6 text-center space-y-2">
              <p className="text-xs text-[var(--text-secondary)]">
                No friends are live at this exact moment. Be the first to set the pace!
              </p>
              <button
                onClick={onGoToStudy}
                className="text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                Start a session →
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {presence.friendsStudying.map((f) => (
                <div
                  key={f.userId}
                  className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={f.avatarUrl}
                      alt={f.displayName}
                      className="w-9 h-9 rounded-full border border-[var(--border)]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {f.displayName}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {f.isOnBreak ? 'On a short break' : `Studying in ${f.location}`}
                        {f.subjectName ? ` • ${f.subjectName}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={onGoToStudy}
                    className="px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold shrink-0 hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] transition"
                  >
                    Join
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming & Carried-Forward Topics */}
        <div className="lg:col-span-6 surface-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--accent)]" />
              Upcoming &amp; Carried Topics
            </h2>
            <button
              onClick={onGoToProgress}
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              Open Planner
            </button>
          </div>

          {pendingTopics.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
              All planned topics are completed! Add new goals in the Progress &amp; Planner tab.
            </div>
          ) : (
            <div className="space-y-2">
              {pendingTopics.map((t) => {
                const subj = subjects.find((s) => s.id === t.subjectId);
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                  >
                    <button
                      onClick={() => onToggleTopic(t.id, 'completed')}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                    >
                      {t.status === 'completed' ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {subj?.name || 'General'}
                          {t.plannedDate ? ` • Due ${t.plannedDate}` : ''}
                        </div>
                      </div>
                    </button>
                    {t.carriedForwardCount > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-semibold shrink-0">
                        Carried ×{t.carriedForwardCount}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
