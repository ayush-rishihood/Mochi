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
import { cloudStore } from '../services/cloudStore.js';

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

async function loadSocialData(selfId = null) {
  if (cloudStore.isEnabled()) {
    return cloudStore.getSocialSnapshot(selfId);
  }
  const db = studyDb.read();
  return {
    users: db.users,
    sessions: db.sessions,
    livePresence: db.livePresence || {},
    friendships: db.friendships || [],
    friendRequests: db.friendRequests || [],
    userBlocks: db.userBlocks || [],
  };
}

function getUserFriendIds(data, userId) {
  if (!userId) return new Set();
  return new Set(
    data.friendships.filter((f) => f.userId === userId).map((f) => f.friendId)
  );
}

function getBlockedSet(data, userId) {
  if (!userId) return new Set();
  const set = new Set();
  for (const b of data.userBlocks || []) {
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

router.get('/presence', optionalAuth, async (req, res, next) => {
  try {
    const selfId = req.user?.userId || null;
    const data = await loadSocialData(selfId);
    const friendIds = getUserFriendIds(data, selfId);
    const blockedIds = getBlockedSet(data, selfId);
    const now = Date.now();
    const STALE_MS = 5 * 60 * 1000;

    const activePeers = [];
    for (const [uid, p] of Object.entries(data.livePresence || {})) {
      if (!p.isStudying || blockedIds.has(uid)) continue;
      const updatedMs = new Date(p.updatedAt || p.startedAt || now).getTime();
      if (now - updatedMs > STALE_MS) continue;

      const user = data.users.find((u) => u.id === uid);
      if (!user) continue;
      if (user.privacy?.showLiveStatus === false && uid !== selfId) continue;

      const stats = computeUserStats(uid, data.sessions);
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
  } catch (err) {
    next(err);
  }
});

router.post('/presence', requireAuth, async (req, res, next) => {
  try {
    const { isStudying, isOnBreak, location, customLocation, subjectName, mode, startedAt } = req.body || {};
    const payload = {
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

    if (cloudStore.isEnabled()) {
      const presence = await cloudStore.upsertPresence(req.user.userId, payload);
      broadcastPresenceUpdate('presence', { userId: req.user.userId, ts: Date.now() });
      return res.json({ presence });
    }

    const db = studyDb.read();
    db.livePresence[req.user.userId] = payload;
    studyDb.write(db);
    broadcastPresenceUpdate('presence', { userId: req.user.userId, ts: Date.now() });
    res.json({ presence: db.livePresence[req.user.userId] });
  } catch (err) {
    next(err);
  }
});

router.get('/leaderboard', optionalAuth, async (req, res, next) => {
  try {
    const selfId = req.user?.userId || null;
    const data = await loadSocialData(selfId);
    const period = ['daily', 'weekly', 'monthly'].includes(req.query.period) ? req.query.period : 'weekly';
    const scope = ['community', 'friends'].includes(req.query.scope) ? req.query.scope : 'community';
    const friendIds = getUserFriendIds(data, selfId);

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

    const blockedIds = selfId ? getBlockedSet(data, selfId) : new Set();
    const eligibleUsers = data.users.filter((u) => {
      if (u.id === selfId) return true;
      if (blockedIds.has(u.id)) return false;
      if (u.privacy?.onLeaderboard === false) return false;
      if (scope === 'friends') return friendIds.has(u.id);
      return true;
    });

    const calcPeriodMap = (startMs, endMs = Infinity) => {
      const map = new Map();
      for (const s of data.sessions) {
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
        const userSessions = data.sessions.filter((s) => s.userId === u.id);
        const periodSeconds = currMap.get(u.id) || 0;
        const streak = computeStreak(userSessions);
        const presence = data.livePresence[u.id];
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
          liveLocation: presence?.isStudying && (u.privacy?.showLiveStatus !== false || u.id === selfId) ? presence.location : null,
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
  } catch (err) {
    next(err);
  }
});

router.get('/users/search', requireAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const selfId = req.user.userId;
    const data = await loadSocialData(selfId);
    const friendIds = getUserFriendIds(data, selfId);
    const blockedIds = getBlockedSet(data, selfId);

    const matches = data.users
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
          const sent = data.friendRequests.find(
            (r) => r.senderId === selfId && r.recipientId === u.id && r.status === 'pending'
          );
          const received = data.friendRequests.find(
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
        const stats = computeUserStats(u.id, data.sessions);
        const presence = data.livePresence[u.id];
        return {
          ...sanitizePublicUser(u, stats),
          relationship,
          requestId,
          isStudyingNow: !!(presence?.isStudying && u.privacy?.showLiveStatus !== false),
          liveLocation: presence?.isStudying ? presence.location : null,
        };
      });

    res.json({ users: matches });
  } catch (err) {
    next(err);
  }
});

router.get('/users/:id', optionalAuth, async (req, res, next) => {
  try {
    const selfId = req.user?.userId || null;
    const data = await loadSocialData(selfId);
    const target = data.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Student not found' });
    const blockedIds = selfId ? getBlockedSet(data, selfId) : new Set();
    if (blockedIds.has(target.id)) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const friendIds = getUserFriendIds(data, selfId);
    const stats = computeUserStats(target.id, data.sessions);
    const presence = data.livePresence[target.id];

    let relationship = 'none';
    let requestId = null;
    if (selfId && selfId !== target.id) {
      if (friendIds.has(target.id)) relationship = 'friends';
      else {
        const sent = data.friendRequests.find(
          (r) => r.senderId === selfId && r.recipientId === target.id && r.status === 'pending'
        );
        const received = data.friendRequests.find(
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
        liveLocation: presence?.isStudying && (target.privacy?.showLiveStatus !== false || target.id === selfId) ? presence.location : null,
        liveSubject: target.privacy?.showSubject !== false && presence?.isStudying && (target.privacy?.showLiveStatus !== false || target.id === selfId) ? presence.subjectName : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/friends', requireAuth, async (req, res, next) => {
  try {
    const selfId = req.user.userId;
    const data = await loadSocialData(selfId);
    const friendIds = getUserFriendIds(data, selfId);
    const blockedIds = getBlockedSet(data, selfId);

    const friends = [...friendIds]
      .filter((fid) => !blockedIds.has(fid))
      .map((fid) => {
        const u = data.users.find((user) => user.id === fid);
        if (!u) return null;
        const stats = computeUserStats(u.id, data.sessions);
        const presence = data.livePresence[u.id];
        const showLive = !!(presence?.isStudying && u.privacy?.showLiveStatus !== false);
        return {
          ...sanitizePublicUser(u, stats),
          isStudyingNow: showLive,
          isOnBreak: showLive ? !!presence?.isOnBreak : false,
          liveLocation: showLive ? presence.location : null,
          liveSubject: showLive && u.privacy?.showSubject !== false ? presence.subjectName : null,
        };
      })
      .filter(Boolean);

    const incomingRequests = data.friendRequests
      .filter((r) => r.recipientId === selfId && r.status === 'pending' && !blockedIds.has(r.senderId))
      .map((r) => {
        const u = data.users.find((user) => user.id === r.senderId);
        if (!u) return null;
        return {
          id: r.id,
          createdAt: r.createdAt,
          user: sanitizePublicUser(u, computeUserStats(u.id, data.sessions)),
        };
      })
      .filter(Boolean);

    const outgoingRequests = data.friendRequests
      .filter((r) => r.senderId === selfId && r.status === 'pending')
      .map((r) => {
        const u = data.users.find((user) => user.id === r.recipientId);
        if (!u) return null;
        return {
          id: r.id,
          createdAt: r.createdAt,
          user: sanitizePublicUser(u, computeUserStats(u.id, data.sessions)),
        };
      })
      .filter(Boolean);

    res.json({ friends, incomingRequests, outgoingRequests, blockedUserIds: [...blockedIds] });
  } catch (err) {
    next(err);
  }
});

router.post('/friends/request', requireAuth, async (req, res, next) => {
  try {
    const { recipientId } = req.body || {};
    const selfId = req.user.userId;

    if (!recipientId) {
      return res.status(400).json({ error: 'Recipient user ID is required' });
    }
    if (recipientId === selfId) {
      return res.status(400).json({ error: 'Cannot send friend request to yourself' });
    }

    const data = await loadSocialData(selfId);
    const target = data.users.find((u) => u.id === recipientId);
    if (!target) return res.status(404).json({ error: 'User not found' });

    const blocked = getBlockedSet(data, selfId);
    if (blocked.has(recipientId)) {
      return res.status(403).json({ error: 'Cannot send request to blocked user' });
    }

    const alreadyFriends = data.friendships.some(
      (f) => f.userId === selfId && f.friendId === recipientId
    );
    if (alreadyFriends) {
      return res.status(409).json({ error: 'Already friends' });
    }

    const duplicate = data.friendRequests.find(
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

    if (cloudStore.isEnabled()) {
      await cloudStore.createFriendRequest(requestRecord);
      broadcastPresenceUpdate('social', { type: 'friend_request', userId: recipientId });
      return res.status(201).json({ request: requestRecord });
    }

    const db = studyDb.read();
    db.friendRequests.push(requestRecord);
    studyDb.write(db);
    broadcastPresenceUpdate('social', { type: 'friend_request', userId: recipientId });
    res.status(201).json({ request: requestRecord });
  } catch (err) {
    next(err);
  }
});

router.post('/friends/respond', requireAuth, async (req, res, next) => {
  try {
    const { requestId, action } = req.body || {};
    const selfId = req.user.userId;

    if (!requestId || !['accept', 'reject', 'cancel'].includes(action)) {
      return res.status(400).json({ error: 'Valid requestId and action (accept|reject|cancel) required' });
    }

    if (cloudStore.isEnabled()) {
      const reqRec = await cloudStore.getFriendRequestById(requestId);
      if (!reqRec || reqRec.status !== 'pending') {
        return res.status(404).json({ error: 'Pending friend request not found' });
      }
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
          await cloudStore.addMutualFriendship(reqRec.senderId, reqRec.recipientId);
        }
      }
      reqRec.updatedAt = await cloudStore.updateFriendRequestStatus(requestId, reqRec.status);
      broadcastPresenceUpdate('social', { type: 'friend_update', userId: reqRec.senderId });
      return res.json({ request: reqRec });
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
  } catch (err) {
    next(err);
  }
});

router.delete('/friends/:friendId', requireAuth, async (req, res, next) => {
  try {
    const selfId = req.user.userId;
    const friendId = req.params.friendId;

    if (cloudStore.isEnabled()) {
      await cloudStore.removeMutualFriendship(selfId, friendId);
      broadcastPresenceUpdate('social', { type: 'friend_removed', userId: friendId });
      return res.json({ removed: true, friendId });
    }

    const db = studyDb.read();
    db.friendships = db.friendships.filter(
      (f) => !((f.userId === selfId && f.friendId === friendId) || (f.userId === friendId && f.friendId === selfId))
    );
    studyDb.write(db);
    broadcastPresenceUpdate('social', { type: 'friend_removed', userId: friendId });
    res.json({ removed: true, friendId });
  } catch (err) {
    next(err);
  }
});

export default router;
