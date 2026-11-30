import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { hashPassword } from '../middleware/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = process.env.VERCEL ? '/tmp' : path.resolve(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'study_db.json');

const MAX_SESSION_SECONDS = 16 * 3600; // 16h sanity cap
const MAX_CLOCK_SKEW_MS = 120 * 1000;

export const AVATAR_IDS = [
  'avatar-01',
  'avatar-02',
  'avatar-03',
  'avatar-04',
  'avatar-05',
  'avatar-06',
  'avatar-07',
  'avatar-08',
  'avatar-09',
  'avatar-10',
];

export function pickRandomAvatarId() {
  return AVATAR_IDS[Math.floor(Math.random() * AVATAR_IDS.length)];
}

export function resolveAvatarUrl(user) {
  if (user?.avatarUrl && user.avatarUrl.startsWith('/avatars/')) return user.avatarUrl;
  if (user?.avatarId && AVATAR_IDS.includes(user.avatarId)) return `/avatars/${user.avatarId}.svg`;
  return user?.avatarUrl || '/avatars/avatar-01.svg';
}

function getMondayStart(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sun, 1=Mon...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getDayStart(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getMonthStart(date = new Date()) {
  const d = new Date(date);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

function toDateKey(isoOrMs) {
  const d = new Date(isoOrMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildSeedData() {
  const now = Date.now();
  const hour = 3600 * 1000;
  const day = 24 * hour;

  const demoUsers = [
    {
      id: 'user_demo_student',
      username: 'ren_takahashi',
      displayName: 'Ren Takahashi',
      email: 'ren@mochi.study',
      passwordHash: hashPassword('mochi2026'),
      avatarUrl: 'https://api.dicebear.com/9.x/notionists/svg?seed=Ren&backgroundColor=ffd5dc',
      bio: 'CS & Applied Math • Building daily focus habits in the quiet corner.',
      preferredLocation: 'Library',
      dailyGoalMinutes: 240,
      weeklyGoalMinutes: 1500,
      theme: 'sakura',
      privacy: { showLiveStatus: true, showSubject: true, onLeaderboard: true },
      isDemoSeed: false,
      createdAt: new Date(now - 35 * day).toISOString(),
    },
    {
      id: 'seed_hana',
      username: 'hana_sato',
      displayName: 'Hana Sato',
      email: 'hana@seed.local',
      passwordHash: null,
      avatarUrl: 'https://api.dicebear.com/9.x/notionists/svg?seed=Hana&backgroundColor=ffe4e6',
      bio: 'Med student • Anatomy & Pharmacology',
      preferredLocation: 'Library',
      dailyGoalMinutes: 300,
      weeklyGoalMinutes: 1800,
      theme: 'sakura',
      privacy: { showLiveStatus: true, showSubject: true, onLeaderboard: true },
      isDemoSeed: true,
      createdAt: new Date(now - 45 * day).toISOString(),
    },
    {
      id: 'seed_kenji',
      username: 'kenji_mori',
      displayName: 'Kenji Mori',
      email: 'kenji@seed.local',
      passwordHash: null,
      avatarUrl: 'https://api.dicebear.com/9.x/notionists/svg?seed=Kenji&backgroundColor=fecdd3',
      bio: 'Algorithms & Systems Engineering',
      preferredLocation: 'Hostel / Room',
      dailyGoalMinutes: 240,
      weeklyGoalMinutes: 1440,
      theme: 'crimson',
      privacy: { showLiveStatus: true, showSubject: true, onLeaderboard: true },
      isDemoSeed: true,
      createdAt: new Date(now - 40 * day).toISOString(),
    },
    {
      id: 'seed_aiko',
      username: 'aiko_lin',
      displayName: 'Aiko Lin',
      email: 'aiko@seed.local',
      passwordHash: null,
      avatarUrl: 'https://api.dicebear.com/9.x/notionists/svg?seed=Aiko&backgroundColor=fce7f3',
      bio: 'Architecture & Urban Design',
      preferredLocation: 'Classroom',
      dailyGoalMinutes: 180,
      weeklyGoalMinutes: 1200,
      theme: 'sakura',
      privacy: { showLiveStatus: true, showSubject: true, onLeaderboard: true },
      isDemoSeed: true,
      createdAt: new Date(now - 28 * day).toISOString(),
    },
    {
      id: 'seed_devon',
      username: 'devon_k',
      displayName: 'Devon Kapoor',
      email: 'devon@seed.local',
      passwordHash: null,
      avatarUrl: 'https://api.dicebear.com/9.x/notionists/svg?seed=Devon&backgroundColor=fee2e2',
      bio: 'Quantitative Finance & Linear Algebra',
      preferredLocation: 'Library',
      dailyGoalMinutes: 210,
      weeklyGoalMinutes: 1350,
      theme: 'crimson',
      privacy: { showLiveStatus: true, showSubject: false, onLeaderboard: true },
      isDemoSeed: true,
      createdAt: new Date(now - 30 * day).toISOString(),
    },
    {
      id: 'seed_mei',
      username: 'mei_chen',
      displayName: 'Mei Chen',
      email: 'mei@seed.local',
      passwordHash: null,
      avatarUrl: 'https://api.dicebear.com/9.x/notionists/svg?seed=Mei&backgroundColor=fff1f2',
      bio: 'Neuroscience & Organic Chemistry',
      preferredLocation: 'Hostel / Room',
      dailyGoalMinutes: 180,
      weeklyGoalMinutes: 1100,
      theme: 'sakura',
      privacy: { showLiveStatus: true, showSubject: true, onLeaderboard: true },
      isDemoSeed: true,
      createdAt: new Date(now - 20 * day).toISOString(),
    },
  ];

  // Friendships for demo user
  const friendships = [
    { userId: 'user_demo_student', friendId: 'seed_hana' },
    { userId: 'user_demo_student', friendId: 'seed_kenji' },
    { userId: 'user_demo_student', friendId: 'seed_aiko' },
    { userId: 'user_demo_student', friendId: 'seed_devon' },
  ];

  // Live presence for seed peers so The Library feels alive
  const livePresence = {
    seed_hana: {
      userId: 'seed_hana',
      isStudying: true,
      isOnBreak: false,
      location: 'Library',
      customLocation: '3rd Floor Quiet Wing',
      subjectName: 'Neuroanatomy',
      mode: 'pomodoro',
      startedAt: new Date(now - 38 * 60 * 1000).toISOString(),
      updatedAt: new Date(now).toISOString(),
    },
    seed_kenji: {
      userId: 'seed_kenji',
      isStudying: true,
      isOnBreak: false,
      location: 'Hostel / Room',
      customLocation: '',
      subjectName: 'Distributed Systems',
      mode: 'pomodoro',
      startedAt: new Date(now - 22 * 60 * 1000).toISOString(),
      updatedAt: new Date(now).toISOString(),
    },
    seed_aiko: {
      userId: 'seed_aiko',
      isStudying: true,
      isOnBreak: true,
      location: 'Classroom',
      customLocation: 'Studio B',
      subjectName: 'Structural Mechanics',
      mode: 'countdown',
      startedAt: new Date(now - 54 * 60 * 1000).toISOString(),
      updatedAt: new Date(now).toISOString(),
    },
    seed_devon: {
      userId: 'seed_devon',
      isStudying: true,
      isOnBreak: false,
      location: 'Library',
      customLocation: '',
      subjectName: '',
      mode: 'stopwatch',
      startedAt: new Date(now - 71 * 60 * 1000).toISOString(),
      updatedAt: new Date(now).toISOString(),
    },
  };

  const subjects = [
    { id: 'subj_math', userId: 'user_demo_student', name: 'Mathematics', color: '#C87D87', weeklyTargetMinutes: 420 },
    { id: 'subj_cs', userId: 'user_demo_student', name: 'Algorithms & CS', color: '#8B263E', weeklyTargetMinutes: 480 },
    { id: 'subj_phys', userId: 'user_demo_student', name: 'Quantum Mechanics', color: '#D97706', weeklyTargetMinutes: 300 },
    { id: 'subj_jp', userId: 'user_demo_student', name: 'Japanese Literature', color: '#059669', weeklyTargetMinutes: 180 },
  ];

  const topics = [
    { id: 'top_1', userId: 'user_demo_student', subjectId: 'subj_math', title: 'Matrices & Row Reduction', status: 'completed', carriedForwardCount: 0, plannedDate: toDateKey(now - 2 * day), completedAt: new Date(now - 2 * day).toISOString() },
    { id: 'top_2', userId: 'user_demo_student', subjectId: 'subj_math', title: 'Determinants & Cofactors', status: 'completed', carriedForwardCount: 0, plannedDate: toDateKey(now - day), completedAt: new Date(now - day).toISOString() },
    { id: 'top_3', userId: 'user_demo_student', subjectId: 'subj_math', title: 'Eigenvalues & Characteristic Polynomials', status: 'completed', carriedForwardCount: 0, plannedDate: toDateKey(now), completedAt: new Date(now - 3 * hour).toISOString() },
    { id: 'top_4', userId: 'user_demo_student', subjectId: 'subj_math', title: 'Eigenvectors & Diagonalization', status: 'in_progress', carriedForwardCount: 1, plannedDate: toDateKey(now), completedAt: null },
    { id: 'top_5', userId: 'user_demo_student', subjectId: 'subj_math', title: 'Applications of Matrices (Markov Chains)', status: 'pending', carriedForwardCount: 1, plannedDate: toDateKey(now + day), completedAt: null },
    { id: 'top_6', userId: 'user_demo_student', subjectId: 'subj_cs', title: 'Dynamic Programming on Trees', status: 'completed', carriedForwardCount: 0, plannedDate: toDateKey(now - day), completedAt: new Date(now - day).toISOString() },
    { id: 'top_7', userId: 'user_demo_student', subjectId: 'subj_cs', title: 'Segment Trees & Lazy Propagation', status: 'pending', carriedForwardCount: 0, plannedDate: toDateKey(now), completedAt: null },
    { id: 'top_8', userId: 'user_demo_student', subjectId: 'subj_phys', title: 'Schrodinger Wave Equation', status: 'completed', carriedForwardCount: 0, plannedDate: toDateKey(now - 3 * day), completedAt: new Date(now - 3 * day).toISOString() },
    { id: 'top_9', userId: 'user_demo_student', subjectId: 'subj_phys', title: 'Quantum Harmonic Oscillator', status: 'pending', carriedForwardCount: 0, plannedDate: toDateKey(now + day), completedAt: null },
    { id: 'top_10', userId: 'user_demo_student', subjectId: 'subj_jp', title: 'Natsume Soseki — Kokoro Ch. 1-4', status: 'completed', carriedForwardCount: 0, plannedDate: toDateKey(now - 4 * day), completedAt: new Date(now - 4 * day).toISOString() },
  ];

  const techniques = [
    { id: 'tech_classic', userId: 'user_demo_student', name: 'Classic Pomodoro', mode: 'pomodoro', studyMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, cyclesBeforeLongBreak: 4, autoTransition: true, isPreset: true },
    { id: 'tech_deep', userId: 'user_demo_student', name: 'Deep Work', mode: 'pomodoro', studyMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 20, cyclesBeforeLongBreak: 3, autoTransition: true, isPreset: true },
    { id: 'tech_long', userId: 'user_demo_student', name: 'Long Focus', mode: 'pomodoro', studyMinutes: 90, shortBreakMinutes: 15, longBreakMinutes: 30, cyclesBeforeLongBreak: 2, autoTransition: false, isPreset: true },
  ];

  // Generate realistic verified study sessions over the last 14 days for demo & seed users
  const sessions = [];
  const addSeedSession = (userId, daysAgo, hoursOffset, durationMins, breakMins, subjectId, subjectName, location, mode = 'pomodoro', cycles = 2, covered = [], remaining = [], notes = '') => {
    const startMs = now - daysAgo * day - hoursOffset * hour;
    const totalSpanSec = (durationMins + breakMins) * 60;
    const endMs = startMs + totalSpanSec * 1000;
    sessions.push({
      id: `sess_${crypto.randomUUID().slice(0, 8)}`,
      clientSessionId: `seed_${userId}_${daysAgo}_${hoursOffset}`,
      userId,
      subjectId,
      subjectName,
      mode,
      techniqueName: mode === 'pomodoro' ? 'Deep Work' : 'Focus Flow',
      location,
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
      grossActiveSeconds: (durationMins + breakMins) * 60,
      verifiedStudySeconds: durationMins * 60,
      verifiedBreakSeconds: breakMins * 60,
      breaks: breakMins > 0 ? [{ id: `brk_${crypto.randomUUID().slice(0, 6)}`, startedAt: new Date(startMs + 25 * 60000).toISOString(), endedAt: new Date(startMs + (25 + breakMins) * 60000).toISOString(), durationSeconds: breakMins * 60, isManual: false }] : [],
      completedCycles: cycles,
      topicsCovered: covered,
      topicsRemaining: remaining,
      tasksCompleted: covered,
      notes,
      isDemoSeed: userId !== 'user_demo_student',
      createdAt: new Date(endMs).toISOString(),
    });
  };

  // Demo student's 10-day streak & rich history
  addSeedSession('user_demo_student', 0, 3, 95, 15, 'subj_math', 'Mathematics', 'Library', 'pomodoro', 2, ['Eigenvalues & Characteristic Polynomials'], ['Eigenvectors & Diagonalization'], 'Solved 8 practice problems on 3x3 characteristic equations.');
  addSeedSession('user_demo_student', 1, 5, 110, 15, 'subj_cs', 'Algorithms & CS', 'Library', 'pomodoro', 2, ['Dynamic Programming on Trees'], ['Segment Trees & Lazy Propagation'], 'Implemented tree rerooting DP cleanly.');
  addSeedSession('user_demo_student', 1, 2, 50, 10, 'subj_math', 'Mathematics', 'Hostel / Room', 'pomodoro', 1, ['Determinants & Cofactors'], ['Eigenvalues'], 'Reviewed Laplace expansion.');
  addSeedSession('user_demo_student', 2, 4, 85, 10, 'subj_math', 'Mathematics', 'Library', 'countdown', 0, ['Matrices & Row Reduction'], ['Determinants'], 'Gaussian elimination speed drills.');
  addSeedSession('user_demo_student', 3, 6, 75, 10, 'subj_phys', 'Quantum Mechanics', 'Classroom', 'pomodoro', 2, ['Schrodinger Wave Equation'], ['Quantum Harmonic Oscillator'], 'Derived 1D infinite well states.');
  addSeedSession('user_demo_student', 4, 3, 65, 5, 'subj_jp', 'Japanese Literature', 'Library', 'stopwatch', 0, ['Natsume Soseki — Kokoro Ch. 1-4'], [], 'Annotated kanji readings.');
  addSeedSession('user_demo_student', 5, 5, 120, 20, 'subj_cs', 'Algorithms & CS', 'Library', 'pomodoro', 3, ['Graph Shortest Paths'], ['Tree DP'], 'Dijkstra + Bellman-Ford proofs.');
  addSeedSession('user_demo_student', 6, 4, 90, 15, 'subj_math', 'Mathematics', 'Hostel / Room', 'pomodoro', 2, ['Vector Spaces & Basis'], ['Matrices'], 'Rank-nullity theorem notes.');
  addSeedSession('user_demo_student', 7, 5, 105, 15, 'subj_cs', 'Algorithms & CS', 'Library', 'pomodoro', 2, ['Binary Lifting'], [], 'LCA implementation.');
  addSeedSession('user_demo_student', 8, 3, 60, 10, 'subj_phys', 'Quantum Mechanics', 'Library', 'countdown', 0, ['Wave-Particle Duality'], [], 'De Broglie problems.');
  addSeedSession('user_demo_student', 9, 4, 80, 10, 'subj_math', 'Mathematics', 'Hostel / Room', 'pomodoro', 2, ['Linear Independence'], [], 'Clean proof practice.');

  // Seed peers' sessions (today, this week, last week)
  const peerConfigs = [
    { id: 'seed_hana', dailyMins: [140, 190, 165, 150, 180, 120, 160, 145, 170, 130], loc: 'Library', subj: 'Neuroanatomy' },
    { id: 'seed_kenji', dailyMins: [110, 145, 130, 95, 160, 110, 80, 150, 140, 125], loc: 'Hostel / Room', subj: 'Distributed Systems' },
    { id: 'seed_aiko', dailyMins: [80, 120, 95, 110, 85, 60, 105, 90, 75, 115], loc: 'Classroom', subj: 'Structural Mechanics' },
    { id: 'seed_devon', dailyMins: [130, 105, 150, 115, 90, 140, 120, 100, 85, 95], loc: 'Library', subj: 'Linear Algebra' },
    { id: 'seed_mei', dailyMins: [65, 90, 75, 80, 100, 55, 70, 85, 60, 95], loc: 'Hostel / Room', subj: 'Organic Chemistry' },
  ];

  peerConfigs.forEach((p) => {
    p.dailyMins.forEach((mins, dIdx) => {
      addSeedSession(p.id, dIdx, 3, mins, 15, null, p.subj, p.loc, 'pomodoro', Math.max(1, Math.floor(mins / 45)));
    });
  });

  return {
    users: demoUsers,
    friendships,
    friendRequests: [],
    conversations: [],
    privateMessages: [],
    communityMessages: [
      {
        id: 'comm_welcome_1',
        roomId: 'main',
        userId: 'seed_hana',
        body: 'Welcome to the Mochi Study Community! Drop your study goal for today 🌸',
        createdAt: new Date(now - 3600 * 1000).toISOString(),
      },
      {
        id: 'comm_welcome_2',
        roomId: 'main',
        userId: 'seed_kenji',
        body: 'Wrapping up two 50/10 Deep Work blocks on Distributed Systems. Good luck everyone!',
        createdAt: new Date(now - 1800 * 1000).toISOString(),
      },
    ],
    userBlocks: [],
    moderationReports: [],
    livePresence,
    subjects,
    topics,
    techniques,
    sessions,
  };
}

function buildEmptyDb() {
  return {
    users: [],
    friendships: [],
    friendRequests: [],
    conversations: [],
    privateMessages: [],
    communityMessages: [],
    communities: [],
    communityMemberships: [],
    communityInvitations: [],
    userBlocks: [],
    moderationReports: [],
    livePresence: {},
    subjects: [],
    topics: [],
    techniques: [],
    sessions: [],
  };
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const empty = buildEmptyDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(empty, null, 2));
  }
}

function migrateDbShape(db) {
  if (!Array.isArray(db.users)) db.users = [];
  if (!Array.isArray(db.friendships)) db.friendships = [];
  if (!Array.isArray(db.friendRequests)) db.friendRequests = [];
  if (!Array.isArray(db.conversations)) db.conversations = [];
  if (!Array.isArray(db.privateMessages)) db.privateMessages = [];
  if (!Array.isArray(db.communityMessages)) db.communityMessages = [];
  if (!Array.isArray(db.communities)) db.communities = [];
  if (!Array.isArray(db.communityMemberships)) db.communityMemberships = [];
  if (!Array.isArray(db.communityInvitations)) db.communityInvitations = [];
  if (!Array.isArray(db.userBlocks)) db.userBlocks = [];
  if (!Array.isArray(db.moderationReports)) db.moderationReports = [];
  if (!db.livePresence || typeof db.livePresence !== 'object') db.livePresence = {};
  if (!Array.isArray(db.subjects)) db.subjects = [];
  if (!Array.isArray(db.topics)) db.topics = [];
  if (!Array.isArray(db.techniques)) db.techniques = [];
  if (!Array.isArray(db.sessions)) db.sessions = [];
  return db;
}

function readDb() {
  ensureDb();
  try {
    return migrateDbShape(JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')));
  } catch {
    const empty = buildEmptyDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(empty, null, 2));
    return empty;
  }
}

function writeDb(data) {
  ensureDb();
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

export function computeStreak(userSessions) {
  const dayTotals = new Map();
  for (const s of userSessions) {
    if ((s.verifiedStudySeconds || 0) < 60) continue;
    const key = toDateKey(s.startedAt);
    dayTotals.set(key, (dayTotals.get(key) || 0) + s.verifiedStudySeconds);
  }

  const today = new Date();
  const todayKey = toDateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toDateKey(yesterday);

  let cursor = null;
  if (dayTotals.has(todayKey)) {
    cursor = new Date(today);
  } else if (dayTotals.has(yesterdayKey)) {
    cursor = new Date(yesterday);
  } else {
    return 0;
  }

  let streak = 0;
  while (true) {
    const key = toDateKey(cursor);
    if (dayTotals.has(key)) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function computeUserStats(userId, sessions) {
  const userSessions = sessions.filter((s) => s.userId === userId);
  const weekStart = getMondayStart();
  const dayStart = getDayStart();
  const monthStart = getMonthStart();

  let totalSeconds = 0;
  let weeklySeconds = 0;
  let todaySeconds = 0;
  let monthlySeconds = 0;
  const dayMap = new Map();

  for (const s of userSessions) {
    const sec = s.verifiedStudySeconds || 0;
    const startMs = new Date(s.startedAt).getTime();
    totalSeconds += sec;
    if (startMs >= weekStart.getTime()) weeklySeconds += sec;
    if (startMs >= dayStart.getTime()) todaySeconds += sec;
    if (startMs >= monthStart.getTime()) monthlySeconds += sec;

    const dKey = toDateKey(startMs);
    dayMap.set(dKey, (dayMap.get(dKey) || 0) + sec);
  }

  let bestDayKey = null;
  let bestDaySeconds = 0;
  for (const [k, v] of dayMap.entries()) {
    if (v > bestDaySeconds) {
      bestDaySeconds = v;
      bestDayKey = k;
    }
  }

  const activeDays = Math.max(1, dayMap.size);
  const avgDailySeconds = Math.round(totalSeconds / activeDays);
  const streak = computeStreak(userSessions);

  return {
    totalSeconds,
    weeklySeconds,
    todaySeconds,
    monthlySeconds,
    avgDailySeconds,
    bestDayKey,
    bestDaySeconds,
    streak,
    sessionCount: userSessions.length,
  };
}

export function sanitizePublicUser(user, stats) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarId: user.avatarId || 'avatar-01',
    avatarUrl: resolveAvatarUrl(user),
    bio: user.bio,
    preferredLocation: user.preferredLocation,
    isDemoSeed: !!user.isDemoSeed,
    privacy: user.privacy || { showLiveStatus: true, showSubject: true, onLeaderboard: true },
    stats,
    createdAt: user.createdAt,
  };
}

/**
 * Server-side timestamp verification for submitted study sessions.
 * Never trusts client-submitted study duration blindly.
 */
export function validateAndComputeSession(payload) {
  const now = Date.now();
  const startMs = new Date(payload.startedAt).getTime();
  const endMs = new Date(payload.endedAt).getTime();

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    throw new Error('Invalid session start or end timestamp');
  }
  if (endMs < startMs) {
    throw new Error('Session end time cannot precede start time');
  }
  if (endMs > now + MAX_CLOCK_SKEW_MS) {
    throw new Error('Session end time cannot be in the future');
  }

  const totalSpanSeconds = Math.min(MAX_SESSION_SECONDS, Math.round((endMs - startMs) / 1000));

  // Validate activeSegments if provided (each segment is uninterrupted active study)
  const hasSegmentsArray = Array.isArray(payload.activeSegments);
  let grossActiveSeconds = hasSegmentsArray ? 0 : totalSpanSeconds;
  if (hasSegmentsArray && payload.activeSegments.length > 0) {
    let segSum = 0;
    let lastEnd = startMs;
    const sorted = [...payload.activeSegments]
      .map((seg) => ({
        start: Math.max(startMs, new Date(seg.start).getTime()),
        end: Math.min(endMs, new Date(seg.end).getTime()),
      }))
      .filter((seg) => Number.isFinite(seg.start) && Number.isFinite(seg.end) && seg.end > seg.start)
      .sort((a, b) => a.start - b.start);

    for (const seg of sorted) {
      const clampedStart = Math.max(seg.start, lastEnd);
      if (seg.end > clampedStart) {
        segSum += Math.round((seg.end - clampedStart) / 1000);
        lastEnd = seg.end;
      }
    }
    grossActiveSeconds = Math.min(totalSpanSeconds, segSum);
  }

  // Validate breaks
  const validatedBreaks = [];
  let totalBreakSeconds = 0;
  if (Array.isArray(payload.breaks)) {
    for (const b of payload.breaks) {
      const bStart = new Date(b.startedAt).getTime();
      const bEnd = new Date(b.endedAt).getTime();
      let dur = 0;
      if (Number.isFinite(bStart) && Number.isFinite(bEnd) && bEnd >= bStart) {
        dur = Math.round((bEnd - bStart) / 1000);
      } else if (Number.isFinite(b.durationSeconds) && b.durationSeconds >= 0) {
        dur = Math.round(b.durationSeconds);
      }
      dur = Math.max(0, Math.min(totalSpanSeconds, dur));
      totalBreakSeconds += dur;
      validatedBreaks.push({
        id: b.id || `brk_${crypto.randomUUID().slice(0, 8)}`,
        startedAt: Number.isFinite(bStart) ? new Date(bStart).toISOString() : payload.startedAt,
        endedAt: Number.isFinite(bEnd) ? new Date(bEnd).toISOString() : payload.endedAt,
        durationSeconds: dur,
        isManual: b.isManual !== false,
      });
    }
  }

  totalBreakSeconds = Math.min(totalSpanSeconds, totalBreakSeconds);

  // Net verified study seconds: active segments never include pauses/breaks,
  // and if activeSegments wasn't sent, subtract breaks from totalSpanSeconds.
  const verifiedStudySeconds = hasSegmentsArray
    ? Math.max(0, grossActiveSeconds)
    : Math.max(0, totalSpanSeconds - totalBreakSeconds);

  return {
    startedAt: new Date(startMs).toISOString(),
    endedAt: new Date(endMs).toISOString(),
    grossActiveSeconds: Math.min(totalSpanSeconds, verifiedStudySeconds + totalBreakSeconds),
    verifiedStudySeconds,
    verifiedBreakSeconds: totalBreakSeconds,
    breaks: validatedBreaks,
  };
}

export const studyDb = {
  read: readDb,
  write: writeDb,
  getMondayStart,
  getDayStart,
  getMonthStart,
};
