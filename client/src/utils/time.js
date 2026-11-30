export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationShort(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatHoursDecimal(totalSeconds) {
  return ((totalSeconds || 0) / 3600).toFixed(1);
}

export function toLocalDateKey(dateInput = new Date()) {
  const d = new Date(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMondayOfWeek(dateInput = new Date()) {
  const d = new Date(dateInput);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function computeLocalStreak(sessions = []) {
  const dayTotals = new Map();
  for (const s of sessions) {
    if ((s.verifiedStudySeconds || 0) < 60) continue;
    const key = toLocalDateKey(s.startedAt);
    dayTotals.set(key, (dayTotals.get(key) || 0) + s.verifiedStudySeconds);
  }

  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  let cursor = null;
  if (dayTotals.has(todayKey)) cursor = new Date(today);
  else if (dayTotals.has(yesterdayKey)) cursor = new Date(yesterday);
  else return 0;

  let streak = 0;
  while (true) {
    const key = toLocalDateKey(cursor);
    if (dayTotals.has(key)) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function getLocationStatusText(location, customLocation) {
  switch (location) {
    case 'Library':
      return customLocation ? `Currently studying in the Library (${customLocation})` : 'Currently studying in the Library';
    case 'Hostel / Room':
      return customLocation ? `Currently studying in their Room (${customLocation})` : 'Currently studying in their Room';
    case 'Classroom':
      return customLocation ? `Currently studying in ${customLocation}` : 'Currently studying in a Classroom';
    default:
      return customLocation ? `Currently studying at ${customLocation}` : 'Currently studying';
  }
}
