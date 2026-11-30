import express from 'express';
import crypto from 'crypto';
import { studyDb, resolveAvatarUrl, AVATAR_IDS } from '../services/studyDb.js';
import { requireAuth } from '../middleware/auth.js';
import { broadcastCommunity } from './chat.js';
import { cloudStore } from '../services/cloudStore.js';

const router = express.Router();

export const COMMUNITY_CATEGORIES = [
  'General',
  'Computer Science',
  'Mathematics',
  'Medicine & Health',
  'Engineering',
  'Languages',
  'Law & Humanities',
  'Exam Prep',
  'Accountability',
];

function slugify(text) {
  return (
    String(text || 'community')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'community'
  );
}

function generateInviteCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function getMembership(memberships, communityId, userId) {
  return (memberships || []).find(
    (m) => m.communityId === communityId && m.userId === userId
  );
}

function isAdminOrOwner(role) {
  return role === 'owner' || role === 'admin';
}

function isModOrAbove(role) {
  return role === 'owner' || role === 'admin' || role === 'moderator';
}

async function loadCommunitiesState() {
  if (cloudStore.isEnabled()) {
    return cloudStore.getCommunitiesSnapshot();
  }
  const db = studyDb.read();
  return {
    communities: db.communities || [],
    memberships: db.communityMemberships || [],
    users: db.users || [],
    livePresence: db.livePresence || {},
  };
}

function formatCommunitySummary(state, comm, selfId) {
  const memberships = (state.memberships || []).filter((m) => m.communityId === comm.id);
  const myMem = memberships.find((m) => m.userId === selfId);
  const owner = state.users.find((u) => u.id === comm.ownerId);
  return {
    id: comm.id,
    name: comm.name,
    slug: comm.slug,
    description: comm.description,
    category: comm.category,
    avatarId: comm.avatarId,
    avatarUrl: comm.avatarUrl,
    visibility: comm.visibility,
    ownerId: comm.ownerId,
    owner: owner
      ? {
          id: owner.id,
          username: owner.username,
          displayName: owner.displayName,
          avatarUrl: resolveAvatarUrl(owner),
        }
      : null,
    memberCount: memberships.length,
    isMember: !!myMem,
    myRole: myMem?.role || null,
    createdAt: comm.createdAt,
    updatedAt: comm.updatedAt,
  };
}

// Discover & list communities
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const sort = req.query.sort === 'recent' ? 'recent' : 'popular';
    const filter = req.query.filter === 'joined' ? 'joined' : 'all';

    const myJoinedIds = new Set(
      (state.memberships || []).filter((m) => m.userId === selfId).map((m) => m.communityId)
    );

    const list = (state.communities || []).filter((c) => {
      const isMember = myJoinedIds.has(c.id);
      if (filter === 'joined' && !isMember) return false;
      if (c.visibility === 'private' && !isMember) return false;
      if (category && category !== 'All' && c.category !== category) return false;
      if (q) {
        const matchName = c.name.toLowerCase().includes(q);
        const matchDesc = (c.description || '').toLowerCase().includes(q);
        const matchCat = (c.category || '').toLowerCase().includes(q);
        if (!matchName && !matchDesc && !matchCat) return false;
      }
      return true;
    });

    const summaries = list.map((c) => formatCommunitySummary(state, c, selfId));

    if (sort === 'recent') {
      summaries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else {
      summaries.sort((a, b) => b.memberCount - a.memberCount || new Date(b.createdAt) - new Date(a.createdAt));
    }

    res.json({ communities: summaries, categories: COMMUNITY_CATEGORIES });
  } catch (err) {
    next(err);
  }
});

// Create a community
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const selfId = req.user.userId;
    const { name, description = '', category = 'General', avatarId = 'avatar-01', avatarUrl = '', visibility = 'public' } =
      req.body || {};

    const cleanName = String(name || '').trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      return res.status(400).json({ error: 'Community name must be 2–80 characters' });
    }
    const cleanDesc = String(description || '').trim().slice(0, 500);
    const cleanVis = visibility === 'private' ? 'private' : 'public';
    const cleanCat = COMMUNITY_CATEGORIES.includes(category) ? category : 'General';
    const cleanAvatarId = AVATAR_IDS.includes(avatarId) ? avatarId : 'avatar-01';
    const cleanAvatarUrl =
      avatarUrl && (avatarUrl.startsWith('/avatars/') || avatarUrl.startsWith('https://'))
        ? avatarUrl
        : `/avatars/${cleanAvatarId}.svg`;

    const state = await loadCommunitiesState();
    const commId = `comm_${crypto.randomUUID().slice(0, 10)}`;
    const baseSlug = slugify(cleanName);
    let slug = baseSlug;
    let i = 1;
    while ((state.communities || []).some((c) => c.slug === slug)) {
      slug = `${baseSlug}-${i++}`;
    }

    const nowIso = new Date().toISOString();
    const community = {
      id: commId,
      name: cleanName,
      slug,
      description: cleanDesc,
      category: cleanCat,
      avatarId: cleanAvatarId,
      avatarUrl: cleanAvatarUrl,
      visibility: cleanVis,
      ownerId: selfId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const ownerMembership = {
      id: `cmem_${crypto.randomUUID().slice(0, 10)}`,
      communityId: commId,
      userId: selfId,
      role: 'owner',
      joinedAt: nowIso,
    };

    let initialInvite = null;
    if (cleanVis === 'private') {
      initialInvite = {
        id: `cinv_${crypto.randomUUID().slice(0, 10)}`,
        communityId: commId,
        code: generateInviteCode(),
        createdBy: selfId,
        invitedUserId: null,
        maxUses: null,
        usesCount: 0,
        revoked: false,
        expiresAt: null,
        createdAt: nowIso,
      };
    }

    if (cloudStore.isEnabled()) {
      await cloudStore.createCommunityRecord(community, ownerMembership, initialInvite);
      const nextState = {
        ...state,
        communities: [community, ...state.communities],
        memberships: [...state.memberships, ownerMembership],
      };
      return res.status(201).json({
        community: formatCommunitySummary(nextState, community, selfId),
        initialInvite,
      });
    }

    const db = studyDb.read();
    db.communities.push(community);
    db.communityMemberships.push(ownerMembership);
    if (initialInvite) db.communityInvitations.push(initialInvite);
    studyDb.write(db);

    const nextState = await loadCommunitiesState();
    res.status(201).json({
      community: formatCommunitySummary(nextState, community, selfId),
      initialInvite,
    });
  } catch (err) {
    next(err);
  }
});

// Join by invite code (works for private or public)
router.post('/join-by-code', requireAuth, async (req, res, next) => {
  try {
    const selfId = req.user.userId;
    const code = String(req.body?.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Invite code is required' });

    if (cloudStore.isEnabled()) {
      const inv = await cloudStore.findCommunityInviteByCode(code);
      if (!inv || (inv.expiresAt && new Date(inv.expiresAt) <= new Date())) {
        return res.status(404).json({ error: 'Invalid or expired invite code' });
      }
      if (inv.maxUses && inv.usesCount >= inv.maxUses) {
        return res.status(410).json({ error: 'Invite code has reached its usage limit' });
      }
      if (inv.invitedUserId && inv.invitedUserId !== selfId) {
        return res.status(403).json({ error: 'This invitation is restricted to another user' });
      }

      const state = await loadCommunitiesState();
      const comm = state.communities.find((c) => c.id === inv.communityId);
      if (!comm) return res.status(404).json({ error: 'Community not found' });

      const existing = getMembership(state.memberships, comm.id, selfId);
      if (!existing) {
        const mem = {
          id: `cmem_${crypto.randomUUID().slice(0, 10)}`,
          communityId: comm.id,
          userId: selfId,
          role: 'member',
          joinedAt: new Date().toISOString(),
        };
        await cloudStore.addCommunityMembership(mem);
        await cloudStore.incrementInviteUses(inv.id, (inv.usesCount || 0) + 1);
        state.memberships.push(mem);
      }
      return res.json({ community: formatCommunitySummary(state, comm, selfId), joined: true });
    }

    const db = studyDb.read();
    const inv = (db.communityInvitations || []).find(
      (x) => x.code === code && !x.revoked && (!x.expiresAt || new Date(x.expiresAt) > new Date())
    );
    if (!inv) return res.status(404).json({ error: 'Invalid or expired invite code' });
    if (inv.maxUses && inv.usesCount >= inv.maxUses) {
      return res.status(410).json({ error: 'Invite code has reached its usage limit' });
    }
    if (inv.invitedUserId && inv.invitedUserId !== selfId) {
      return res.status(403).json({ error: 'This invitation is restricted to another user' });
    }

    const comm = (db.communities || []).find((c) => c.id === inv.communityId);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const existing = getMembership(db.communityMemberships, comm.id, selfId);
    if (!existing) {
      db.communityMemberships.push({
        id: `cmem_${crypto.randomUUID().slice(0, 10)}`,
        communityId: comm.id,
        userId: selfId,
        role: 'member',
        joinedAt: new Date().toISOString(),
      });
      inv.usesCount = (inv.usesCount || 0) + 1;
      studyDb.write(db);
    }

    const state = await loadCommunitiesState();
    res.json({ community: formatCommunitySummary(state, comm, selfId), joined: true });
  } catch (err) {
    next(err);
  }
});

// Get community details
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, comm.id, selfId);
    if (comm.visibility === 'private' && !myMem) {
      return res.status(403).json({ error: 'This is a private community. An invitation is required.' });
    }

    const members = (state.memberships || [])
      .filter((m) => m.communityId === comm.id)
      .map((m) => {
        const u = state.users.find((usr) => usr.id === m.userId);
        if (!u) return null;
        const presence = state.livePresence[u.id];
        return {
          userId: u.id,
          username: u.username,
          displayName: u.displayName,
          avatarUrl: resolveAvatarUrl(u),
          role: m.role,
          joinedAt: m.joinedAt,
          isStudyingNow: !!(presence?.isStudying && u.privacy?.showLiveStatus !== false),
          liveLocation: presence?.isStudying && u.privacy?.showLiveStatus !== false ? presence.location : null,
        };
      })
      .filter(Boolean)
      .sort((a, b) => {
        const order = { owner: 0, admin: 1, moderator: 2, member: 3 };
        return (order[a.role] ?? 4) - (order[b.role] ?? 4);
      });

    let invitations = [];
    let reports = [];
    if (cloudStore.isEnabled()) {
      if (myMem && isAdminOrOwner(myMem.role)) {
        invitations = await cloudStore.listCommunityInvitations(comm.id);
      }
      if (myMem && isModOrAbove(myMem.role)) {
        reports = await cloudStore.listCommunityReports(comm.id);
      }
    } else {
      const db = studyDb.read();
      if (myMem && isAdminOrOwner(myMem.role)) {
        invitations = (db.communityInvitations || []).filter((inv) => inv.communityId === comm.id && !inv.revoked);
      }
      if (myMem && isModOrAbove(myMem.role)) {
        reports = (db.moderationReports || []).filter((r) => r.communityId === comm.id);
      }
    }

    res.json({
      community: formatCommunitySummary(state, comm, selfId),
      members,
      invitations,
      reports,
    });
  } catch (err) {
    next(err);
  }
});

// Edit community details (owner or admin only)
router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, req.params.id, selfId);
    if (!myMem || !isAdminOrOwner(myMem.role)) {
      return res.status(403).json({ error: 'Only community owners or admins can edit settings' });
    }

    const { name, description, category, avatarId, avatarUrl, visibility } = req.body || {};
    const patch = { updatedAt: new Date().toISOString() };
    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        return res.status(400).json({ error: 'Community name must be 2–80 characters' });
      }
      patch.name = cleanName;
    }
    if (description !== undefined) patch.description = String(description).trim().slice(0, 500);
    if (category !== undefined && COMMUNITY_CATEGORIES.includes(category)) patch.category = category;
    if (visibility !== undefined && ['public', 'private'].includes(visibility)) patch.visibility = visibility;
    if (avatarId !== undefined && AVATAR_IDS.includes(avatarId)) {
      patch.avatarId = avatarId;
      patch.avatarUrl = `/avatars/${avatarId}.svg`;
    } else if (avatarUrl !== undefined && (avatarUrl.startsWith('/avatars/') || avatarUrl.startsWith('https://'))) {
      patch.avatarUrl = avatarUrl;
    }

    const next = { ...comm, ...patch };
    if (cloudStore.isEnabled()) {
      await cloudStore.updateCommunityRecord(comm.id, patch);
      return res.json({ community: formatCommunitySummary(state, next, selfId) });
    }

    const db = studyDb.read();
    const idx = db.communities.findIndex((c) => c.id === comm.id);
    db.communities[idx] = next;
    studyDb.write(db);
    res.json({ community: formatCommunitySummary(state, next, selfId) });
  } catch (err) {
    next(err);
  }
});

// Delete community (owner only)
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    if (comm.ownerId !== selfId) {
      return res.status(403).json({ error: 'Only the community owner can delete this community' });
    }

    if (cloudStore.isEnabled()) {
      await cloudStore.deleteCommunityRecord(comm.id);
      return res.json({ deleted: true, id: comm.id });
    }

    const db = studyDb.read();
    db.communities = db.communities.filter((c) => c.id !== comm.id);
    db.communityMemberships = db.communityMemberships.filter((m) => m.communityId !== comm.id);
    db.communityInvitations = db.communityInvitations.filter((inv) => inv.communityId !== comm.id);
    db.communityMessages = db.communityMessages.filter((m) => m.communityId !== comm.id);
    db.moderationReports = db.moderationReports.filter((r) => r.communityId !== comm.id);
    studyDb.write(db);
    res.json({ deleted: true, id: comm.id });
  } catch (err) {
    next(err);
  }
});

// Join community (public directly, or private with inviteCode)
router.post('/:id/join', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const existing = getMembership(state.memberships, comm.id, selfId);
    if (existing) {
      return res.json({ community: formatCommunitySummary(state, comm, selfId), alreadyMember: true });
    }

    if (cloudStore.isEnabled()) {
      if (comm.visibility === 'private') {
        const code = String(req.body?.inviteCode || '').trim().toUpperCase();
        const inv = await cloudStore.findCommunityInviteByCode(code);
        if (
          !inv ||
          inv.communityId !== comm.id ||
          (inv.expiresAt && new Date(inv.expiresAt) <= new Date()) ||
          (inv.maxUses && inv.usesCount >= inv.maxUses) ||
          (inv.invitedUserId && inv.invitedUserId !== selfId)
        ) {
          return res.status(403).json({ error: 'A valid invite code is required to join this private community' });
        }
        await cloudStore.incrementInviteUses(inv.id, (inv.usesCount || 0) + 1);
      }
      const mem = {
        id: `cmem_${crypto.randomUUID().slice(0, 10)}`,
        communityId: comm.id,
        userId: selfId,
        role: 'member',
        joinedAt: new Date().toISOString(),
      };
      await cloudStore.addCommunityMembership(mem);
      state.memberships.push(mem);
      return res.json({ community: formatCommunitySummary(state, comm, selfId), joined: true });
    }

    const db = studyDb.read();
    if (comm.visibility === 'private') {
      const code = String(req.body?.inviteCode || '').trim().toUpperCase();
      const inv = (db.communityInvitations || []).find(
        (x) =>
          x.communityId === comm.id &&
          x.code === code &&
          !x.revoked &&
          (!x.expiresAt || new Date(x.expiresAt) > new Date()) &&
          (!x.maxUses || x.usesCount < x.maxUses) &&
          (!x.invitedUserId || x.invitedUserId === selfId)
      );
      if (!inv) {
        return res.status(403).json({ error: 'A valid invite code is required to join this private community' });
      }
      inv.usesCount = (inv.usesCount || 0) + 1;
    }

    const mem = {
      id: `cmem_${crypto.randomUUID().slice(0, 10)}`,
      communityId: comm.id,
      userId: selfId,
      role: 'member',
      joinedAt: new Date().toISOString(),
    };
    db.communityMemberships.push(mem);
    studyDb.write(db);
    state.memberships.push(mem);
    res.json({ community: formatCommunitySummary(state, comm, selfId), joined: true });
  } catch (err) {
    next(err);
  }
});

// Leave community
router.post('/:id/leave', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, comm.id, selfId);
    if (!myMem) return res.status(400).json({ error: 'You are not a member of this community' });

    if (myMem.role === 'owner') {
      return res.status(400).json({ error: 'Owners must transfer ownership or delete the community before leaving' });
    }

    if (cloudStore.isEnabled()) {
      await cloudStore.removeCommunityMembership(comm.id, selfId);
      return res.json({ left: true, communityId: comm.id });
    }

    const db = studyDb.read();
    db.communityMemberships = db.communityMemberships.filter(
      (m) => !(m.communityId === comm.id && m.userId === selfId)
    );
    studyDb.write(db);
    res.json({ left: true, communityId: comm.id });
  } catch (err) {
    next(err);
  }
});

// Generate invite code (owner/admin only)
router.post('/:id/invites', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, comm.id, selfId);
    if (!myMem || !isAdminOrOwner(myMem.role)) {
      return res.status(403).json({ error: 'Only owners or admins can generate invite codes' });
    }

    const rawMaxUses = req.body?.maxUses;
    const parsedMaxUses = rawMaxUses !== undefined && rawMaxUses !== null && rawMaxUses !== ''
      ? Number(rawMaxUses)
      : NaN;
    const maxUses = Number.isFinite(parsedMaxUses)
      ? Math.max(1, Math.min(1000, Math.round(parsedMaxUses)))
      : null;
    const invite = {
      id: `cinv_${crypto.randomUUID().slice(0, 10)}`,
      communityId: comm.id,
      code: generateInviteCode(),
      createdBy: selfId,
      invitedUserId: req.body?.invitedUserId || null,
      maxUses,
      usesCount: 0,
      revoked: false,
      expiresAt: null,
      createdAt: new Date().toISOString(),
    };

    if (cloudStore.isEnabled()) {
      await cloudStore.createCommunityInvite(invite);
      return res.status(201).json({ invite });
    }

    const db = studyDb.read();
    db.communityInvitations.push(invite);
    studyDb.write(db);
    res.status(201).json({ invite });
  } catch (err) {
    next(err);
  }
});

// Revoke invite code (owner/admin only)
router.delete('/:id/invites/:inviteId', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const myMem = getMembership(state.memberships, req.params.id, selfId);
    if (!myMem || !isAdminOrOwner(myMem.role)) {
      return res.status(403).json({ error: 'Only owners or admins can revoke invite codes' });
    }

    if (cloudStore.isEnabled()) {
      await cloudStore.revokeCommunityInvite(req.params.id, req.params.inviteId);
      return res.json({ revoked: true, inviteId: req.params.inviteId });
    }

    const db = studyDb.read();
    const inv = (db.communityInvitations || []).find(
      (i) => i.id === req.params.inviteId && i.communityId === req.params.id
    );
    if (!inv) return res.status(404).json({ error: 'Invite not found' });

    inv.revoked = true;
    studyDb.write(db);
    res.json({ revoked: true, inviteId: inv.id });
  } catch (err) {
    next(err);
  }
});

// Update member role or transfer ownership (owner only)
router.patch('/:id/members/:targetUserId/role', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const { role } = req.body || {};
    if (!['owner', 'admin', 'moderator', 'member'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, comm.id, selfId);
    if (!myMem || myMem.role !== 'owner') {
      return res.status(403).json({ error: 'Only the community owner can change member roles' });
    }

    const targetMem = getMembership(state.memberships, comm.id, req.params.targetUserId);
    if (!targetMem) return res.status(404).json({ error: 'Member not found' });
    if (targetMem.userId === selfId && role !== 'owner') {
      return res.status(400).json({ error: 'Transfer ownership to another member before stepping down' });
    }

    if (cloudStore.isEnabled()) {
      if (role === 'owner') {
        await cloudStore.updateCommunityMembershipRole(comm.id, selfId, 'admin');
        await cloudStore.updateCommunityMembershipRole(comm.id, targetMem.userId, 'owner');
        await cloudStore.updateCommunityRecord(comm.id, { ownerId: targetMem.userId });
      } else {
        await cloudStore.updateCommunityMembershipRole(comm.id, targetMem.userId, role);
      }
      return res.json({ updated: true, targetUserId: targetMem.userId, role });
    }

    const db = studyDb.read();
    const dbMyMem = getMembership(db.communityMemberships, comm.id, selfId);
    const dbTargetMem = getMembership(db.communityMemberships, comm.id, req.params.targetUserId);
    const dbComm = db.communities.find((c) => c.id === comm.id);
    if (role === 'owner') {
      dbMyMem.role = 'admin';
      dbTargetMem.role = 'owner';
      dbComm.ownerId = dbTargetMem.userId;
      dbComm.updatedAt = new Date().toISOString();
    } else {
      dbTargetMem.role = role;
    }

    studyDb.write(db);
    res.json({ updated: true, targetUserId: dbTargetMem.userId, role: dbTargetMem.role });
  } catch (err) {
    next(err);
  }
});

// Remove a member (owner/admin/moderator)
router.delete('/:id/members/:targetUserId', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, comm.id, selfId);
    if (!myMem || !isModOrAbove(myMem.role)) {
      return res.status(403).json({ error: 'Only moderators, admins, or owners can remove members' });
    }

    const targetMem = getMembership(state.memberships, comm.id, req.params.targetUserId);
    if (!targetMem) return res.status(404).json({ error: 'Member not found' });

    if (targetMem.role === 'owner') {
      return res.status(403).json({ error: 'Cannot remove the community owner' });
    }
    if (myMem.role === 'moderator' && isAdminOrOwner(targetMem.role)) {
      return res.status(403).json({ error: 'Moderators cannot remove admins or owners' });
    }

    if (cloudStore.isEnabled()) {
      await cloudStore.removeCommunityMembership(comm.id, req.params.targetUserId);
      return res.json({ removed: true, userId: req.params.targetUserId });
    }

    const db = studyDb.read();
    db.communityMemberships = db.communityMemberships.filter(
      (m) => !(m.communityId === comm.id && m.userId === req.params.targetUserId)
    );
    studyDb.write(db);
    res.json({ removed: true, userId: req.params.targetUserId });
  } catch (err) {
    next(err);
  }
});

// Get community messages (access check only; history lives in local IndexedDB)
router.get('/:id/messages', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, comm.id, selfId);
    if (comm.visibility === 'private' && !myMem) {
      return res.status(403).json({ error: 'Join this private community to view messages' });
    }

    res.json({ communityId: comm.id, messages: [], storageMode: 'local-indexeddb' });
  } catch (err) {
    next(err);
  }
});

// Relay message to community in real time via SSE (members only; NEVER persisted to cloud/server DB)
router.post('/:id/messages', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, comm.id, selfId);
    if (!myMem) {
      return res.status(403).json({ error: 'You must join this community to post messages' });
    }

    const body = String(req.body?.body || '').trim();
    if (!body || body.length > 1000) {
      return res.status(400).json({ error: 'Message must be 1–1000 characters' });
    }

    const author = state.users.find((u) => u.id === selfId);
    if (!author) return res.status(401).json({ error: 'Authenticated user required' });

    const msg = {
      id: `cm_${crypto.randomUUID().slice(0, 10)}`,
      communityId: comm.id,
      roomId: comm.id,
      userId: selfId,
      body,
      createdAt: new Date().toISOString(),
    };

    const presence = state.livePresence[selfId];
    const enriched = {
      ...msg,
      authorRole: myMem.role,
      author: {
        id: author.id,
        username: author.username,
        displayName: author.displayName,
        avatarId: author.avatarId || 'avatar-01',
        avatarUrl: resolveAvatarUrl(author),
        isStudyingNow: !!(presence?.isStudying && author.privacy?.showLiveStatus !== false),
        liveLocation: presence?.isStudying && author.privacy?.showLiveStatus !== false ? presence.location : null,
      },
    };

    const memberIds = (state.memberships || [])
      .filter((m) => m.communityId === comm.id)
      .map((m) => m.userId);
    await broadcastCommunity('community_message', enriched, memberIds, comm.visibility === 'public');
    res.status(201).json({ message: enriched, storageMode: 'local-indexeddb' });
  } catch (err) {
    next(err);
  }
});

// Broadcast message deletion in real time
router.delete('/:id/messages/:messageId', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    if (!comm) return res.status(404).json({ error: 'Community not found' });

    const myMem = getMembership(state.memberships, comm.id, selfId);
    if (!myMem) {
      return res.status(403).json({ error: 'Not authorized to delete this message' });
    }

    const memberIds = (state.memberships || [])
      .filter((m) => m.communityId === comm.id)
      .map((m) => m.userId);
    await broadcastCommunity(
      'community_message_deleted',
      { communityId: comm.id, messageId: req.params.messageId },
      memberIds,
      comm.visibility === 'public'
    );
    res.json({ deleted: true, messageId: req.params.messageId });
  } catch (err) {
    next(err);
  }
});

// Handle moderation reports (moderator, admin, or owner)
router.patch('/:id/reports/:reportId', requireAuth, async (req, res, next) => {
  try {
    const state = await loadCommunitiesState();
    const selfId = req.user.userId;
    const comm = (state.communities || []).find((c) => c.id === req.params.id);
    const myMem = getMembership(state.memberships, req.params.id, selfId);
    if (!myMem || !isModOrAbove(myMem.role)) {
      return res.status(403).json({ error: 'Only moderators, admins, or owners can resolve reports' });
    }

    const { status = 'resolved', deleteMessage = false, resolutionNote = '', messageId = null } = req.body || {};
    if (!['reviewed', 'resolved'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const memberIds = (state.memberships || [])
      .filter((m) => m.communityId === req.params.id)
      .map((m) => m.userId);
    const isPublic = comm?.visibility === 'public';

    const resolvedAt = new Date().toISOString();
    if (cloudStore.isEnabled()) {
      await cloudStore.resolveCommunityReport(req.params.id, req.params.reportId, {
        status,
        resolvedBy: selfId,
        resolvedAt,
        resolutionNote: String(resolutionNote || '').slice(0, 300),
      });
      if (deleteMessage && messageId) {
        await broadcastCommunity(
          'community_message_deleted',
          { communityId: req.params.id, messageId },
          memberIds,
          isPublic
        );
      }
      return res.json({ report: { id: req.params.reportId, status, resolvedBy: selfId, resolvedAt } });
    }

    const db = studyDb.read();
    const report = (db.moderationReports || []).find(
      (r) => r.id === req.params.reportId && r.communityId === req.params.id
    );
    if (!report) return res.status(404).json({ error: 'Report not found' });

    report.status = status;
    report.resolvedBy = selfId;
    report.resolvedAt = resolvedAt;
    report.resolutionNote = String(resolutionNote || '').slice(0, 300);

    if (deleteMessage && report.messageId) {
      await broadcastCommunity(
        'community_message_deleted',
        { communityId: req.params.id, messageId: report.messageId },
        memberIds,
        isPublic
      );
    }

    studyDb.write(db);
    res.json({ report });
  } catch (err) {
    next(err);
  }
});

export default router;
