import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Trophy, Flame, Users, Globe, ArrowUp, ArrowDown, Minus, ShieldCheck } from 'lucide-react';
import { studyApi } from '../services/studyApi';
import { formatDurationShort } from '../utils/time';
import UserCompareModal from './UserCompareModal';

export default function LeaderboardView({ user }) {
  const [period, setPeriod] = useState('weekly'); // 'daily' | 'weekly' | 'monthly'
  const [scope, setScope] = useState('community'); // 'community' | 'friends'
  const [data, setData] = useState({ entries: [], nextResetAt: null });
  const [hasLoaded, setHasLoaded] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const loadSeqRef = useRef(0);

  const loadLeaderboard = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    try {
      const res = await studyApi.getLeaderboard(period, scope);
      if (seq !== loadSeqRef.current) return;
      setData(res);
    } catch {
      // keep previous if offline
    } finally {
      if (seq === loadSeqRef.current) setHasLoaded(true);
    }
  }, [period, scope]);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  const handleOpenUser = async (userId) => {
    try {
      const res = await studyApi.getPublicUser(userId);
      setSelectedProfile(res.profile);
    } catch {}
  };

  const handleToggleFriend = async (targetProfile) => {
    try {
      const rel = targetProfile.relationship || (targetProfile.isFriend ? 'friends' : 'none');
      if (rel === 'friends') {
        await studyApi.removeFriend(targetProfile.id);
        setSelectedProfile((prev) => (prev ? { ...prev, isFriend: false, relationship: 'none' } : prev));
      } else if (rel === 'request_sent' && targetProfile.requestId) {
        await studyApi.respondFriendRequest(targetProfile.requestId, 'cancel');
        setSelectedProfile((prev) => (prev ? { ...prev, relationship: 'none', requestId: null } : prev));
      } else if (rel === 'request_received' && targetProfile.requestId) {
        await studyApi.respondFriendRequest(targetProfile.requestId, 'accept');
        setSelectedProfile((prev) => (prev ? { ...prev, isFriend: true, relationship: 'friends' } : prev));
      } else {
        const res = await studyApi.sendFriendRequest(targetProfile.id);
        setSelectedProfile((prev) =>
          prev ? { ...prev, relationship: 'request_sent', requestId: res.request?.id } : prev
        );
      }
      loadLeaderboard();
    } catch {}
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            <Trophy className="w-3.5 h-3.5" />
            Accountability Rankings
          </div>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] mt-0.5">
            {period === 'weekly'
              ? 'Weekly Leaderboard'
              : period === 'daily'
              ? 'Daily Leaderboard'
              : 'Monthly Standings'}
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--success)]" />
            Only server-verified study hours count. Weekly ranks reset every Monday.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold">
            {[
              { id: 'daily', label: 'Daily' },
              { id: 'weekly', label: 'Weekly' },
              { id: 'monthly', label: 'Monthly' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-xl transition ${
                  period === p.id
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="inline-flex p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold">
            <button
              onClick={() => setScope('community')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition ${
                scope === 'community'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" /> Community
            </button>
            <button
              onClick={() => setScope('friends')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition ${
                scope === 'friends'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> Friends
            </button>
          </div>
        </div>
      </div>

      {/* Leaderboard List */}
      <div className="surface-card rounded-3xl overflow-hidden">
        {data.entries.length === 0 ? (
          hasLoaded ? (
            <div className="p-10 text-center text-xs text-[var(--text-muted)]">
              No students found in this view yet. Add friends from Community to compare!
            </div>
          ) : null
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {data.entries.map((entry) => {
              const isTop3 = entry.rank <= 3;
              return (
                <div
                  key={entry.userId}
                  onClick={() => handleOpenUser(entry.userId)}
                  className={`flex items-center justify-between gap-4 px-5 py-4 cursor-pointer transition ${
                    entry.isSelf
                      ? 'bg-[var(--accent-soft)]/70'
                      : 'hover:bg-[var(--bg-subtle)]/70'
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    {/* Rank + Change */}
                    <div className="w-12 flex flex-col items-center shrink-0">
                      <span
                        className={`font-mono-timer text-base font-bold ${
                          isTop3 ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        #{entry.rank}
                      </span>
                      {typeof entry.rankChange === 'number' && entry.rankChange !== 0 ? (
                        <span
                          className={`text-[10px] font-semibold flex items-center ${
                            entry.rankChange > 0 ? 'text-[var(--success)]' : 'text-red-500'
                          }`}
                        >
                          {entry.rankChange > 0 ? (
                            <ArrowUp className="w-2.5 h-2.5" />
                          ) : (
                            <ArrowDown className="w-2.5 h-2.5" />
                          )}
                          {Math.abs(entry.rankChange)}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[var(--text-muted)]">
                          <Minus className="w-2.5 h-2.5 inline" />
                        </span>
                      )}
                    </div>

                    <div className="relative shrink-0">
                      <img
                        src={entry.avatarUrl}
                        alt={entry.displayName}
                        className="w-10 h-10 rounded-full object-cover border border-[var(--border)] bg-[var(--bg-subtle)]"
                      />
                      {entry.isStudyingNow && (
                        <span
                          title={`Studying in ${entry.liveLocation}`}
                          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[var(--success)] border-2 border-[var(--bg-elevated)]"
                        />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                          {entry.displayName}
                        </span>
                        {entry.isSelf && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] font-semibold shrink-0">
                            You
                          </span>
                        )}
                        {entry.isFriend && !entry.isSelf && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)] shrink-0">
                            Friend
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate">
                        @{entry.username}
                        {entry.isStudyingNow ? ` • Live in ${entry.liveLocation}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-5 shrink-0 text-right">
                    <div className="hidden sm:flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                      <Flame className="w-3.5 h-3.5 text-[var(--accent)]" />
                      {entry.streak}d
                    </div>
                    <div>
                      <div className="font-mono-timer text-sm font-bold text-[var(--text-primary)]">
                        {formatDurationShort(entry.verifiedSeconds)}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">Verified</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <UserCompareModal
        targetProfile={selectedProfile}
        selfUser={user}
        onToggleFriend={handleToggleFriend}
        onClose={() => setSelectedProfile(null)}
      />
    </div>
  );
}
