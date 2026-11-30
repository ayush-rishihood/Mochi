/**
 * Cloud Persistence Layer (Supabase PostgreSQL via PostgREST).
 * Used automatically whenever SUPABASE_URL and SUPABASE_SERVICE_KEY are configured.
 * Note: Chat messages are NEVER stored in the cloud database; they live in client IndexedDB.
 */

import { supabaseClient, isSupabaseConfigured } from './supabaseClient.js';

export { isSupabaseConfigured };

function enc(val) {
  return encodeURIComponent(String(val));
}

export function mapProfileFromDb(p, prefs = null) {
  if (!p) return null;
  return {
    id: p.id,
    googleSub: p.google_sub || '',
    username: p.username,
    displayName: p.display_name,
    email: p.email,
    avatarId: p.avatar_id || 'avatar-01',
    avatarUrl: p.avatar_url || `/avatars/${p.avatar_id || 'avatar-01'}.svg`,
    googlePictureUrl: p.google_picture_url || '',
    bio: p.bio || '',
    preferredLocation: p.preferred_location || 'Library',
    dailyGoalMinutes: p.daily_goal_minutes ?? 180,
    weeklyGoalMinutes: p.weekly_goal_minutes ?? 1260,
    theme: prefs?.theme || 'sakura',
    defaultTimerMode: prefs?.default_timer_mode || 'pomodoro',
    soundMasterVolume: prefs?.sound_master_volume !== undefined ? Number(prefs.sound_master_volume) : 0.65,
    notificationsEnabled: prefs?.notifications_enabled !== false,
    privacy: {
      showLiveStatus: prefs?.privacy_show_live_status !== false,
      showSubject: prefs?.privacy_show_subject !== false,
      onLeaderboard: prefs?.privacy_on_leaderboard !== false,
    },
    onboardingCompleted: p.onboarding_completed !== false,
    isDemoSeed: !!p.is_demo_seed,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

export function mapSessionFromDb(s, breaks = []) {
  return {
    id: s.id,
    clientSessionId: s.client_session_id,
    userId: s.user_id,
    subjectId: s.subject_id,
    subjectName: s.subject_name,
    mode: s.mode,
    techniqueName: s.technique_name,
    location: s.location,
    startedAt: s.started_at,
    endedAt: s.ended_at,
    grossActiveSeconds: s.gross_active_seconds,
    initialVerifiedStudySeconds: s.initial_verified_study_seconds,
    verifiedStudySeconds: s.verified_study_seconds,
    verifiedBreakSeconds: s.verified_break_seconds,
    breaks: breaks.map((b) => ({
      id: b.id,
      startedAt: b.started_at,
      endedAt: b.ended_at,
      durationSeconds: b.duration_seconds,
      isManual: !!b.is_manual,
    })),
    completedCycles: s.completed_cycles || 0,
    topicsCovered: Array.isArray(s.topics_covered) ? s.topics_covered : [],
    topicsRemaining: Array.isArray(s.topics_remaining) ? s.topics_remaining : [],
    tasksCompleted: Array.isArray(s.tasks_completed) ? s.tasks_completed : [],
    notes: s.notes || '',
    isDemoSeed: false,
    createdAt: s.created_at,
  };
}

export const cloudStore = {
  isEnabled: isSupabaseConfigured,

  // ==================== PROFILES & PREFERENCES ====================
  async findUserByGoogleOrEmail(googleSub, email) {
    const bySub = await supabaseClient.select(
      'profiles',
      `google_sub=eq.${enc(googleSub)}&is_demo_seed=eq.false&limit=1`
    );
    let profile = bySub?.[0] || null;
    if (!profile && email) {
      const byEmail = await supabaseClient.select(
        'profiles',
        `email=eq.${enc(email.toLowerCase())}&is_demo_seed=eq.false&limit=1`
      );
      profile = byEmail?.[0] || null;
    }
    if (!profile) return null;
    const prefs = await supabaseClient.select('user_preferences', `user_id=eq.${enc(profile.id)}&limit=1`);
    return mapProfileFromDb(profile, prefs?.[0] || null);
  },

  async getUserById(userId) {
    const rows = await supabaseClient.select('profiles', `id=eq.${enc(userId)}&limit=1`);
    const profile = rows?.[0];
    if (!profile) return null;
    const prefs = await supabaseClient.select('user_preferences', `user_id=eq.${enc(userId)}&limit=1`);
    return mapProfileFromDb(profile, prefs?.[0] || null);
  },

  async isUsernameTaken(username, excludeUserId = null) {
    const q = excludeUserId
      ? `username=eq.${enc(username.toLowerCase())}&id=neq.${enc(excludeUserId)}&select=id`
      : `username=eq.${enc(username.toLowerCase())}&select=id`;
    const rows = await supabaseClient.select('profiles', q);
    return (rows || []).length > 0;
  },

  async createUser(user, defaultTechniques = []) {
    await supabaseClient.insert('profiles', {
      id: user.id,
      google_sub: user.googleSub,
      username: user.username,
      display_name: user.displayName,
      email: user.email,
      avatar_id: user.avatarId,
      avatar_url: user.avatarUrl,
      google_picture_url: user.googlePictureUrl || '',
      bio: user.bio || '',
      preferred_location: user.preferredLocation || 'Library',
      daily_goal_minutes: user.dailyGoalMinutes || 180,
      weekly_goal_minutes: user.weeklyGoalMinutes || 1260,
      onboarding_completed: !!user.onboardingCompleted,
      is_demo_seed: false,
    });

    await supabaseClient.upsert(
      'user_preferences',
      {
        user_id: user.id,
        theme: user.theme || 'sakura',
        default_timer_mode: user.defaultTimerMode || 'pomodoro',
        sound_master_volume: user.soundMasterVolume ?? 0.65,
        notifications_enabled: user.notificationsEnabled !== false,
        privacy_show_live_status: user.privacy?.showLiveStatus !== false,
        privacy_show_subject: user.privacy?.showSubject !== false,
        privacy_on_leaderboard: user.privacy?.onLeaderboard !== false,
      },
      'user_id'
    );

    if (defaultTechniques.length > 0) {
      await supabaseClient.insert(
        'study_techniques',
        defaultTechniques.map((t) => ({
          id: t.id,
          user_id: user.id,
          name: t.name,
          mode: t.mode || 'pomodoro',
          study_minutes: t.studyMinutes,
          short_break_minutes: t.shortBreakMinutes,
          long_break_minutes: t.longBreakMinutes,
          cycles_before_long_break: t.cyclesBeforeLongBreak,
          auto_transition: t.autoTransition !== false,
          is_preset: !!t.isPreset,
        }))
      );
    }

    return this.getUserById(user.id);
  },

  async updateUser(userId, updates) {
    const profilePatch = {};
    if (updates.googleSub !== undefined) profilePatch.google_sub = updates.googleSub;
    if (updates.username !== undefined) profilePatch.username = updates.username;
    if (updates.displayName !== undefined) profilePatch.display_name = updates.displayName;
    if (updates.avatarId !== undefined) profilePatch.avatar_id = updates.avatarId;
    if (updates.avatarUrl !== undefined) profilePatch.avatar_url = updates.avatarUrl;
    if (updates.googlePictureUrl !== undefined) profilePatch.google_picture_url = updates.googlePictureUrl;
    if (updates.bio !== undefined) profilePatch.bio = updates.bio;
    if (updates.preferredLocation !== undefined) profilePatch.preferred_location = updates.preferredLocation;
    if (updates.dailyGoalMinutes !== undefined) profilePatch.daily_goal_minutes = updates.dailyGoalMinutes;
    if (updates.weeklyGoalMinutes !== undefined) profilePatch.weekly_goal_minutes = updates.weeklyGoalMinutes;
    if (updates.onboardingCompleted !== undefined) profilePatch.onboarding_completed = updates.onboardingCompleted;

    if (Object.keys(profilePatch).length > 0) {
      await supabaseClient.update('profiles', `id=eq.${enc(userId)}`, profilePatch);
    }

    const prefsPatch = {};
    if (updates.theme !== undefined) prefsPatch.theme = updates.theme;
    if (updates.defaultTimerMode !== undefined) prefsPatch.default_timer_mode = updates.defaultTimerMode;
    if (updates.soundMasterVolume !== undefined) prefsPatch.sound_master_volume = updates.soundMasterVolume;
    if (updates.notificationsEnabled !== undefined) prefsPatch.notifications_enabled = updates.notificationsEnabled;
    if (updates.privacy !== undefined) {
      if (updates.privacy.showLiveStatus !== undefined) prefsPatch.privacy_show_live_status = !!updates.privacy.showLiveStatus;
      if (updates.privacy.showSubject !== undefined) prefsPatch.privacy_show_subject = !!updates.privacy.showSubject;
      if (updates.privacy.onLeaderboard !== undefined) prefsPatch.privacy_on_leaderboard = !!updates.privacy.onLeaderboard;
    }

    if (Object.keys(prefsPatch).length > 0) {
      await supabaseClient.upsert('user_preferences', { user_id: userId, ...prefsPatch }, 'user_id');
    }

    return this.getUserById(userId);
  },

  async deleteUser(userId) {
    await supabaseClient.remove('profiles', `id=eq.${enc(userId)}`);
  },

  // ==================== ACADEMICS ====================
  async getAcademics(userId) {
    const [subjects, topics, techniques] = await Promise.all([
      supabaseClient.select('subjects', `user_id=eq.${enc(userId)}&order=created_at.asc`),
      supabaseClient.select('topics', `user_id=eq.${enc(userId)}&order=created_at.asc`),
      supabaseClient.select('study_techniques', `user_id=eq.${enc(userId)}&order=created_at.asc`),
    ]);

    return {
      subjects: (subjects || []).map((s) => ({
        id: s.id,
        userId: s.user_id,
        name: s.name,
        color: s.color,
        weeklyTargetMinutes: s.weekly_target_minutes,
        archived: !!s.archived,
      })),
      topics: (topics || []).map((t) => ({
        id: t.id,
        userId: t.user_id,
        subjectId: t.subject_id,
        title: t.title,
        status: t.status,
        carriedForwardCount: t.carried_forward_count || 0,
        plannedDate: t.planned_date || null,
        completedAt: t.completed_at || null,
      })),
      techniques: (techniques || []).map((t) => ({
        id: t.id,
        userId: t.user_id,
        name: t.name,
        mode: t.mode,
        studyMinutes: t.study_minutes,
        shortBreakMinutes: t.short_break_minutes,
        longBreakMinutes: t.long_break_minutes,
        cyclesBeforeLongBreak: t.cycles_before_long_break,
        autoTransition: !!t.auto_transition,
        isPreset: !!t.is_preset,
      })),
    };
  },

  async saveAcademics(userId, { subjects, topics, techniques }) {
    if (Array.isArray(subjects)) {
      const existing = await supabaseClient.select('subjects', `user_id=eq.${enc(userId)}&select=id`);
      const keepIds = new Set(subjects.map((s) => s.id));
      for (const ex of existing || []) {
        if (!keepIds.has(ex.id)) {
          await supabaseClient.remove('subjects', `id=eq.${enc(ex.id)}&user_id=eq.${enc(userId)}`);
        }
      }
      if (subjects.length > 0) {
        await supabaseClient.upsert(
          'subjects',
          subjects.map((s) => ({
            id: s.id,
            user_id: userId,
            name: String(s.name || 'Subject').slice(0, 80),
            color: s.color || '#C87D87',
            weekly_target_minutes: Math.max(15, Math.min(4800, Number(s.weeklyTargetMinutes) || 300)),
            archived: !!s.archived,
          })),
          'id'
        );
      }
    }

    if (Array.isArray(topics)) {
      const existing = await supabaseClient.select('topics', `user_id=eq.${enc(userId)}&select=id`);
      const keepIds = new Set(topics.map((t) => t.id));
      for (const ex of existing || []) {
        if (!keepIds.has(ex.id)) {
          await supabaseClient.remove('topics', `id=eq.${enc(ex.id)}&user_id=eq.${enc(userId)}`);
        }
      }
      if (topics.length > 0) {
        await supabaseClient.upsert(
          'topics',
          topics.map((t) => ({
            id: t.id,
            user_id: userId,
            subject_id: t.subjectId,
            title: String(t.title || 'Topic').slice(0, 200),
            status: ['pending', 'in_progress', 'completed'].includes(t.status) ? t.status : 'pending',
            carried_forward_count: Math.max(0, Number(t.carriedForwardCount) || 0),
            planned_date: t.plannedDate || null,
            completed_at: t.completedAt || null,
          })),
          'id'
        );
      }
    }

    if (Array.isArray(techniques)) {
      const existing = await supabaseClient.select('study_techniques', `user_id=eq.${enc(userId)}&select=id`);
      const keepIds = new Set(techniques.map((t) => t.id));
      for (const ex of existing || []) {
        if (!keepIds.has(ex.id)) {
          await supabaseClient.remove('study_techniques', `id=eq.${enc(ex.id)}&user_id=eq.${enc(userId)}`);
        }
      }
      if (techniques.length > 0) {
        await supabaseClient.upsert(
          'study_techniques',
          techniques.map((t) => ({
            id: t.id,
            user_id: userId,
            name: String(t.name || 'Pomodoro').slice(0, 80),
            mode: ['stopwatch', 'countdown', 'pomodoro'].includes(t.mode) ? t.mode : 'pomodoro',
            study_minutes: Math.max(1, Math.min(240, Number(t.studyMinutes) || 25)),
            short_break_minutes: Math.max(1, Math.min(60, Number(t.shortBreakMinutes) || 5)),
            long_break_minutes: Math.max(1, Math.min(90, Number(t.longBreakMinutes) || 15)),
            cycles_before_long_break: Math.max(1, Math.min(12, Number(t.cyclesBeforeLongBreak) || 4)),
            auto_transition: t.autoTransition !== false,
            is_preset: !!t.isPreset,
          })),
          'id'
        );
      }
    }
  },

  // ==================== SESSIONS ====================
  async listUserSessions(userId) {
    const [sessions, breaks] = await Promise.all([
      supabaseClient.select('study_sessions', `user_id=eq.${enc(userId)}&order=started_at.desc`),
      supabaseClient.select('session_breaks', `user_id=eq.${enc(userId)}`),
    ]);
    const breakMap = new Map();
    for (const b of breaks || []) {
      if (!breakMap.has(b.session_id)) breakMap.set(b.session_id, []);
      breakMap.get(b.session_id).push(b);
    }
    return (sessions || []).map((s) => mapSessionFromDb(s, breakMap.get(s.id) || []));
  },

  async findSessionByClientId(userId, clientSessionId) {
    const rows = await supabaseClient.select(
      'study_sessions',
      `user_id=eq.${enc(userId)}&client_session_id=eq.${enc(clientSessionId)}&limit=1`
    );
    if (!rows?.[0]) return null;
    const breaks = await supabaseClient.select('session_breaks', `session_id=eq.${enc(rows[0].id)}`);
    return mapSessionFromDb(rows[0], breaks || []);
  },

  async insertSession(record) {
    await supabaseClient.insert('study_sessions', {
      id: record.id,
      client_session_id: record.clientSessionId,
      user_id: record.userId,
      subject_id: record.subjectId,
      subject_name: record.subjectName,
      mode: record.mode,
      technique_name: record.techniqueName,
      location: record.location,
      started_at: record.startedAt,
      ended_at: record.endedAt,
      gross_active_seconds: record.grossActiveSeconds,
      initial_verified_study_seconds: record.initialVerifiedStudySeconds,
      verified_study_seconds: record.verifiedStudySeconds,
      verified_break_seconds: record.verifiedBreakSeconds,
      completed_cycles: record.completedCycles,
      topics_covered: record.topicsCovered,
      topics_remaining: record.topicsRemaining,
      tasks_completed: record.tasksCompleted,
      notes: record.notes,
    });

    if (Array.isArray(record.breaks) && record.breaks.length > 0) {
      await supabaseClient.insert(
        'session_breaks',
        record.breaks.map((b) => ({
          id: b.id,
          session_id: record.id,
          user_id: record.userId,
          started_at: b.startedAt,
          ended_at: b.endedAt,
          duration_seconds: b.durationSeconds,
          is_manual: b.isManual !== false,
        }))
      );
    }

    await supabaseClient.upsert(
      'live_presence',
      { user_id: record.userId, is_studying: false, is_on_break: false, updated_at: new Date().toISOString() },
      'user_id'
    );
  },

  async updateSessionBreaks(userId, sessionId, { breaks, verifiedBreakSeconds, verifiedStudySeconds }) {
    await supabaseClient.update(
      'study_sessions',
      `id=eq.${enc(sessionId)}&user_id=eq.${enc(userId)}`,
      { verified_break_seconds: verifiedBreakSeconds, verified_study_seconds: verifiedStudySeconds }
    );
    await supabaseClient.remove('session_breaks', `session_id=eq.${enc(sessionId)}&user_id=eq.${enc(userId)}`);
    if (breaks.length > 0) {
      await supabaseClient.insert(
        'session_breaks',
        breaks.map((b) => ({
          id: b.id,
          session_id: sessionId,
          user_id: userId,
          started_at: b.startedAt,
          ended_at: b.endedAt,
          duration_seconds: b.durationSeconds,
          is_manual: b.isManual !== false,
        }))
      );
    }
  },

  async updateSessionNotes(userId, sessionId, patch) {
    const dbPatch = {};
    if (patch.subjectId !== undefined) dbPatch.subject_id = patch.subjectId;
    if (patch.subjectName !== undefined) dbPatch.subject_name = patch.subjectName;
    if (patch.topicsCovered !== undefined) dbPatch.topics_covered = patch.topicsCovered;
    if (patch.topicsRemaining !== undefined) dbPatch.topics_remaining = patch.topicsRemaining;
    if (patch.tasksCompleted !== undefined) dbPatch.tasks_completed = patch.tasksCompleted;
    if (patch.notes !== undefined) dbPatch.notes = patch.notes;
    await supabaseClient.update('study_sessions', `id=eq.${enc(sessionId)}&user_id=eq.${enc(userId)}`, dbPatch);
  },

  async getSessionById(userId, sessionId) {
    const rows = await supabaseClient.select(
      'study_sessions',
      `id=eq.${enc(sessionId)}&user_id=eq.${enc(userId)}&limit=1`
    );
    if (!rows?.[0]) return null;
    const breaks = await supabaseClient.select('session_breaks', `session_id=eq.${enc(sessionId)}`);
    return mapSessionFromDb(rows[0], breaks || []);
  },

  // ==================== SOCIAL, PRESENCE & LEADERBOARD ====================
  async getSocialSnapshot(selfId = null) {
    const [profiles, prefs, sessions, presenceRows, friendships, friendRequests, userBlocks] =
      await Promise.all([
        supabaseClient.select('profiles', 'is_demo_seed=eq.false'),
        supabaseClient.select('user_preferences', ''),
        supabaseClient.select('study_sessions', 'select=user_id,started_at,verified_study_seconds'),
        supabaseClient.select('live_presence', ''),
        selfId ? supabaseClient.select('friendships', `user_id=eq.${enc(selfId)}`) : Promise.resolve([]),
        selfId
          ? supabaseClient.select('friend_requests', `or=(sender_id.eq.${enc(selfId)},recipient_id.eq.${enc(selfId)})`)
          : Promise.resolve([]),
        selfId
          ? supabaseClient.select('user_blocks', `or=(blocker_id.eq.${enc(selfId)},blocked_id.eq.${enc(selfId)})`)
          : Promise.resolve([]),
      ]);

    const prefMap = new Map((prefs || []).map((p) => [p.user_id, p]));
    const users = (profiles || []).map((p) => mapProfileFromDb(p, prefMap.get(p.id) || null));

    const livePresence = {};
    for (const row of presenceRows || []) {
      livePresence[row.user_id] = {
        userId: row.user_id,
        isStudying: !!row.is_studying,
        isOnBreak: !!row.is_on_break,
        location: row.location || 'Library',
        customLocation: row.custom_location || '',
        subjectName: row.subject_name || '',
        mode: row.mode || 'pomodoro',
        startedAt: row.started_at,
        updatedAt: row.updated_at,
      };
    }

    return {
      users,
      sessions: (sessions || []).map((s) => ({
        userId: s.user_id,
        startedAt: s.started_at,
        verifiedStudySeconds: s.verified_study_seconds || 0,
      })),
      livePresence,
      friendships: (friendships || []).map((f) => ({ userId: f.user_id, friendId: f.friend_id })),
      friendRequests: (friendRequests || []).map((r) => ({
        id: r.id,
        senderId: r.sender_id,
        recipientId: r.recipient_id,
        status: r.status,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      userBlocks: (userBlocks || []).map((b) => ({
        id: b.id,
        blockerId: b.blocker_id,
        blockedId: b.blocked_id,
        createdAt: b.created_at,
      })),
    };
  },

  async upsertPresence(userId, data) {
    const row = {
      user_id: userId,
      is_studying: !!data.isStudying,
      is_on_break: !!data.isOnBreak,
      location: data.location || 'Library',
      custom_location: data.customLocation || '',
      subject_name: data.subjectName || '',
      mode: data.mode || 'pomodoro',
      started_at: data.startedAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await supabaseClient.upsert('live_presence', row, 'user_id');
    return {
      userId,
      isStudying: row.is_studying,
      isOnBreak: row.is_on_break,
      location: row.location,
      customLocation: row.custom_location,
      subjectName: row.subject_name,
      mode: row.mode,
      startedAt: row.started_at,
      updatedAt: row.updated_at,
    };
  },

  async createFriendRequest(reqRec) {
    await supabaseClient.insert('friend_requests', {
      id: reqRec.id,
      sender_id: reqRec.senderId,
      recipient_id: reqRec.recipientId,
      status: reqRec.status,
      created_at: reqRec.createdAt,
      updated_at: reqRec.updatedAt,
    });
    return reqRec;
  },

  async getFriendRequestById(requestId) {
    const rows = await supabaseClient.select('friend_requests', `id=eq.${enc(requestId)}&limit=1`);
    const r = rows?.[0];
    if (!r) return null;
    return {
      id: r.id,
      senderId: r.sender_id,
      recipientId: r.recipient_id,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  },

  async updateFriendRequestStatus(requestId, status) {
    const updatedAt = new Date().toISOString();
    await supabaseClient.update('friend_requests', `id=eq.${enc(requestId)}`, {
      status,
      updated_at: updatedAt,
    });
    return updatedAt;
  },

  async addMutualFriendship(userA, userB) {
    const id1 = `frnd_${userA}_${userB}`;
    const id2 = `frnd_${userB}_${userA}`;
    await supabaseClient.upsert(
      'friendships',
      [
        { id: id1, user_id: userA, friend_id: userB },
        { id: id2, user_id: userB, friend_id: userA },
      ],
      'user_id,friend_id'
    );
  },

  async removeMutualFriendship(userA, userB) {
    await supabaseClient.remove('friendships', `user_id=eq.${enc(userA)}&friend_id=eq.${enc(userB)}`);
    await supabaseClient.remove('friendships', `user_id=eq.${enc(userB)}&friend_id=eq.${enc(userA)}`);
  },

  // ==================== CHAT ACCESS & SAFETY ====================
  async getFriendIds(userId) {
    const rows = await supabaseClient.select('friendships', `user_id=eq.${enc(userId)}&select=friend_id`);
    return (rows || []).map((r) => r.friend_id);
  },

  async areFriends(userA, userB) {
    const rows = await supabaseClient.select(
      'friendships',
      `user_id=eq.${enc(userA)}&friend_id=eq.${enc(userB)}&select=id&limit=1`
    );
    return (rows || []).length > 0;
  },

  async isBlockedBetween(userA, userB) {
    const rows = await supabaseClient.select(
      'user_blocks',
      `or=(and(blocker_id.eq.${enc(userA)},blocked_id.eq.${enc(userB)}),and(blocker_id.eq.${enc(userB)},blocked_id.eq.${enc(userA)}))&select=id&limit=1`
    );
    return (rows || []).length > 0;
  },

  async listBlockedUsers(blockerId) {
    const rows = await supabaseClient.select('user_blocks', `blocker_id=eq.${enc(blockerId)}`);
    if (!rows || rows.length === 0) return [];
    const ids = rows.map((r) => r.blocked_id);
    const profiles = await supabaseClient.select(
      'profiles',
      `id=in.(${ids.map((i) => enc(i)).join(',')})`
    );
    const pMap = new Map((profiles || []).map((p) => [p.id, p]));
    return rows
      .map((b) => {
        const u = pMap.get(b.blocked_id);
        if (!u) return null;
        return {
          id: b.id,
          userId: u.id,
          username: u.username,
          displayName: u.display_name,
          avatarUrl: u.avatar_url || `/avatars/${u.avatar_id || 'avatar-01'}.svg`,
          createdAt: b.created_at,
        };
      })
      .filter(Boolean);
  },

  async setUserBlock(blockerId, blockedId, block, blockId) {
    if (block) {
      await supabaseClient.upsert(
        'user_blocks',
        { id: blockId, blocker_id: blockerId, blocked_id: blockedId },
        'blocker_id,blocked_id'
      );
    } else {
      await supabaseClient.remove(
        'user_blocks',
        `blocker_id=eq.${enc(blockerId)}&blocked_id=eq.${enc(blockedId)}`
      );
    }
  },

  async createModerationReport(rep) {
    await supabaseClient.insert('moderation_reports', {
      id: rep.id,
      reporter_id: rep.reporterId,
      target_user_id: rep.targetUserId,
      message_id: rep.messageId,
      community_id: rep.communityId,
      scope: rep.scope,
      reason: rep.reason,
      status: rep.status,
      created_at: rep.createdAt,
    });
  },

  // ==================== COMMUNITIES ====================
  async getCommunitiesSnapshot() {
    const [comms, memberships, profiles, prefs, presenceRows] = await Promise.all([
      supabaseClient.select('communities', 'order=created_at.desc'),
      supabaseClient.select('community_memberships', ''),
      supabaseClient.select('profiles', 'is_demo_seed=eq.false'),
      supabaseClient.select('user_preferences', ''),
      supabaseClient.select('live_presence', ''),
    ]);

    const prefMap = new Map((prefs || []).map((p) => [p.user_id, p]));
    const users = (profiles || []).map((p) => mapProfileFromDb(p, prefMap.get(p.id) || null));
    const livePresence = {};
    for (const row of presenceRows || []) {
      livePresence[row.user_id] = {
        userId: row.user_id,
        isStudying: !!row.is_studying,
        location: row.location || 'Library',
      };
    }

    return {
      communities: (comms || []).map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description || '',
        category: c.category || 'General',
        avatarId: c.avatar_id || 'avatar-01',
        avatarUrl: c.avatar_url || '/avatars/avatar-01.svg',
        visibility: c.visibility || 'public',
        ownerId: c.owner_id,
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      })),
      memberships: (memberships || []).map((m) => ({
        id: m.id,
        communityId: m.community_id,
        userId: m.user_id,
        role: m.role,
        joinedAt: m.joined_at,
      })),
      users,
      livePresence,
    };
  },

  async createCommunityRecord(community, ownerMembership, initialInvite = null) {
    await supabaseClient.insert('communities', {
      id: community.id,
      name: community.name,
      slug: community.slug,
      description: community.description,
      category: community.category,
      avatar_id: community.avatarId,
      avatar_url: community.avatarUrl,
      visibility: community.visibility,
      owner_id: community.ownerId,
      created_at: community.createdAt,
      updated_at: community.updatedAt,
    });
    await supabaseClient.insert('community_memberships', {
      id: ownerMembership.id,
      community_id: ownerMembership.communityId,
      user_id: ownerMembership.userId,
      role: ownerMembership.role,
      joined_at: ownerMembership.joinedAt,
    });
    if (initialInvite) {
      await supabaseClient.insert('community_invitations', {
        id: initialInvite.id,
        community_id: initialInvite.communityId,
        code: initialInvite.code,
        created_by: initialInvite.createdBy,
        invited_user_id: initialInvite.invitedUserId,
        max_uses: initialInvite.maxUses,
        uses_count: initialInvite.usesCount,
        revoked: false,
        expires_at: initialInvite.expiresAt,
        created_at: initialInvite.createdAt,
      });
    }
  },

  async updateCommunityRecord(communityId, patch) {
    const dbPatch = {};
    if (patch.name !== undefined) dbPatch.name = patch.name;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.category !== undefined) dbPatch.category = patch.category;
    if (patch.visibility !== undefined) dbPatch.visibility = patch.visibility;
    if (patch.avatarId !== undefined) dbPatch.avatar_id = patch.avatarId;
    if (patch.avatarUrl !== undefined) dbPatch.avatar_url = patch.avatarUrl;
    if (patch.ownerId !== undefined) dbPatch.owner_id = patch.ownerId;
    await supabaseClient.update('communities', `id=eq.${enc(communityId)}`, dbPatch);
  },

  async deleteCommunityRecord(communityId) {
    await supabaseClient.remove('communities', `id=eq.${enc(communityId)}`);
  },

  async addCommunityMembership(mem) {
    await supabaseClient.insert('community_memberships', {
      id: mem.id,
      community_id: mem.communityId,
      user_id: mem.userId,
      role: mem.role,
      joined_at: mem.joinedAt,
    });
  },

  async updateCommunityMembershipRole(communityId, userId, role) {
    await supabaseClient.update(
      'community_memberships',
      `community_id=eq.${enc(communityId)}&user_id=eq.${enc(userId)}`,
      { role }
    );
  },

  async removeCommunityMembership(communityId, userId) {
    await supabaseClient.remove(
      'community_memberships',
      `community_id=eq.${enc(communityId)}&user_id=eq.${enc(userId)}`
    );
  },

  async listCommunityInvitations(communityId) {
    const rows = await supabaseClient.select(
      'community_invitations',
      `community_id=eq.${enc(communityId)}&revoked=eq.false`
    );
    return (rows || []).map((i) => ({
      id: i.id,
      communityId: i.community_id,
      code: i.code,
      createdBy: i.created_by,
      invitedUserId: i.invited_user_id,
      maxUses: i.max_uses,
      usesCount: i.uses_count || 0,
      revoked: !!i.revoked,
      expiresAt: i.expires_at,
      createdAt: i.created_at,
    }));
  },

  async findCommunityInviteByCode(code) {
    const rows = await supabaseClient.select(
      'community_invitations',
      `code=eq.${enc(code)}&revoked=eq.false&limit=1`
    );
    const i = rows?.[0];
    if (!i) return null;
    return {
      id: i.id,
      communityId: i.community_id,
      code: i.code,
      createdBy: i.created_by,
      invitedUserId: i.invited_user_id,
      maxUses: i.max_uses,
      usesCount: i.uses_count || 0,
      revoked: !!i.revoked,
      expiresAt: i.expires_at,
      createdAt: i.created_at,
    };
  },

  async createCommunityInvite(inv) {
    await supabaseClient.insert('community_invitations', {
      id: inv.id,
      community_id: inv.communityId,
      code: inv.code,
      created_by: inv.createdBy,
      invited_user_id: inv.invitedUserId,
      max_uses: inv.maxUses,
      uses_count: inv.usesCount,
      revoked: false,
      expires_at: inv.expiresAt,
      created_at: inv.createdAt,
    });
  },

  async incrementInviteUses(inviteId, nextCount) {
    await supabaseClient.update('community_invitations', `id=eq.${enc(inviteId)}`, {
      uses_count: nextCount,
    });
  },

  async revokeCommunityInvite(communityId, inviteId) {
    await supabaseClient.update(
      'community_invitations',
      `id=eq.${enc(inviteId)}&community_id=eq.${enc(communityId)}`,
      { revoked: true }
    );
  },

  async listCommunityReports(communityId) {
    const rows = await supabaseClient.select(
      'moderation_reports',
      `community_id=eq.${enc(communityId)}&order=created_at.desc`
    );
    return (rows || []).map((r) => ({
      id: r.id,
      reporterId: r.reporter_id,
      targetUserId: r.target_user_id,
      messageId: r.message_id,
      communityId: r.community_id,
      scope: r.scope,
      reason: r.reason,
      status: r.status,
      resolvedBy: r.resolved_by,
      resolvedAt: r.resolved_at,
      resolutionNote: r.resolution_note,
      createdAt: r.created_at,
    }));
  },

  async resolveCommunityReport(communityId, reportId, patch) {
    await supabaseClient.update(
      'moderation_reports',
      `id=eq.${enc(reportId)}&community_id=eq.${enc(communityId)}`,
      {
        status: patch.status,
        resolved_by: patch.resolvedBy,
        resolved_at: patch.resolvedAt,
        resolution_note: patch.resolutionNote,
      }
    );
  },
};
