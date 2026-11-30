import express from 'express';
import crypto from 'crypto';
import {
  studyDb,
  computeUserStats,
  computeStreak,
  sanitizePublicUser,
  resolveAvatarUrl,
} from '../services/studyDb.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';

const router = express.Router();
const presenceClients = new Set();

export function broadcastPresenceUpdate(event = 'presence', data = { ts: Date.now() }) {
  if (presenceClients.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const clientRes of presenceClients) {
    try {
      clientRes.write(payload);
    } catch {
      presenceClients.delete(clientRes);
    }
  }
}

function getUserFriendIds(db, userId) {
  if (!userId) return new Set();
  return new Set(
    db.friendships.filter((f) => f.userId === userId).map((f) => f.friendId)
  );
}

function getBlockedSet(db, userId) {
  if (!userId) return new Set();
  const set = new Set();
  for (const b of db.userBlocks || []) {
    if (b.blockerId === userId) set.add(b.blockedId);
    if (b.blockedId === userId) set.add(b.blockerId);
  }
  return set;
}

router.get('/presence/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  presenceClients.add(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
      presenceClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    presenceClients.delete(res);
  });
});

router.get('/presence', optionalAuth, (req, res) => {
  const db = studyDb.read();
  const selfId = req.user?.userId || null;
  const friendIds = getUserFriendIds(db, selfId);
  const blockedIds = getBlockedSet(db, selfId);
  const now = Date.now();
  const STALE_MS = 5 * 60 * 1000; // Expire inactive presence after 5 minutes without heartbeat

  const activePeers = [];
  for (const [uid, p] of Object.entries(db.livePresence || {})) {
    if (!p.isStudying || blockedIds.has(uid)) continue;
    const updatedMs = new Date(p.updatedAt || p.startedAt || now).getTime();
    if (now - updatedMs > STALE_MS) continue;

    const user = db.users.find((u) => u.id === uid);
    if (!user) continue;
    if (user.privacy?.showLiveStatus === false && uid !== selfId) continue;

    const stats = computeUserStats(uid, db.sessions);
    activePeers.push({
      userId: uid,
      username: user.username,
      displayName: user.displayName,
      avatarId: user.avatarId || 'avatar-01',
      avatarUrl: resolveAvatarUrl(user),
      isFriend: friendIds.has(uid),
      isSelf: uid === selfId,
      isOnBreak: !!p.isOnBreak,
      location: p.location || 'Library',
      customLocation: p.customLocation || '',
      subjectName: user.privacy?.showSubject === false && uid !== selfId ? '' : (p.subjectName || ''),
      mode: p.mode || 'pomodoro',
      startedAt: p.startedAt,
      streak: stats.streak,
    });
  }

  res.json({
    totalStudying: activePeers.length,
    friendsStudying: activePeers.filter((p) => p.isFriend),
    peers: activePeers,
  });
});

router.post('/presence', requireAuth, (req, res) => {
  const db = studyDb.read();
  const { isStudying, isOnBreak, location, customLocation, subjectName, mode, startedAt } = req.body || {};

  db.livePresence[req.user.userId] = {
    userId: req.user.userId,
    isStudying: !!isStudying,
    isOnBreak: !!isOnBreak,
    location: String(location || 'Library').slice(0, 60),
    customLocation: String(customLocation || '').slice(0, 60),
    subjectName: String(subjectName || '').slice(0, 80),
    mode: ['stopwatch', 'countdown', 'pomodoro'].includes(mode) ? mode : 'pomodoro',
    startedAt: startedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  studyDb.write(db);
  broadcastPresenceUpdate('presence', { userId: req.user.userId, ts: Date.now() });
  res.json({ presence: db.livePresence[req.user.userId] });
});

router.get('/leaderboard', optionalAuth, (req, res) => {
  const db = studyDb.read();
  const selfId = req.user?.userId || null;
  const period = ['daily', 'weekly', 'monthly'].includes(req.query.period) ? req.query.period : 'weekly';
  const scope = ['community', 'friends'].includes(req.query.scope) ? req.query.scope : 'community';
  const friendIds = getUserFriendIds(db, selfId);

  const now = new Date();
  let periodStart;
  let prevStart;
  let prevEnd;

  if (period === 'daily') {
    periodStart = studyDb.getDayStart(now);
    prevStart = new Date(periodStart);
    prevStart.setDate(prevStart.getDate() - 1);
    prevEnd = periodStart;
  } else if (period === 'monthly') {
    periodStart = studyDb.getMonthStart(now);
    prevStart = new Date(periodStart);
    prevStart.setMonth(prevStart.getMonth() - 1);
    prevEnd = periodStart;
  } else {
    periodStart = studyDb.getMondayStart(now);
    prevStart = new Date(periodStart);
    prevStart.setDate(prevStart.getDate() - 7);
    prevEnd = periodStart;
  }

  const periodStartMs = periodStart.getTime();
  const prevStartMs = prevStart.getTime();
  const prevEndMs = prevEnd.getTime();

  const eligibleUsers = db.users.filter((u) => {
    if (u.id === selfId) return true;
    if (u.privacy?.onLeaderboard === false) return false;
    if (scope === 'friends') return friendIds.has(u.id);
    return true;
  });

  const calcPeriodMap = (startMs, endMs = Infinity) => {
    const map = new Map();
    for (const s of db.sessions) {
      const t = new Date(s.startedAt).getTime();
      if (t >= startMs && t < endMs) {
        map.set(s.userId, (map.get(s.userId) || 0) + (s.verifiedStudySeconds || 0));
      }
    }
    return map;
  };

  const currMap = calcPeriodMap(periodStartMs);
  const prevMap = calcPeriodMap(prevStartMs, prevEndMs);

  const prevSorted = [...eligibleUsers].sort(
    (a, b) => (prevMap.get(b.id) || 0) - (prevMap.get(a.id) || 0)
  );
  const prevRankMap = new Map();
  prevSorted.forEach((u, i) => {
    if ((prevMap.get(u.id) || 0) > 0) prevRankMap.set(u.id, i + 1);
  });

  const rows = eligibleUsers
    .map((u) => {
      const userSessions = db.sessions.filter((s) => s.userId === u.id);
      const periodSeconds = currMap.get(u.id) || 0;
      const streak = computeStreak(userSessions);
      const presence = db.livePresence[u.id];
      return {
        userId: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarId: u.avatarId || 'avatar-01',
        avatarUrl: resolveAvatarUrl(u),
        preferredLocation: u.preferredLocation,
        isFriend: friendIds.has(u.id),
        isSelf: u.id === selfId,
        isDemoSeed: !!u.isDemoSeed,
        isStudyingNow: !!(presence?.isStudying && (u.privacy?.showLiveStatus !== false || u.id === selfId)),
        liveLocation: presence?.isStudying ? presence.location : null,
        verifiedSeconds: periodSeconds,
        streak,
        prevRank: prevRankMap.get(u.id) || null,
      };
    })
    .sort((a, b) => b.verifiedSeconds - a.verifiedSeconds || b.streak - a.streak)
    .map((row, idx) => {
      const rank = idx + 1;
      const rankChange = row.prevRank ? row.prevRank - rank : null;
      return { ...row, rank, rankChange };
    });

  res.json({
    period,
    scope,
    periodStart: periodStart.toISOString(),
    nextResetAt:
      period === 'weekly'
        ? new Date(periodStartMs + 7 * 24 * 3600 * 1000).toISOString()
        : null,
    entries: rows,
  });
});

router.get('/users/search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const db = studyDb.read();
  const selfId = req.user.userId;
  const friendIds = getUserFriendIds(db, selfId);
  const blockedIds = getBlockedSet(db, selfId);

  const matches = db.users
    .filter((u) => {
      if (u.id === selfId || blockedIds.has(u.id)) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q)
      );
    })
    .slice(0, 20)
    .map((u) => {
      let relationship = 'none';
      let requestId = null;
      if (friendIds.has(u.id)) {
        relationship = 'friends';
      } else {
        const sent = db.friendRequests.find(
          (r) => r.senderId === selfId && r.recipientId === u.id && r.status === 'pending'
        );
        const received = db.friendRequests.find(
          (r) => r.senderId === u.id && r.recipientId === selfId && r.status === 'pending'
        );
        if (sent) {
          relationship = 'request_sent';
          requestId = sent.id;
        } else if (received) {
          relationship = 'request_received';
          requestId = received.id;
        }
      }
      const stats = computeUserStats(u.id, db.sessions);
      const presence = db.livePresence[u.id];
      return {
        ...sanitizePublicUser(u, stats),
        relationship,
        requestId,
        isStudyingNow: !!(presence?.isStudying && u.privacy?.showLiveStatus !== false),
        liveLocation: presence?.isStudying ? presence.location : null,
      };
    });

  res.json({ users: matches });
});

router.get('/users/:id', optionalAuth, (req, res) => {
  const db = studyDb.read();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Student not found' });

  const selfId = req.user?.userId || null;
  const friendIds = getUserFriendIds(db, selfId);
  const stats = computeUserStats(target.id, db.sessions);
  const presence = db.livePresence[target.id];

  let relationship = 'none';
  let requestId = null;
  if (selfId && selfId !== target.id) {
    if (friendIds.has(target.id)) relationship = 'friends';
    else {
      const sent = db.friendRequests.find(
        (r) => r.senderId === selfId && r.recipientId === target.id && r.status === 'pending'
      );
      const received = db.friendRequests.find(
        (r) => r.senderId === target.id && r.recipientId === selfId && r.status === 'pending'
      );
      if (sent) {
        relationship = 'request_sent';
        requestId = sent.id;
      } else if (received) {
        relationship = 'request_received';
        requestId = received.id;
      }
    }
  }

  res.json({
    profile: {
      ...sanitizePublicUser(target, stats),
      isFriend: friendIds.has(target.id),
      relationship,
      requestId,
      isStudyingNow: !!(presence?.isStudying && (target.privacy?.showLiveStatus !== false || target.id === selfId)),
      liveLocation: presence?.isStudying ? presence.location : null,
      liveSubject: target.privacy?.showSubject !== false && presence?.isStudying ? presence.subjectName : null,
    },
  });
});

router.get('/friends', requireAuth, (req, res) => {
  const db = studyDb.read();
  const selfId = req.user.userId;
  const friendIds = getUserFriendIds(db, selfId);
  const blockedIds = getBlockedSet(db, selfId);

  const friends = [...friendIds]
    .filter((fid) => !blockedIds.has(fid))
    .map((fid) => {
      const u = db.users.find((user) => user.id === fid);
      if (!u) return null;
      const stats = computeUserStats(u.id, db.sessions);
      const presence = db.livePresence[u.id];
      return {
        ...sanitizePublicUser(u, stats),
        isStudyingNow: !!(presence?.isStudying && u.privacy?.showLiveStatus !== false),
        isOnBreak: !!presence?.isOnBreak,
        liveLocation: presence?.isStudying ? presence.location : null,
        liveSubject: u.privacy?.showSubject !== false && presence?.isStudying ? presence.subjectName : null,
      };
    })
    .filter(Boolean);

  const incomingRequests = db.friendRequests
    .filter((r) => r.recipientId === selfId && r.status === 'pending' && !blockedIds.has(r.senderId))
    .map((r) => {
      const u = db.users.find((user) => user.id === r.senderId);
      if (!u) return null;
      return {
        id: r.id,
        createdAt: r.createdAt,
        user: sanitizePublicUser(u, computeUserStats(u.id, db.sessions)),
      };
    })
    .filter(Boolean);

  const outgoingRequests = db.friendRequests
    .filter((r) => r.senderId === selfId && r.status === 'pending')
    .map((r) => {
      const u = db.users.find((user) => user.id === r.recipientId);
      if (!u) return null;
      return {
        id: r.id,
        createdAt: r.createdAt,
        user: sanitizePublicUser(u, computeUserStats(u.id, db.sessions)),
      };
    })
    .filter(Boolean);

  res.json({ friends, incomingRequests, outgoingRequests, blockedUserIds: [...blockedIds] });
});

router.post('/friends/request', requireAuth, (req, res) => {
  const { recipientId } = req.body || {};
  const selfId = req.user.userId;

  if (!recipientId || recipientId === selfId) {
    return res.status(400).json({ error: 'Cannot send friend request to yourself' });
  }

  const db = studyDb.read();
  const target = db.users.find((u) => u.id === recipientId);
  if (!target) return res.status(404).json({ error: 'User not found' });

  const blocked = getBlockedSet(db, selfId);
  if (blocked.has(recipientId)) {
    return res.status(403).json({ error: 'Cannot send request to blocked user' });
  }

  const alreadyFriends = db.friendships.some(
    (f) => f.userId === selfId && f.friendId === recipientId
  );
  if (alreadyFriends) {
    return res.status(409).json({ error: 'Already friends' });
  }

  const duplicate = db.friendRequests.find(
    (r) =>
      r.status === 'pending' &&
      ((r.senderId === selfId && r.recipientId === recipientId) ||
        (r.senderId === recipientId && r.recipientId === selfId))
  );
  if (duplicate) {
    return res.status(409).json({ error: 'A pending friend request already exists' });
  }

  const requestRecord = {
    id: `fr_${crypto.randomUUID().slice(0, 10)}`,
    senderId: selfId,
    recipientId,
    status: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  db.friendRequests.push(requestRecord);
  studyDb.write(db);
  broadcastPresenceUpdate('social', { type: 'friend_request', userId: recipientId });
  res.status(201).json({ request: requestRecord });
});

router.post('/friends/respond', requireAuth, (req, res) => {
  const { requestId, action } = req.body || {};
  const selfId = req.user.userId;

  if (!requestId || !['accept', 'reject', 'cancel'].includes(action)) {
    return res.status(400).json({ error: 'Valid requestId and action (accept|reject|cancel) required' });
  }

  const db = studyDb.read();
  const idx = db.friendRequests.findIndex((r) => r.id === requestId && r.status === 'pending');
  if (idx === -1) return res.status(404).json({ error: 'Pending friend request not found' });

  const reqRec = db.friendRequests[idx];
  if (action === 'cancel') {
    if (reqRec.senderId !== selfId) {
      return res.status(403).json({ error: 'Only the sender can cancel a request' });
    }
    reqRec.status = 'cancelled';
  } else {
    if (reqRec.recipientId !== selfId) {
      return res.status(403).json({ error: 'Only the recipient can accept or reject a request' });
    }
    reqRec.status = action === 'accept' ? 'accepted' : 'rejected';
    if (action === 'accept') {
      const hasA = db.friendships.some((f) => f.userId === reqRec.senderId && f.friendId === reqRec.recipientId);
      const hasB = db.friendships.some((f) => f.userId === reqRec.recipientId && f.friendId === reqRec.senderId);
      if (!hasA) db.friendships.push({ userId: reqRec.senderId, friendId: reqRec.recipientId });
      if (!hasB) db.friendships.push({ userId: reqRec.recipientId, friendId: reqRec.senderId });
    }
  }

  reqRec.updatedAt = new Date().toISOString();
  studyDb.write(db);
  broadcastPresenceUpdate('social', { type: 'friend_update', userId: reqRec.senderId });
  res.json({ request: reqRec });
});

router.delete('/friends/:friendId', requireAuth, (req, res) => {
  const selfId = req.user.userId;
  const friendId = req.params.friendId;
  const db = studyDb.read();

  db.friendships = db.friendships.filter(
    (f) => !((f.userId === selfId && f.friendId === friendId) || (f.userId === friendId && f.friendId === selfId))
  );
  studyDb.write(db);
  broadcastPresenceUpdate('social', { type: 'friend_removed', userId: friendId });
  res.json({ removed: true, friendId });
});

export default router;
