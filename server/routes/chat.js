import express from 'express';
import crypto from 'crypto';
import { studyDb, resolveAvatarUrl } from '../services/studyDb.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();
const chatClients = new Map(); // userId -> Set<res>
const rateLimitMap = new Map(); // userId -> number[] timestamps

function checkRateLimit(userId, maxPer30s = 12) {
  const now = Date.now();
  const windowMs = 30_000;
  const timestamps = (rateLimitMap.get(userId) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxPer30s) return false;
  timestamps.push(now);
  rateLimitMap.set(userId, timestamps);
  return true;
}

function broadcastToUser(userId, event, data) {
  const set = chatClients.get(userId);
  if (!set) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) {
    try {
      res.write(payload);
    } catch {
      set.delete(res);
    }
  }
}

export function broadcastCommunity(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const set of chatClients.values()) {
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        set.delete(res);
      }
    }
  }
}

function isBlockedBetween(db, userA, userB) {
  return (db.userBlocks || []).some(
    (b) =>
      (b.blockerId === userA && b.blockedId === userB) ||
      (b.blockerId === userB && b.blockedId === userA)
  );
}

function areFriends(db, userA, userB) {
  return db.friendships.some((f) => f.userId === userA && f.friendId === userB);
}

function getConversationId(userA, userB) {
  const [a, b] = [userA, userB].sort();
  return `conv_${a}_${b}`;
}

router.get('/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const uid = req.user.userId;
  if (!chatClients.has(uid)) chatClients.set(uid, new Set());
  chatClients.get(uid).add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
      chatClients.get(uid)?.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    chatClients.get(uid)?.delete(res);
  });
});

// List private 1-to-1 conversations (metadata only; messages are stored locally in IndexedDB)
router.get('/conversations', requireAuth, (req, res) => {
  const db = studyDb.read();
  const selfId = req.user.userId;

  const friendIds = db.friendships
    .filter((f) => f.userId === selfId)
    .map((f) => f.friendId)
    .filter((fid) => !isBlockedBetween(db, selfId, fid));

  const conversations = friendIds
    .map((fid) => {
      const friend = db.users.find((u) => u.id === fid);
      if (!friend) return null;
      const convId = getConversationId(selfId, fid);
      const presence = db.livePresence[fid];

      return {
        conversationId: convId,
        friend: {
          id: friend.id,
          username: friend.username,
          displayName: friend.displayName,
          avatarId: friend.avatarId || 'avatar-01',
          avatarUrl: resolveAvatarUrl(friend),
          isStudyingNow: !!(presence?.isStudying && friend.privacy?.showLiveStatus !== false),
          liveLocation: presence?.isStudying ? presence.location : null,
        },
        lastMessage: null,
        unreadCount: 0,
      };
    })
    .filter(Boolean);

  res.json({ conversations, storageMode: 'local-indexeddb' });
});

// Get messages for a 1-to-1 conversation (access check only; history lives in local IndexedDB)
router.get('/conversations/:friendId/messages', requireAuth, (req, res) => {
  const db = studyDb.read();
  const selfId = req.user.userId;
  const friendId = req.params.friendId;

  if (!areFriends(db, selfId, friendId)) {
    return res.status(403).json({ error: 'You can only message accepted friends' });
  }
  if (isBlockedBetween(db, selfId, friendId)) {
    return res.status(403).json({ error: 'Conversation is blocked' });
  }

  const convId = getConversationId(selfId, friendId);
  res.json({ conversationId: convId, messages: [], storageMode: 'local-indexeddb' });
});

// Relay private message in real time via SSE (NEVER persisted to cloud/server DB)
router.post('/conversations/:friendId/messages', requireAuth, (req, res) => {
  const selfId = req.user.userId;
  const friendId = req.params.friendId;
  const body = String(req.body?.body || '').trim();

  if (!body || body.length > 1000) {
    return res.status(400).json({ error: 'Message must be 1–1000 characters' });
  }
  if (!checkRateLimit(selfId)) {
    return res.status(429).json({ error: 'Too many messages. Please slow down.' });
  }

  const db = studyDb.read();
  if (!areFriends(db, selfId, friendId)) {
    return res.status(403).json({ error: 'You can only message accepted friends' });
  }
  if (isBlockedBetween(db, selfId, friendId)) {
    return res.status(403).json({ error: 'Cannot message a blocked user' });
  }

  const convId = getConversationId(selfId, friendId);
  const msg = {
    id: `pm_${crypto.randomUUID().slice(0, 10)}`,
    conversationId: convId,
    senderId: selfId,
    recipientId: friendId,
    body,
    readAt: null,
    createdAt: new Date().toISOString(),
  };

  broadcastToUser(selfId, 'private_message', msg);
  broadcastToUser(friendId, 'private_message', msg);
  res.status(201).json({ message: msg, storageMode: 'local-indexeddb' });
});

// Community Chat (main room)
router.get('/community', requireAuth, (req, res) => {
  const db = studyDb.read();
  const selfId = req.user.userId;
  const blockedByMe = new Set(
    (db.userBlocks || []).filter((b) => b.blockerId === selfId).map((b) => b.blockedId)
  );

  const messages = (db.communityMessages || [])
    .filter((m) => !blockedByMe.has(m.userId))
    .slice(-100)
    .map((m) => {
      const author = db.users.find((u) => u.id === m.userId);
      const presence = author ? db.livePresence[author.id] : null;
      return {
        ...m,
        author: author
          ? {
              id: author.id,
              username: author.username,
              displayName: author.displayName,
              avatarId: author.avatarId || 'avatar-01',
              avatarUrl: resolveAvatarUrl(author),
              isStudyingNow: !!(presence?.isStudying && author.privacy?.showLiveStatus !== false),
              liveLocation: presence?.isStudying ? presence.location : null,
            }
          : { id: m.userId, username: 'student', displayName: 'Student', avatarUrl: '/avatars/avatar-01.svg' },
      };
    });

  res.json({ roomId: 'main', messages });
});

router.post('/community', requireAuth, (req, res) => {
  const selfId = req.user.userId;
  const body = String(req.body?.body || '').trim();

  if (!body || body.length > 1000) {
    return res.status(400).json({ error: 'Message must be 1–1000 characters' });
  }
  if (!checkRateLimit(selfId, 10)) {
    return res.status(429).json({ error: 'Rate limit reached. Please wait a few seconds.' });
  }

  const db = studyDb.read();
  const author = db.users.find((u) => u.id === selfId);
  if (!author) return res.status(401).json({ error: 'Authenticated user required' });

  const msg = {
    id: `cm_${crypto.randomUUID().slice(0, 10)}`,
    roomId: 'main',
    userId: selfId,
    body,
    createdAt: new Date().toISOString(),
  };

  db.communityMessages.push(msg);
  if (db.communityMessages.length > 500) {
    db.communityMessages = db.communityMessages.slice(-500);
  }
  studyDb.write(db);

  const presence = db.livePresence[selfId];
  const enriched = {
    ...msg,
    author: {
      id: author.id,
      username: author.username,
      displayName: author.displayName,
      avatarId: author.avatarId || 'avatar-01',
      avatarUrl: resolveAvatarUrl(author),
      isStudyingNow: !!(presence?.isStudying && author.privacy?.showLiveStatus !== false),
      liveLocation: presence?.isStudying ? presence.location : null,
    },
  };

  broadcastCommunity('community_message', enriched);
  res.status(201).json({ message: enriched });
});

// Safety: List Blocked Users, Block & Report
router.get('/blocks', requireAuth, (req, res) => {
  const selfId = req.user.userId;
  const db = studyDb.read();
  const blocked = (db.userBlocks || [])
    .filter((b) => b.blockerId === selfId)
    .map((b) => {
      const u = db.users.find((usr) => usr.id === b.blockedId);
      if (!u) return null;
      return {
        id: b.id,
        userId: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: resolveAvatarUrl(u),
        createdAt: b.createdAt,
      };
    })
    .filter(Boolean);
  res.json({ blockedUsers: blocked });
});

router.post('/block', requireAuth, (req, res) => {
  const selfId = req.user.userId;
  const { targetUserId, block = true } = req.body || {};
  if (!targetUserId || targetUserId === selfId) {
    return res.status(400).json({ error: 'Valid targetUserId required' });
  }

  const db = studyDb.read();
  if (block) {
    if (!db.userBlocks.some((b) => b.blockerId === selfId && b.blockedId === targetUserId)) {
      db.userBlocks.push({
        id: `blk_${crypto.randomUUID().slice(0, 8)}`,
        blockerId: selfId,
        blockedId: targetUserId,
        createdAt: new Date().toISOString(),
      });
    }
  } else {
    db.userBlocks = db.userBlocks.filter(
      (b) => !(b.blockerId === selfId && b.blockedId === targetUserId)
    );
  }

  studyDb.write(db);
  res.json({ targetUserId, blocked: !!block });
});

router.post('/report', requireAuth, (req, res) => {
  const selfId = req.user.userId;
  const { targetUserId = null, messageId = null, communityId = null, scope = 'community', reason = '' } = req.body || {};
  const cleanReason = String(reason).trim();

  if (cleanReason.length < 3 || cleanReason.length > 500) {
    return res.status(400).json({ error: 'Please provide a brief reason (3–500 characters)' });
  }
  if (!['private_chat', 'community', 'profile'].includes(scope)) {
    return res.status(400).json({ error: 'Invalid report scope' });
  }

  const db = studyDb.read();
  const report = {
    id: `rep_${crypto.randomUUID().slice(0, 8)}`,
    reporterId: selfId,
    targetUserId,
    messageId,
    communityId,
    scope,
    reason: cleanReason,
    status: 'open',
    createdAt: new Date().toISOString(),
  };

  db.moderationReports.push(report);
  studyDb.write(db);
  res.status(201).json({ report });
});

export default router;
