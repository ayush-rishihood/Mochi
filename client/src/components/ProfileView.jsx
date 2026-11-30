import React, { useState, useEffect, useCallback } from 'react';
import {
  Award,
  Flame,
  Clock,
  Calendar,
  MapPin,
  Settings,
  Shield,
  Sliders,
  LogOut,
  Trash2,
  Plus,
  Check,
  Users,
  Globe,
  Volume2,
  Bell,
  Ban,
} from 'lucide-react';
import { formatDurationShort, toLocalDateKey } from '../utils/time';
import { JAPANESE_AVATARS } from '../utils/avatars';
import { studyApi } from '../services/studyApi';

export default function ProfileView({
  user,
  sessions,
  streak,
  theme,
  onSetTheme,
  techniques,
  onSaveTechnique,
  onDeleteTechnique,
  onUpdateProfile,
  onLogout,
  onDeleteAccount,
  masterVolume,
  onMasterVolume,
}) {
  const [tab, setTab] = useState('overview'); // 'overview' | 'settings'
  const [username, setUsername] = useState(user?.username || '');
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [preferredLocation, setPreferredLocation] = useState(user?.preferredLocation || 'Library');
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(user?.dailyGoalMinutes || 180);
  const [weeklyGoalMinutes, setWeeklyGoalMinutes] = useState(user?.weeklyGoalMinutes || 1260);
  const [defaultTimerMode, setDefaultTimerMode] = useState(user?.defaultTimerMode || 'pomodoro');
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState('');

  const [friends, setFriends] = useState([]);
  const [joinedCommunities, setJoinedCommunities] = useState([]);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadSocialAndBlocks = useCallback(async () => {
    try {
      const [frRes, commRes, blkRes] = await Promise.all([
        studyApi.getFriendsData().catch(() => ({ friends: [] })),
        studyApi.listCommunities({ filter: 'joined' }).catch(() => ({ communities: [] })),
        studyApi.listBlockedUsers().catch(() => ({ blockedUsers: [] })),
      ]);
      setFriends(frRes.friends || []);
      setJoinedCommunities(commRes.communities || []);
      setBlockedUsers(blkRes.blockedUsers || []);
    } catch {}
  }, []);

  useEffect(() => {
    loadSocialAndBlocks();
  }, [loadSocialAndBlocks]);

  useEffect(() => {
    setUsername(user?.username || '');
    setDisplayName(user?.displayName || '');
    setBio(user?.bio || '');
    setPreferredLocation(user?.preferredLocation || 'Library');
    setDailyGoalMinutes(user?.dailyGoalMinutes || 180);
    setWeeklyGoalMinutes(user?.weeklyGoalMinutes || 1260);
    setDefaultTimerMode(user?.defaultTimerMode || 'pomodoro');
  }, [user?.id]);

  const [newTech, setNewTech] = useState({
    name: '',
    studyMinutes: 45,
    shortBreakMinutes: 10,
    longBreakMinutes: 20,
    cyclesBeforeLongBreak: 3,
    autoTransition: true,
  });

  // Compute profile stats directly from local-first sessions
  const totalSec = sessions.reduce((s, x) => s + (x.verifiedStudySeconds || 0), 0);
  const weekStart = new Date();
  const day = weekStart.getDay();
  weekStart.setDate(weekStart.getDate() + (day === 0 ? -6 : 1 - day));
  weekStart.setHours(0, 0, 0, 0);

  const weeklySec = sessions
    .filter((s) => new Date(s.startedAt) >= weekStart)
    .reduce((s, x) => s + (x.verifiedStudySeconds || 0), 0);

  const dayMap = new Map();
  for (const s of sessions) {
    const k = toLocalDateKey(s.startedAt);
    dayMap.set(k, (dayMap.get(k) || 0) + (s.verifiedStudySeconds || 0));
  }
  let bestDayKey = '—';
  let bestDaySec = 0;
  for (const [k, v] of dayMap.entries()) {
    if (v > bestDaySec) {
      bestDaySec = v;
      bestDayKey = k;
    }
  }
  const avgDailySec = Math.round(totalSec / Math.max(1, dayMap.size));

  const achievements = [
    { id: 'first', title: 'First Focus', desc: 'Complete your first verified session', unlocked: sessions.length >= 1 },
    { id: 'streak3', title: 'Three-Day Rhythm', desc: 'Maintain a 3-day study streak', unlocked: streak >= 3 },
    { id: 'streak7', title: 'Week of Discipline', desc: 'Maintain a 7-day study streak', unlocked: streak >= 7 },
    { id: 'hrs10', title: '10-Hour Scholar', desc: 'Accumulate 10+ verified study hours', unlocked: totalSec >= 36000 },
    { id: 'hrs25', title: 'Deep Immersion', desc: 'Accumulate 25+ verified study hours', unlocked: totalSec >= 90000 },
    { id: 'cycles10', title: 'Pomodoro Rhythm', desc: 'Complete 10+ Pomodoro cycles', unlocked: sessions.reduce((a, s) => a + (s.completedCycles || 0), 0) >= 10 },
  ];

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    setSaveError('');
    try {
      await onUpdateProfile({
        username,
        displayName,
        bio,
        preferredLocation,
        dailyGoalMinutes: Number(dailyGoalMinutes) || 180,
        weeklyGoalMinutes: Number(weeklyGoalMinutes) || 1260,
        defaultTimerMode,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setSaveError(err.message || 'Could not update profile');
    }
  };

  const handleUnblock = async (targetUserId) => {
    try {
      await studyApi.blockUser(targetUserId, false);
      setBlockedUsers((prev) => prev.filter((b) => b.userId !== targetUserId));
    } catch {}
  };

  const handleToggleNotifications = async (enabled) => {
    if (enabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {}
    }
    onUpdateProfile({ notificationsEnabled: enabled });
  };

  const handleAddTechnique = (e) => {
    e.preventDefault();
    if (!newTech.name.trim()) return;
    onSaveTechnique({
      ...newTech,
      mode: 'pomodoro',
      studyMinutes: Number(newTech.studyMinutes) || 25,
      shortBreakMinutes: Number(newTech.shortBreakMinutes) || 5,
      longBreakMinutes: Number(newTech.longBreakMinutes) || 15,
      cyclesBeforeLongBreak: Number(newTech.cyclesBeforeLongBreak) || 4,
    });
    setNewTech({
      name: '',
      studyMinutes: 45,
      shortBreakMinutes: 10,
      longBreakMinutes: 20,
      cyclesBeforeLongBreak: 3,
      autoTransition: true,
    });
  };

  const privacy = user?.privacy || { showLiveStatus: true, showSubject: true, onLeaderboard: true };

  return (
    <div className="space-y-6">
      {/* Profile Header */}
      <div className="surface-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src={user?.avatarUrl}
            alt={user?.displayName}
            className="w-16 h-16 rounded-full border-2 border-[var(--border-strong)] bg-[var(--bg-subtle)]"
          />
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {user?.displayName}
            </h1>
            <div className="text-xs text-[var(--text-muted)]">
              @{user?.username} • Prefers {user?.preferredLocation || 'Library'}
            </div>
            {user?.bio && (
              <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-lg">{user.bio}</p>
            )}
          </div>
        </div>

        <div className="inline-flex p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold">
          <button
            onClick={() => setTab('overview')}
            className={`px-4 py-2 rounded-xl transition ${
              tab === 'overview' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setTab('settings')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl transition ${
              tab === 'settings' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" /> Settings
          </button>
        </div>
      </div>

      {tab === 'overview' ? (
        <div className="space-y-6">
          {/* Stats Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { icon: Flame, label: 'Current Streak', value: `${streak} days` },
              { icon: Clock, label: 'Lifetime Hours', value: formatDurationShort(totalSec) },
              { icon: Calendar, label: 'Weekly Study', value: formatDurationShort(weeklySec) },
              { icon: Clock, label: 'Avg Daily', value: formatDurationShort(avgDailySec) },
              { icon: MapPin, label: 'Best Study Day', value: bestDaySec > 0 ? `${formatDurationShort(bestDaySec)}` : '—', sub: bestDayKey },
            ].map((stat) => (
              <div key={stat.label} className="surface-card rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>{stat.label}</span>
                  <stat.icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                </div>
                <div className="text-xl font-bold text-[var(--text-primary)] mt-1.5">
                  {stat.value}
                </div>
                {stat.sub && <div className="text-[10px] text-[var(--text-muted)]">{stat.sub}</div>}
              </div>
            ))}
          </div>

          {/* Achievements */}
          <div className="surface-card rounded-3xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Award className="w-4 h-4 text-[var(--accent)]" />
              Achievements
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {achievements.map((a) => (
                <div
                  key={a.id}
                  className={`p-4 rounded-2xl border transition ${
                    a.unlocked
                      ? 'bg-[var(--accent-soft)]/60 border-[var(--border-strong)]'
                      : 'bg-[var(--bg-subtle)]/50 border-[var(--border)] opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--text-primary)]">{a.title}</span>
                    {a.unlocked && <Check className="w-4 h-4 text-[var(--success)]" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">{a.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Friends & Joined Communities */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="surface-card rounded-3xl p-6 space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Users className="w-4 h-4 text-[var(--accent)]" />
                Friends ({friends.length})
              </h2>
              {friends.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No friends added yet. Visit Social &amp; Community to connect with study peers.
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {friends.map((f) => (
                    <div key={f.id} className="flex items-center justify-between p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]">
                      <div className="flex items-center gap-2.5">
                        <img src={f.avatarUrl} alt={f.displayName} className="w-8 h-8 rounded-full border border-[var(--border)]" />
                        <div>
                          <div className="text-xs font-bold text-[var(--text-primary)]">{f.displayName}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">@{f.username}</div>
                        </div>
                      </div>
                      {f.isStudyingNow && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-semibold">
                          Studying
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="surface-card rounded-3xl p-6 space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Globe className="w-4 h-4 text-[var(--accent)]" />
                Joined Communities ({joinedCommunities.length})
              </h2>
              {joinedCommunities.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  You haven&apos;t joined any communities yet. Explore or create one in Social!
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {joinedCommunities.map((c) => (
                    <div key={c.id} className="flex items-center justify-between p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]">
                      <div className="flex items-center gap-2.5">
                        <img src={c.avatarUrl} alt={c.name} className="w-8 h-8 rounded-xl border border-[var(--border)]" />
                        <div>
                          <div className="text-xs font-bold text-[var(--text-primary)]">{c.name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {c.category} • {c.memberCount} members
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-semibold capitalize">
                        {c.myRole}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Theme Switcher & Account */}
          <div className="lg:col-span-6 space-y-6">
            <div className="surface-card rounded-3xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Visual Theme</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onSetTheme('sakura');
                    onUpdateProfile({ theme: 'sakura' });
                  }}
                  className={`p-4 rounded-2xl border text-left transition ${
                    theme === 'sakura'
                      ? 'border-[#8B263E] bg-[#FDF8F6] text-[#2B141A] ring-2 ring-[#8B263E]/25'
                      : 'border-[var(--border)] bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#F2B5C0] border border-[#8B263E]" />
                    <span className="text-xs font-bold">Cherry Blossom</span>
                  </div>
                  <p className="text-[11px] opacity-75 mt-1">
                    Warm ivory, muted rose, burgundy &amp; drifting sakura petals.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSetTheme('crimson');
                    onUpdateProfile({ theme: 'crimson' });
                  }}
                  className={`p-4 rounded-2xl border text-left transition ${
                    theme === 'crimson'
                      ? 'border-[#E11D48] bg-[#0B0B0E] text-[#F5F2F3] ring-2 ring-[#E11D48]/30'
                      : 'border-[var(--border)] bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#C9182B] border border-white/20" />
                    <span className="text-xs font-bold">Dark Crimson</span>
                  </div>
                  <p className="text-[11px] opacity-75 mt-1">
                    Obsidian black, dark charcoal &amp; controlled crimson accents.
                  </p>
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveAccount} className="surface-card rounded-3xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Account Settings</h3>
              {saveError && (
                <div className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-500">
                  {saveError}
                </div>
              )}
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-2">
                  Japanese Avatar Collection
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {JAPANESE_AVATARS.map((av) => {
                    const selected = user?.avatarId === av.id || user?.avatarUrl === av.url;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => onUpdateProfile({ avatarId: av.id })}
                        title={av.name}
                        className={`p-1 rounded-xl border transition flex items-center justify-center ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/25'
                            : 'border-[var(--border)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <img src={av.url} alt={av.name} className="w-9 h-9 rounded-full" />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Username</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Display Name</label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Bio</label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Preferred Location</label>
                  <select
                    value={preferredLocation}
                    onChange={(e) => setPreferredLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  >
                    <option value="Library">Library</option>
                    <option value="Hostel / Room">Hostel / Room</option>
                    <option value="Classroom">Classroom</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Default Study Mode</label>
                  <select
                    value={defaultTimerMode}
                    onChange={(e) => setDefaultTimerMode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  >
                    <option value="pomodoro">Pomodoro</option>
                    <option value="countdown">Countdown</option>
                    <option value="stopwatch">Stopwatch</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Daily Goal (min)</label>
                  <input
                    type="number"
                    min={15}
                    max={960}
                    value={dailyGoalMinutes}
                    onChange={(e) => setDailyGoalMinutes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Weekly Goal (min)</label>
                  <input
                    type="number"
                    min={60}
                    max={6720}
                    value={weeklyGoalMinutes}
                    onChange={(e) => setWeeklyGoalMinutes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={onLogout}
                    className="flex items-center gap-1.5 text-xs font-semibold text-red-500 hover:underline"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                  {onDeleteAccount && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="text-xs font-semibold text-[var(--text-muted)] hover:text-red-500"
                    >
                      Delete Account
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                >
                  {savedNotice ? 'Saved ✓' : 'Save Profile'}
                </button>
              </div>
              {confirmDelete && (
                <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 space-y-2 text-xs">
                  <p className="text-red-500 font-semibold">
                    Permanently delete your account and all study history? This cannot be undone.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onDeleteAccount}
                      className="px-3 py-1.5 rounded-xl bg-red-500 text-white font-semibold"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>

          {/* Privacy & Custom Techniques */}
          <div className="lg:col-span-6 space-y-6">
            <div className="surface-card rounded-3xl p-6 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Shield className="w-4 h-4 text-[var(--accent)]" />
                Privacy Settings
              </h3>
              {[
                { key: 'showLiveStatus', label: 'Show live study status & location to peers' },
                { key: 'showSubject', label: 'Show current subject while studying' },
                { key: 'onLeaderboard', label: 'Appear on community leaderboard rankings' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs cursor-pointer"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={privacy[item.key] !== false}
                    onChange={(e) =>
                      onUpdateProfile({
                        privacy: { ...privacy, [item.key]: e.target.checked },
                      })
                    }
                    className="accent-[var(--accent)] w-4 h-4"
                  />
                </label>
              ))}
            </div>

            <div className="surface-card rounded-3xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[var(--accent)]" />
                Custom Pomodoro Techniques
              </h3>
              <div className="space-y-2">
                {techniques.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">{t.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {t.studyMinutes}m study / {t.shortBreakMinutes}m short / {t.longBreakMinutes}m long • {t.cyclesBeforeLongBreak} cycles
                      </div>
                    </div>
                    {!t.isPreset && (
                      <button
                        onClick={() => onDeleteTechnique(t.id)}
                        className="p-1.5 text-[var(--text-muted)] hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddTechnique} className="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--border)] text-xs">
                <input
                  type="text"
                  placeholder="New technique name"
                  value={newTech.name}
                  onChange={(e) => setNewTech({ ...newTech, name: e.target.value })}
                  className="col-span-4 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                />
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={newTech.studyMinutes}
                  onChange={(e) => setNewTech({ ...newTech, studyMinutes: e.target.value })}
                  title="Study minutes"
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                />
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={newTech.shortBreakMinutes}
                  onChange={(e) => setNewTech({ ...newTech, shortBreakMinutes: e.target.value })}
                  title="Short break minutes"
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                />
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={newTech.longBreakMinutes}
                  onChange={(e) => setNewTech({ ...newTech, longBreakMinutes: e.target.value })}
                  title="Long break minutes"
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-semibold flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </form>
            </div>

            {/* Sound & Notifications */}
            <div className="surface-card rounded-3xl p-6 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[var(--accent)]" />
                Sound &amp; Notifications
              </h3>
              <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>Master Sound Volume</span>
                  <span className="font-mono-timer font-semibold">{Math.round((masterVolume ?? 0.65) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={masterVolume ?? 0.65}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onMasterVolume?.(v);
                    onUpdateProfile({ soundMasterVolume: v });
                  }}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>
              <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs cursor-pointer">
                <span className="flex items-center gap-2">
                  <Bell className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Study phase &amp; reminder notifications
                </span>
                <input
                  type="checkbox"
                  checked={user?.notificationsEnabled !== false}
                  onChange={(e) => handleToggleNotifications(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
              </label>
            </div>

            {/* Blocked Users */}
            <div className="surface-card rounded-3xl p-6 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Ban className="w-4 h-4 text-[var(--accent)]" />
                Blocked Users ({blockedUsers.length})
              </h3>
              {blockedUsers.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">You have not blocked any users.</p>
              ) : (
                <div className="space-y-2">
                  {blockedUsers.map((b) => (
                    <div
                      key={b.userId}
                      className="flex items-center justify-between p-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <img src={b.avatarUrl} alt={b.displayName} className="w-7 h-7 rounded-full" />
                        <div>
                          <div className="font-semibold text-[var(--text-primary)]">{b.displayName}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">@{b.username}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUnblock(b.userId)}
                        className="px-3 py-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] text-xs font-semibold hover:border-[var(--border-strong)]"
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
