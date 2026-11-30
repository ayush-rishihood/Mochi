/**
 * Server-side input validation & sanitization helpers.
 */

export function validateRegisterInput(body = {}) {
  const { username, displayName, email, password, preferredLocation } = body;
  if (!username || !email || !password) {
    throw new Error('Username, email, and password are required');
  }
  const cleanUsername = String(username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (cleanUsername.length < 3 || cleanUsername.length > 32) {
    throw new Error('Username must be 3–32 alphanumeric characters');
  }
  const cleanEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address');
  }
  if (String(password).length < 6) {
    throw new Error('Password must be at least 6 characters');
  }
  return {
    username: cleanUsername,
    displayName: String(displayName || cleanUsername).trim().slice(0, 60),
    email: cleanEmail,
    password: String(password),
    preferredLocation: String(preferredLocation || 'Library').slice(0, 60),
  };
}

export function validateProfilePatch(body = {}) {
  const allowed = [
    'displayName',
    'bio',
    'avatarUrl',
    'preferredLocation',
    'dailyGoalMinutes',
    'weeklyGoalMinutes',
    'theme',
    'privacy',
    'defaultTimerMode',
    'soundMasterVolume',
    'notificationsEnabled',
  ];
  const updates = {};
  for (const field of allowed) {
    if (body[field] !== undefined) updates[field] = body[field];
  }
  if (updates.displayName !== undefined) {
    updates.displayName = String(updates.displayName).trim().slice(0, 60) || 'Student';
  }
  if (updates.bio !== undefined) {
    updates.bio = String(updates.bio).slice(0, 500);
  }
  if (updates.dailyGoalMinutes !== undefined) {
    updates.dailyGoalMinutes = Math.max(15, Math.min(960, Number(updates.dailyGoalMinutes) || 180));
  }
  if (updates.weeklyGoalMinutes !== undefined) {
    updates.weeklyGoalMinutes = Math.max(60, Math.min(6720, Number(updates.weeklyGoalMinutes) || 1260));
  }
  if (updates.theme && !['sakura', 'crimson'].includes(updates.theme)) {
    delete updates.theme;
  }
  if (updates.defaultTimerMode && !['stopwatch', 'countdown', 'pomodoro'].includes(updates.defaultTimerMode)) {
    delete updates.defaultTimerMode;
  }
  if (updates.soundMasterVolume !== undefined) {
    updates.soundMasterVolume = Math.max(0, Math.min(1, Number(updates.soundMasterVolume) ?? 0.65));
  }
  if (updates.notificationsEnabled !== undefined) {
    updates.notificationsEnabled = !!updates.notificationsEnabled;
  }
  return updates;
}

export function validatePresenceInput(body = {}) {
  const mode = ['stopwatch', 'countdown', 'pomodoro'].includes(body.mode) ? body.mode : 'pomodoro';
  return {
    isStudying: !!body.isStudying,
    isOnBreak: !!body.isOnBreak,
    location: String(body.location || 'Library').slice(0, 60),
    customLocation: String(body.customLocation || '').slice(0, 60),
    subjectName: String(body.subjectName || '').slice(0, 80),
    mode,
    startedAt: body.startedAt || new Date().toISOString(),
  };
}
