import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  History,
  Plus,
  CheckCircle2,
  Circle,
  Bell,
  Trash2,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import {
  formatDurationShort,
  formatHoursDecimal,
  toLocalDateKey,
  getMondayOfWeek,
} from '../utils/time';

export default function ProgressView({
  user,
  sessions,
  subjects,
  topics,
  streak,
  reminders,
  onSetReminders,
  onAddSubject,
  onAddTopic,
  onUpdateTopicStatus,
  onUpdateProfile,
  onInspectSession,
}) {
  const [subTab, setSubTab] = useState('analytics'); // 'analytics' | 'academics' | 'planner' | 'history'
  const [periodView, setPeriodView] = useState('weekly'); // 'weekly' | 'monthly'

  // Subject & topic creation forms
  const [subjName, setSubjName] = useState('');
  const [subjTarget, setSubjTarget] = useState(300);
  const [topicTitle, setTopicTitle] = useState('');
  const [topicSubjId, setTopicSubjId] = useState(subjects[0]?.id || '');
  const [topicDate, setTopicDate] = useState(toLocalDateKey(new Date()));

  useEffect(() => {
    if (!topicSubjId && subjects.length > 0) {
      setTopicSubjId(subjects[0].id);
    }
  }, [subjects, topicSubjId]);

  // Reminder form
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState('19:00');

  // Compute Analytics
  const now = new Date();
  const monday = getMondayOfWeek(now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const dayTotals = new Map();
  let monthlySec = 0;
  let totalStudySec = 0;
  let totalBreakSec = 0;

  for (const s of sessions) {
    const sec = s.verifiedStudySeconds || 0;
    const brk = s.verifiedBreakSeconds || 0;
    totalStudySec += sec;
    totalBreakSec += brk;
    const dKey = toLocalDateKey(s.startedAt);
    dayTotals.set(dKey, (dayTotals.get(dKey) || 0) + sec);
    if (new Date(s.startedAt) >= monthStart) {
      monthlySec += sec;
    }
  }

  let bestDayKey = null;
  let bestDaySec = 0;
  for (const [k, v] of dayTotals.entries()) {
    if (v > bestDaySec) {
      bestDaySec = v;
      bestDayKey = k;
    }
  }

  const avgSessionSec = sessions.length > 0 ? Math.round(totalStudySec / sessions.length) : 0;
  const breakRatioPct =
    totalStudySec > 0 ? Math.round((totalBreakSec / (totalStudySec + totalBreakSec)) * 100) : 0;

  const completedTopicsCount = topics.filter((t) => t.status === 'completed').length;
  const remainingTopicsCount = topics.length - completedTopicsCount;

  // Chart data
  const chartBars = [];
  if (periodView === 'weekly') {
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const key = toLocalDateKey(d);
      chartBars.push({ label: labels[i], seconds: dayTotals.get(key) || 0, key });
    }
  } else {
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = toLocalDateKey(d);
      chartBars.push({ label: String(d.getDate()), seconds: dayTotals.get(key) || 0, key });
    }
  }
  const maxBarSec = Math.max(3600, ...chartBars.map((b) => b.seconds));

  // Subject breakdown
  const subjectTotals = new Map();
  for (const s of sessions) {
    const name = s.subjectName || 'General Study';
    subjectTotals.set(name, (subjectTotals.get(name) || 0) + (s.verifiedStudySeconds || 0));
  }
  const subjectBreakdown = [...subjectTotals.entries()]
    .map(([name, sec]) => ({ name, sec }))
    .sort((a, b) => b.sec - a.sec);

  // 12-week heatmap (84 days)
  const heatmapDays = [];
  for (let i = 83; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = toLocalDateKey(d);
    heatmapDays.push({ key, sec: dayTotals.get(key) || 0 });
  }

  const handleCreateSubject = (e) => {
    e.preventDefault();
    if (!subjName.trim()) return;
    const colors = ['#C87D87', '#8B263E', '#D97706', '#059669', '#6366F1'];
    const created = onAddSubject(subjName, colors[subjects.length % colors.length], Number(subjTarget) || 300);
    setSubjName('');
    if (!topicSubjId && created) setTopicSubjId(created.id);
  };

  const handleCreateTopic = (e) => {
    e.preventDefault();
    const targetSubj = topicSubjId || subjects[0]?.id;
    if (!topicTitle.trim() || !targetSubj) return;
    onAddTopic(targetSubj, topicTitle, topicDate || null);
    setTopicTitle('');
  };

  const handleAddReminder = async (e) => {
    e.preventDefault();
    if (!remTitle.trim()) return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {}
    }
    onSetReminders([
      ...reminders,
      { id: `rem_${Date.now()}`, title: remTitle.trim(), time: remTime, enabled: true },
    ]);
    setRemTitle('');
  };

  return (
    <div className="space-y-6">
      {/* Header + Sub-nav */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
            Progress &amp; Planning
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Understand what you studied, what you completed, and what remains.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]">
          {[
            { id: 'analytics', label: 'Analytics', icon: BarChart3 },
            { id: 'academics', label: 'Subjects & Topics', icon: BookOpen },
            { id: 'planner', label: 'Study Planner', icon: Calendar },
            { id: 'history', label: 'Session History', icon: History },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ANALYTICS TAB */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs text-[var(--text-muted)]">This Month</div>
              <div className="text-2xl font-bold text-[var(--text-primary)] mt-1">
                {formatHoursDecimal(monthlySec)}h
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{streak}d current streak</div>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Most Productive Day</div>
              <div className="text-xl font-bold text-[var(--text-primary)] mt-1">
                {bestDayKey || '—'}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {bestDaySec > 0 ? formatDurationShort(bestDaySec) : 'No sessions yet'}
              </div>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Avg Session / Break Ratio</div>
              <div className="text-2xl font-bold text-[var(--text-primary)] mt-1">
                {formatDurationShort(avgSessionSec)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {breakRatioPct}% break time
              </div>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Academic Goals</div>
              <div className="text-2xl font-bold text-[var(--text-primary)] mt-1">
                {completedTopicsCount} <span className="text-sm font-normal text-[var(--text-muted)]">/ {topics.length}</span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {remainingTopicsCount} remaining
              </div>
            </div>
          </div>

          {/* Study Graph + Subject Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 surface-card rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Verified Study Hours
                </h3>
                <div className="flex rounded-xl p-0.5 bg-[var(--bg-subtle)] border border-[var(--border)] text-xs">
                  <button
                    onClick={() => setPeriodView('weekly')}
                    className={`px-3 py-1 rounded-lg font-medium ${
                      periodView === 'weekly' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Weekly
                  </button>
                  <button
                    onClick={() => setPeriodView('monthly')}
                    className={`px-3 py-1 rounded-lg font-medium ${
                      periodView === 'monthly' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    30 Days
                  </button>
                </div>
              </div>

              <div className="h-52 flex items-end gap-1.5 pt-4">
                {chartBars.map((b) => {
                  const pct = Math.max(4, Math.round((b.seconds / maxBarSec) * 100));
                  return (
                    <div key={b.key} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
                      <div className="text-[10px] font-mono-timer text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition">
                        {formatHoursDecimal(b.seconds)}h
                      </div>
                      <div
                        className="w-full rounded-t-lg transition-all bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
                        style={{ height: `${b.seconds === 0 ? 4 : pct}%`, opacity: b.seconds === 0 ? 0.18 : 0.85 }}
                        title={`${b.key}: ${formatDurationShort(b.seconds)}`}
                      />
                      <span className="text-[10px] text-[var(--text-muted)]">{b.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 surface-card rounded-3xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Subject-wise Breakdown
              </h3>
              {subjectBreakdown.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] py-8 text-center">
                  Complete a study session to see your subject distribution.
                </div>
              ) : (
                <div className="space-y-3">
                  {subjectBreakdown.map((item) => {
                    const pct = totalStudySec > 0 ? Math.round((item.sec / totalStudySec) * 100) : 0;
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-[var(--text-primary)]">{item.name}</span>
                          <span className="text-[var(--text-muted)] font-mono-timer">
                            {formatDurationShort(item.sec)} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[var(--ring-track)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 12-week Consistency Heatmap */}
          <div className="surface-card rounded-3xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                12-Week Study Consistency
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">Each square = 1 day</span>
            </div>
            <div className="grid grid-cols-12 sm:grid-cols-21 md:grid-flow-col md:grid-rows-7 gap-1.5">
              {heatmapDays.map((d) => {
                const mins = d.sec / 60;
                const opacity =
                  mins === 0 ? 0.1 : mins < 30 ? 0.3 : mins < 90 ? 0.55 : mins < 180 ? 0.8 : 1;
                return (
                  <div
                    key={d.key}
                    title={`${d.key}: ${formatDurationShort(d.sec)}`}
                    className="w-3.5 h-3.5 rounded-[4px] bg-[var(--accent)] transition"
                    style={{ opacity }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ACADEMIC PROGRESS TAB */}
      {subTab === 'academics' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Add Subject & Topic */}
          <div className="lg:col-span-4 space-y-4">
            <form onSubmit={handleCreateSubject} className="surface-card rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Add Subject</h3>
              <input
                type="text"
                required
                value={subjName}
                onChange={(e) => setSubjName(e.target.value)}
                placeholder="e.g. Linear Algebra"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
              />
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[var(--text-muted)]">Weekly target (min):</span>
                <input
                  type="number"
                  min={30}
                  max={3000}
                  value={subjTarget}
                  onChange={(e) => setSubjTarget(e.target.value)}
                  className="w-20 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] font-mono-timer"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Add Subject
              </button>
            </form>

            {subjects.length > 0 && (
              <form onSubmit={handleCreateTopic} className="surface-card rounded-3xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">Add Study Topic</h3>
                <select
                  value={topicSubjId || subjects[0]?.id}
                  onChange={(e) => setTopicSubjId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={topicTitle}
                  onChange={(e) => setTopicTitle(e.target.value)}
                  placeholder="Topic or chapter name..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                />
                <input
                  type="date"
                  value={topicDate}
                  onChange={(e) => setTopicDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--accent)] text-xs font-semibold"
                >
                  + Add Topic to Syllabus
                </button>
              </form>
            )}
          </div>

          {/* Subjects & Topics List */}
          <div className="lg:col-span-8 space-y-4">
            {subjects.length === 0 ? (
              <div className="surface-card rounded-3xl p-8 text-center text-xs text-[var(--text-muted)]">
                Add your first subject on the left to track syllabus topics and weekly targets.
              </div>
            ) : (
              subjects.map((subj) => {
                const subTopics = topics.filter((t) => t.subjectId === subj.id);
                const done = subTopics.filter((t) => t.status === 'completed').length;
                const pct = subTopics.length > 0 ? Math.round((done / subTopics.length) * 100) : 0;
                const subjWeekSec = sessions
                  .filter((s) => s.subjectId === subj.id && new Date(s.startedAt) >= monday)
                  .reduce((sum, s) => sum + (s.verifiedStudySeconds || 0), 0);

                return (
                  <div key={subj.id} className="surface-card rounded-3xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold text-[var(--text-primary)]">{subj.name}</h4>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          This week: {formatDurationShort(subjWeekSec)} / {formatDurationShort((subj.weeklyTargetMinutes || 300) * 60)} target
                        </div>
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                        {done}/{subTopics.length} topics ({pct}%)
                      </span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[var(--ring-track)] overflow-hidden">
                      <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {subTopics.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                        >
                          <button
                            onClick={() =>
                              onUpdateTopicStatus(t.id, t.status === 'completed' ? 'pending' : 'completed')
                            }
                            className="flex items-center gap-2 text-left flex-1"
                          >
                            {t.status === 'completed' ? (
                              <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
                            ) : (
                              <Circle className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                            )}
                            <span className={t.status === 'completed' ? 'line-through opacity-70' : ''}>
                              {t.title}
                            </span>
                          </button>
                          {t.carriedForwardCount > 0 && t.status !== 'completed' && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                              Carried ×{t.carriedForwardCount}
                            </span>
                          )}
                          {t.plannedDate && (
                            <span className="text-[10px] text-[var(--text-muted)]">{t.plannedDate}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* STUDY PLANNER TAB */}
      {subTab === 'planner' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 surface-card rounded-3xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Daily &amp; Weekly Targets (Planned vs Actual)
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Daily Goal (minutes)</label>
                <input
                  type="number"
                  min={15}
                  max={960}
                  defaultValue={user?.dailyGoalMinutes || 180}
                  onBlur={(e) => onUpdateProfile({ dailyGoalMinutes: Number(e.target.value) || 180 })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-sm font-mono-timer"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Weekly Goal (minutes)</label>
                <input
                  type="number"
                  min={60}
                  max={6720}
                  defaultValue={user?.weeklyGoalMinutes || 1260}
                  onBlur={(e) => onUpdateProfile({ weeklyGoalMinutes: Number(e.target.value) || 1260 })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-sm font-mono-timer"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">Subject Targets This Week</div>
              {subjects.map((subj) => {
                const actualMin = Math.round(
                  sessions
                    .filter((s) => s.subjectId === subj.id && new Date(s.startedAt) >= monday)
                    .reduce((sum, s) => sum + (s.verifiedStudySeconds || 0), 0) / 60
                );
                const targetMin = subj.weeklyTargetMinutes || 300;
                const pct = Math.min(100, Math.round((actualMin / targetMin) * 100));
                return (
                  <div key={subj.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span>{subj.name}</span>
                      <span className="font-mono-timer text-[var(--text-muted)]">
                        {actualMin}m / {targetMin}m
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[var(--ring-track)] overflow-hidden">
                      <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-6 surface-card rounded-3xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[var(--accent)]" />
              Study Reminders
            </h3>
            <form onSubmit={handleAddReminder} className="flex gap-2">
              <input
                type="text"
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Evening review session..."
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
              />
              <input
                type="time"
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
                className="px-2.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-mono-timer"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
              >
                Add
              </button>
            </form>

            <div className="space-y-2">
              {reminders.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] py-4 text-center">
                  No reminders set yet.
                </div>
              ) : (
                reminders.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">{r.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono-timer">{r.time}</div>
                    </div>
                    <button
                      onClick={() => onSetReminders(reminders.filter((x) => x.id !== r.id))}
                      className="p-1.5 text-[var(--text-muted)] hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SESSION HISTORY TAB */}
      {subTab === 'history' && (
        <div className="space-y-3">
          {sessions.length === 0 ? (
            <div className="surface-card rounded-3xl p-8 text-center text-xs text-[var(--text-muted)]">
              No verified sessions recorded yet. Start studying in The Library!
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id || s.clientSessionId}
                onClick={() => onInspectSession(s)}
                className="surface-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer hover:border-[var(--border-strong)] transition"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text-primary)]">{s.subjectName}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                      {s.location}
                    </span>
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--success)]" title="Server-verified timestamps" />
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {new Date(s.startedAt).toLocaleString()} • {s.techniqueName}
                  </div>
                  {s.notes && (
                    <p className="text-xs text-[var(--text-secondary)] line-clamp-1">{s.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-4 text-right">
                  <div>
                    <div className="font-mono-timer text-sm font-bold text-[var(--accent)] flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {formatDurationShort(s.verifiedStudySeconds)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Break: {formatDurationShort(s.verifiedBreakSeconds)}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
