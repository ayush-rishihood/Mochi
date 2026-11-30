import express from 'express';
import crypto from 'crypto';
import {
  studyDb,
  computeUserStats,
  pickRandomAvatarId,
  resolveAvatarUrl,
  AVATAR_IDS,
} from '../services/studyDb.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { validateProfilePatch, sanitizeAvatarUrl } from '../services/validation.js';
import { cloudStore } from '../services/cloudStore.js';
import { getSupabaseBaseUrl, isSupabaseConfigured } from '../services/supabaseClient.js';

const router = express.Router();

function formatSelfUser(user, sessions) {
  const { passwordHash, ...safe } = user;
  return {
    ...safe,
    avatarId: user.avatarId || 'avatar-01',
    avatarUrl: resolveAvatarUrl(user),
    stats: computeUserStats(user.id, sessions),
  };
}

function generateUniqueUsername(db, base) {
  const cleanBase =
    String(base || 'student')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 20) || 'student';
  const padded = cleanBase.length < 3 ? `${cleanBase}_st` : cleanBase;
  let candidate = padded;
  let i = 1;
  while (db.users.some((u) => u.username.toLowerCase() === candidate.toLowerCase())) {
    candidate = `${padded.slice(0, 24)}_${i++}`;
  }
  return candidate;
}

function buildDefaultTechniques(userId) {
  return [
    { id: `tech_${crypto.randomUUID().slice(0, 8)}`, userId, name: 'Classic Pomodoro', mode: 'pomodoro', studyMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, cyclesBeforeLongBreak: 4, autoTransition: true, isPreset: true },
    { id: `tech_${crypto.randomUUID().slice(0, 8)}`, userId, name: 'Deep Work', mode: 'pomodoro', studyMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 20, cyclesBeforeLongBreak: 3, autoTransition: true, isPreset: true },
    { id: `tech_${crypto.randomUUID().slice(0, 8)}`, userId, name: 'Long Focus', mode: 'pomodoro', studyMinutes: 90, shortBreakMinutes: 15, longBreakMinutes: 30, cyclesBeforeLongBreak: 2, autoTransition: false, isPreset: true },
  ];
}

async function verifyGoogleIdToken(idToken) {
  if (
    (process.env.NODE_ENV === 'test' ||
      (process.env.NODE_ENV !== 'production' && process.env.ALLOW_TEST_GOOGLE_AUTH === 'true')) &&
    typeof idToken === 'string' &&
    idToken.startsWith('test_google:')
  ) {
    const raw = idToken.slice('test_google:'.length);
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('Invalid test Google token payload');
    }
    if (!parsed?.sub || !parsed?.email) {
      throw new Error('Invalid test Google token payload');
    }
    return {
      sub: String(parsed.sub),
      email: String(parsed.email).toLowerCase(),
      name: String(parsed.name || parsed.email.split('@')[0]),
      picture: sanitizeAvatarUrl(parsed.picture),
    };
  }

  const res = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    { signal: AbortSignal.timeout(8000) }
  );
  if (!res.ok) {
    throw new Error('Google token verification failed');
  }
  const info = await res.json();
  const expectedClientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID;
  if (expectedClientId && info.aud !== expectedClientId) {
    throw new Error('Google token audience mismatch');
  }
  if (info.email_verified === false || info.email_verified === 'false') {
    throw new Error('Google email address is not verified');
  }
  if (!info.sub || !info.email) {
    throw new Error('Incomplete Google profile returned');
  }
  return {
    sub: String(info.sub),
    email: String(info.email).toLowerCase(),
    name: String(info.name || info.email.split('@')[0]),
    picture: sanitizeAvatarUrl(info.picture),
  };
}

router.get('/config', (req, res) => {
  const anonKey = String(process.env.SUPABASE_ANON_KEY || '').trim();
  const baseUrl = getSupabaseBaseUrl();
  res.json({
    googleClientId: process.env.VITE_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '',
    authMode: 'google-only',
    realtime: isSupabaseConfigured() && anonKey && baseUrl
      ? { url: baseUrl, anonKey }
      : null,
  });
});

/**
 * Google-only OAuth login / registration.
 * Permanently maps Google `sub` to an internal user ID.
 */
router.post('/google', async (req, res, next) => {
  try {
    const { idToken } = req.body || {};
    if (!idToken) {
      return res.status(400).json({ error: 'Google idToken is required' });
    }

    let googleUser;
    try {
      googleUser = await verifyGoogleIdToken(idToken);
    } catch (err) {
      return res.status(401).json({ error: err.message || 'Invalid Google credentials' });
    }

    if (cloudStore.isEnabled()) {
      let user = await cloudStore.findUserByGoogleOrEmail(googleUser.sub, googleUser.email);
      let isNewUser = false;
      if (!user) {
        isNewUser = true;
        const assignedAvatarId = pickRandomAvatarId();
        const userId = `user_${crypto.randomUUID().slice(0, 10)}`;
        const base =
          String(googleUser.email.split('@')[0] || 'student')
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, '')
            .slice(0, 20) || 'student';
        let username = base.length < 3 ? `${base}_st` : base;
        let i = 1;
        while (await cloudStore.isUsernameTaken(username)) {
          username = `${base.slice(0, 24)}_${i++}`;
        }
        user = await cloudStore.createUser(
          {
            id: userId,
            googleSub: googleUser.sub,
            username,
            displayName: googleUser.name.slice(0, 60),
            email: googleUser.email,
            avatarId: assignedAvatarId,
            avatarUrl: `/avatars/${assignedAvatarId}.svg`,
            googlePictureUrl: googleUser.picture || '',
            bio: 'Building a consistent daily study habit.',
            preferredLocation: 'Library',
            dailyGoalMinutes: 180,
            weeklyGoalMinutes: 1260,
            theme: 'sakura',
            defaultTimerMode: 'pomodoro',
            soundMasterVolume: 0.65,
            notificationsEnabled: true,
            privacy: { showLiveStatus: true, showSubject: true, onLeaderboard: true },
            onboardingCompleted: false,
          },
          buildDefaultTechniques(userId)
        );
      } else if (!user.googleSub) {
        user = await cloudStore.updateUser(user.id, {
          googleSub: googleUser.sub,
          googlePictureUrl: googleUser.picture || user.googlePictureUrl || '',
        });
      }
      const sessions = await cloudStore.listUserSessions(user.id);
      const token = signToken({ userId: user.id, username: user.username });
      return res.json({ token, user: formatSelfUser(user, sessions), isNewUser });
    }

    const db = studyDb.read();
    let user = db.users.find(
      (u) =>
        !u.isDemoSeed &&
        (u.googleSub === googleUser.sub || u.email.toLowerCase() === googleUser.email)
    );

    let isNewUser = false;
    if (!user) {
      isNewUser = true;
      const assignedAvatarId = pickRandomAvatarId();
      const userId = `user_${crypto.randomUUID().slice(0, 10)}`;
      const username = generateUniqueUsername(db, googleUser.email.split('@')[0]);

      user = {
        id: userId,
        googleSub: googleUser.sub,
        username,
        displayName: googleUser.name.slice(0, 60),
        email: googleUser.email,
        avatarId: assignedAvatarId,
        avatarUrl: `/avatars/${assignedAvatarId}.svg`,
        googlePictureUrl: googleUser.picture || '',
        bio: 'Building a consistent daily study habit.',
        preferredLocation: 'Library',
        dailyGoalMinutes: 180,
        weeklyGoalMinutes: 1260,
        theme: 'sakura',
        defaultTimerMode: 'pomodoro',
        soundMasterVolume: 0.65,
        notificationsEnabled: true,
        privacy: { showLiveStatus: true, showSubject: true, onLeaderboard: true },
        onboardingCompleted: false,
        isDemoSeed: false,
        createdAt: new Date().toISOString(),
      };

      db.users.push(user);
      db.techniques.push(...buildDefaultTechniques(userId));
      studyDb.write(db);
    } else if (!user.googleSub) {
      user.googleSub = googleUser.sub;
      if (googleUser.picture && !user.googlePictureUrl) {
        user.googlePictureUrl = googleUser.picture;
      }
      studyDb.write(db);
    }

    const token = signToken({ userId: user.id, username: user.username });
    res.json({ token, user: formatSelfUser(user, db.sessions), isNewUser });
  } catch (err) {
    next(err);
  }
});

router.post('/onboarding', requireAuth, async (req, res, next) => {
  try {
    const { username, displayName, avatarId, useGooglePicture } = req.body || {};

    if (cloudStore.isEnabled()) {
      const current = await cloudStore.getUserById(req.user.userId);
      if (!current) return res.status(404).json({ error: 'User not found' });
      const cleanUsername = String(username || current.username)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '');
      if (cleanUsername.length < 3 || cleanUsername.length > 32) {
        return res.status(400).json({ error: 'Username must be 3–32 alphanumeric characters' });
      }
      if (await cloudStore.isUsernameTaken(cleanUsername, current.id)) {
        return res.status(409).json({ error: 'Username is already taken' });
      }
      let nextAvatarId = current.avatarId || 'avatar-01';
      let nextAvatarUrl = resolveAvatarUrl(current);
      if (useGooglePicture && current.googlePictureUrl) {
        nextAvatarUrl = current.googlePictureUrl;
      } else if (avatarId && AVATAR_IDS.includes(avatarId)) {
        nextAvatarId = avatarId;
        nextAvatarUrl = `/avatars/${avatarId}.svg`;
      }
      const updated = await cloudStore.updateUser(current.id, {
        username: cleanUsername,
        displayName: String(displayName || current.displayName).trim().slice(0, 60) || cleanUsername,
        avatarId: nextAvatarId,
        avatarUrl: nextAvatarUrl,
        onboardingCompleted: true,
      });
      const sessions = await cloudStore.listUserSessions(current.id);
      const token = signToken({ userId: updated.id, username: updated.username });
      return res.json({ token, user: formatSelfUser(updated, sessions) });
    }

    const db = studyDb.read();
    const idx = db.users.findIndex((u) => u.id === req.user.userId);
    if (idx === -1) return res.status(404).json({ error: 'User not found' });

    const current = db.users[idx];
    const cleanUsername = String(username || current.username)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');

    if (cleanUsername.length < 3 || cleanUsername.length > 32) {
      return res.status(400).json({ error: 'Username must be 3–32 alphanumeric characters' });
    }

    const conflict = db.users.some(
      (u) => u.id !== current.id && u.username.toLowerCase() === cleanUsername
    );
    if (conflict) {
      return res.status(409).json({ error: 'Username is already taken' });
    }

    let nextAvatarId = current.avatarId || 'avatar-01';
    let nextAvatarUrl = resolveAvatarUrl(current);

    if (useGooglePicture && current.googlePictureUrl) {
      nextAvatarUrl = current.googlePictureUrl;
    } else if (avatarId && AVATAR_IDS.includes(avatarId)) {
      nextAvatarId = avatarId;
      nextAvatarUrl = `/avatars/${avatarId}.svg`;
    }

    db.users[idx] = {
      ...current,
      username: cleanUsername,
      displayName: String(displayName || current.displayName).trim().slice(0, 60) || cleanUsername,
      avatarId: nextAvatarId,
      avatarUrl: nextAvatarUrl,
      onboardingCompleted: true,
      updatedAt: new Date().toISOString(),
    };

    studyDb.write(db);
    const token = signToken({ userId: db.users[idx].id, username: db.users[idx].username });
    res.json({ token, user: formatSelfUser(db.users[idx], db.sessions) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    if (cloudStore.isEnabled()) {
      const user = await cloudStore.getUserById(req.user.userId);
      if (!user) return res.status(404).json({ error: 'User not found' });
      const sessions = await cloudStore.listUserSessions(user.id);
      return res.json({ user: formatSelfUser(user, sessions) });
    }

    const db = studyDb.read();
    const user = db.users.find((u) => u.id === req.user.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user: formatSelfUser(user, db.sessions) });
  } catch (err) {
    next(err);
  }
});

router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    if (cloudStore.isEnabled()) {
      const current = await cloudStore.getUserById(req.user.userId);
      if (!current) return res.status(404).json({ error: 'User not found' });
      const updates = validateProfilePatch(req.body || {});
      if (req.body?.avatarId && AVATAR_IDS.includes(req.body.avatarId)) {
        updates.avatarId = req.body.avatarId;
        updates.avatarUrl = `/avatars/${req.body.avatarId}.svg`;
      }
      if (req.body?.username !== undefined) {
        const cleanUsername = String(req.body.username)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '');
        if (cleanUsername.length < 3 || cleanUsername.length > 32) {
          return res.status(400).json({ error: 'Username must be 3–32 alphanumeric characters' });
        }
        if (await cloudStore.isUsernameTaken(cleanUsername, current.id)) {
          return res.status(409).json({ error: 'Username is already taken' });
        }
        updates.username = cleanUsername;
      }
      const updated = await cloudStore.updateUser(current.id, updates);
      const sessions = await cloudStore.listUserSessions(current.id);
      return res.json({ user: formatSelfUser(updated, sessions) });
    }

    const db = studyDb.read();
    const idx = db.users.findIndex((u) => u.id === req.user.userId);
    if (idx === -1) return res.status(404).json({ error: 'User not found' });

    const current = db.users[idx];
    const updates = validateProfilePatch(req.body || {});

    if (req.body?.avatarId && AVATAR_IDS.includes(req.body.avatarId)) {
      updates.avatarId = req.body.avatarId;
      updates.avatarUrl = `/avatars/${req.body.avatarId}.svg`;
    }

    if (req.body?.username !== undefined) {
      const cleanUsername = String(req.body.username)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '');
      if (cleanUsername.length < 3 || cleanUsername.length > 32) {
        return res.status(400).json({ error: 'Username must be 3–32 alphanumeric characters' });
      }
      const taken = db.users.some(
        (u) => u.id !== current.id && u.username.toLowerCase() === cleanUsername
      );
      if (taken) {
        return res.status(409).json({ error: 'Username is already taken' });
      }
      updates.username = cleanUsername;
    }

    db.users[idx] = { ...current, ...updates, updatedAt: new Date().toISOString() };
    studyDb.write(db);
    res.json({ user: formatSelfUser(db.users[idx], db.sessions) });
  } catch (err) {
    next(err);
  }
});

router.delete('/account', requireAuth, async (req, res, next) => {
  try {
    const selfId = req.user.userId;
    if (cloudStore.isEnabled()) {
      const existing = await cloudStore.getUserById(selfId);
      if (!existing) return res.status(404).json({ error: 'User not found' });
      await cloudStore.deleteUser(selfId);
      return res.json({ deleted: true });
    }

    const db = studyDb.read();
    const exists = db.users.some((u) => u.id === selfId);
    if (!exists) return res.status(404).json({ error: 'User not found' });

    db.users = db.users.filter((u) => u.id !== selfId);
    db.sessions = db.sessions.filter((s) => s.userId !== selfId);
    db.subjects = db.subjects.filter((s) => s.userId !== selfId);
    db.topics = db.topics.filter((t) => t.userId !== selfId);
    db.techniques = db.techniques.filter((t) => t.userId !== selfId);
    db.friendships = db.friendships.filter((f) => f.userId !== selfId && f.friendId !== selfId);
    db.friendRequests = db.friendRequests.filter((r) => r.senderId !== selfId && r.recipientId !== selfId);
    db.userBlocks = db.userBlocks.filter((b) => b.blockerId !== selfId && b.blockedId !== selfId);
    delete db.livePresence[selfId];

    const ownedCommunityIds = new Set(
      (db.communities || []).filter((c) => c.ownerId === selfId).map((c) => c.id)
    );
    db.communities = (db.communities || []).filter((c) => !ownedCommunityIds.has(c.id));
    db.communityMemberships = (db.communityMemberships || []).filter(
      (m) => m.userId !== selfId && !ownedCommunityIds.has(m.communityId)
    );
    db.communityInvitations = (db.communityInvitations || []).filter(
      (inv) => !ownedCommunityIds.has(inv.communityId) && inv.createdBy !== selfId
    );
    db.communityMessages = (db.communityMessages || []).filter(
      (m) => m.userId !== selfId && !ownedCommunityIds.has(m.communityId)
    );

    studyDb.write(db);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
