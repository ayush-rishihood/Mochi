import React, { useState, useEffect } from 'react';
import { X, Flame, Clock, MapPin, UserPlus, UserCheck, Shield } from 'lucide-react';
import { formatDurationShort } from '../utils/time';

export default function UserCompareModal({
  targetProfile,
  selfUser,
  onToggleFriend,
  onClose,
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => {
    setConfirmRemove(false);
  }, [targetProfile?.id]);

  if (!targetProfile) return null;

  const selfStats = selfUser?.stats || {};
  const targetStats = targetProfile.stats || {};

  const rows = [
    {
      label: 'Current Streak',
      selfVal: `${selfStats.streak || 0} days`,
      targetVal: `${targetStats.streak || 0} days`,
    },
    {
      label: 'Weekly Verified Study',
      selfVal: formatDurationShort(selfStats.weeklySeconds || 0),
      targetVal: formatDurationShort(targetStats.weeklySeconds || 0),
    },
    {
      label: 'Lifetime Study Hours',
      selfVal: formatDurationShort(selfStats.totalSeconds || 0),
      targetVal: formatDurationShort(targetStats.totalSeconds || 0),
    },
    {
      label: 'Avg Daily Study',
      selfVal: formatDurationShort(selfStats.avgDailySeconds || 0),
      targetVal: formatDurationShort(targetStats.avgDailySeconds || 0),
    },
    {
      label: 'Best Study Day',
      selfVal: selfStats.bestDaySeconds ? formatDurationShort(selfStats.bestDaySeconds) : '—',
      targetVal: targetStats.bestDaySeconds ? formatDurationShort(targetStats.bestDaySeconds) : '—',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
      <div className="surface-elevated rounded-3xl w-full max-w-lg p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={targetProfile.avatarUrl}
              alt={targetProfile.displayName}
              className="w-14 h-14 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)]"
            />
            <div>
              <h3 className="text-lg font-bold text-[var(--text-primary)]">
                {targetProfile.displayName}
              </h3>
              <div className="text-xs text-[var(--text-muted)]">@{targetProfile.username}</div>
              <div className="flex items-center gap-2 mt-1 text-[11px] text-[var(--text-secondary)]">
                <MapPin className="w-3 h-3 text-[var(--accent)]" />
                {targetProfile.isStudyingNow
                  ? `Currently in ${targetProfile.liveLocation}${targetProfile.liveSubject ? ` • ${targetProfile.liveSubject}` : ''}`
                  : `Prefers ${targetProfile.preferredLocation || 'Library'}`}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {targetProfile.bio && (
          <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)] rounded-2xl p-3 border border-[var(--border)]">
            {targetProfile.bio}
          </p>
        )}

        {/* Side-by-side comparison */}
        <div className="rounded-2xl border border-[var(--border)] overflow-hidden">
          <div className="grid grid-cols-3 bg-[var(--bg-subtle)] px-4 py-2 text-[11px] font-semibold text-[var(--text-muted)]">
            <span>Metric</span>
            <span className="text-right">You</span>
            <span className="text-right">{targetProfile.displayName.split(' ')[0]}</span>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {rows.map((r) => (
              <div key={r.label} className="grid grid-cols-3 px-4 py-2.5 text-xs items-center">
                <span className="text-[var(--text-secondary)]">{r.label}</span>
                <span className="text-right font-mono-timer font-semibold text-[var(--text-primary)]">
                  {r.selfVal}
                </span>
                <span className="text-right font-mono-timer font-semibold text-[var(--accent)]">
                  {r.targetVal}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
            <Shield className="w-3 h-3" /> Private notes are never shared
          </span>

          {targetProfile.id !== selfUser?.id && (
            (targetProfile.relationship === 'friends' || targetProfile.isFriend) && confirmRemove ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--text-muted)]">Remove friend?</span>
                <button
                  onClick={() => {
                    setConfirmRemove(false);
                    onToggleFriend(targetProfile);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-semibold"
                >
                  Confirm
                </button>
                <button
                  onClick={() => setConfirmRemove(false)}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  if (targetProfile.relationship === 'friends' || targetProfile.isFriend) {
                    setConfirmRemove(true);
                  } else {
                    onToggleFriend(targetProfile);
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                  targetProfile.relationship === 'friends' || targetProfile.isFriend
                    ? 'bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)]'
                    : targetProfile.relationship === 'request_sent'
                    ? 'bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-muted)]'
                    : 'bg-[var(--accent)] text-[var(--accent-fg)]'
                }`}
              >
                {targetProfile.relationship === 'friends' || targetProfile.isFriend ? (
                  <>
                    <UserCheck className="w-3.5 h-3.5" /> Friends
                  </>
                ) : targetProfile.relationship === 'request_sent' ? (
                  <>Request Sent</>
                ) : targetProfile.relationship === 'request_received' ? (
                  <>
                    <UserPlus className="w-3.5 h-3.5" /> Accept Request
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" /> Add Friend
                  </>
                )}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
