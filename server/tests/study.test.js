import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

process.env.NODE_ENV = 'test';

import authRoutes from '../routes/auth.js';
import sessionsRoutes from '../routes/sessions.js';
import socialRoutes from '../routes/social.js';
import academicsRoutes from '../routes/academics.js';
import chatRoutes from '../routes/chat.js';
import communitiesRoutes from '../routes/communities.js';
import { validateAndComputeSession, computeStreak, studyDb, AVATAR_IDS } from '../services/studyDb.js';

function startTestServer() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/sessions', sessionsRoutes);
  app.use('/api/social', socialRoutes);
  app.use('/api/academics', academicsRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/communities', communitiesRoutes);

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Timer validation & streak logic across midnight', () => {
  const now = Date.now();
  const emptySeg = validateAndComputeSession({
    startedAt: new Date(now - 600_000).toISOString(),
    endedAt: new Date(now).toISOString(),
    activeSegments: [],
    breaks: [{ startedAt: new Date(now - 300_000).toISOString(), endedAt: new Date(now).toISOString(), durationSeconds: 300 }],
  });
  assert.equal(emptySeg.verifiedStudySeconds, 0);

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  assert.equal(
    computeStreak([
      { startedAt: today.toISOString(), verifiedStudySeconds: 300 },
      { startedAt: yesterday.toISOString(), verifiedStudySeconds: 300 },
    ]),
    2
  );
});

test('Scenarios A, B, C, D, F: Google-only auth, avatars, friend requests, private chat, community, and security', async () => {
  const { server, baseUrl } = await startTestServer();
  const ts = Date.now();
  const createdIds = [];

  const googleSignIn = async (sub, email, name) => {
    const payload = JSON.stringify({ sub, email, name });
    const res = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: `test_google:${payload}` }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    createdIds.push(data.user.id);
    return data;
  };

  try {
    // Scenario A: New user registers via Google, gets random Japanese avatar, completes onboarding, builds streak
    const userA = await googleSignIn(`sub_a_${ts}`, `alice_${ts}@test.local`, 'Alice');
    assert.equal(userA.isNewUser, true);
    assert.ok(AVATAR_IDS.includes(userA.user.avatarId));
    assert.equal(userA.user.onboardingCompleted, false);

    const onboardRes = await fetch(`${baseUrl}/api/auth/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({
        username: `alice_${ts}`,
        displayName: 'Alice Tanaka',
        avatarId: 'avatar-04',
      }),
    });
    assert.equal(onboardRes.status, 200);
    const onboardData = await onboardRes.json();
    assert.equal(onboardData.user.onboardingCompleted, true);
    assert.equal(onboardData.user.avatarId, 'avatar-04');

    // Sync session + test deduplication + break anti-inflation
    const now = Date.now();
    const sessPayload = {
      clientSessionId: `cs_${ts}`,
      subjectName: 'Calculus',
      mode: 'pomodoro',
      location: 'Library',
      startedAt: new Date(now - 1500_000).toISOString(),
      endedAt: new Date(now).toISOString(),
      activeSegments: [
        { start: new Date(now - 1500_000).toISOString(), end: new Date(now - 300_000).toISOString() },
      ],
      breaks: [
        { startedAt: new Date(now - 300_000).toISOString(), endedAt: new Date(now).toISOString(), durationSeconds: 300 },
      ],
      completedCycles: 1,
    };
    const sRes = await fetch(`${baseUrl}/api/sessions/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify(sessPayload),
    });
    assert.equal(sRes.status, 201);
    const sData = await sRes.json();
    assert.equal(sData.session.verifiedStudySeconds, 1200);

    const dupRes = await fetch(`${baseUrl}/api/sessions/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify(sessPayload),
    });
    assert.equal((await dupRes.json()).deduplicated, true);

    // Scenario B: Two friends — request, accept, live presence, private chat
    const userB = await googleSignIn(`sub_b_${ts}`, `bob_${ts}@test.local`, 'Bob');
    const userC = await googleSignIn(`sub_c_${ts}`, `charlie_${ts}@test.local`, 'Charlie');

    // Self-request blocked
    const selfReq = await fetch(`${baseUrl}/api/social/friends/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ recipientId: userA.user.id }),
    });
    assert.equal(selfReq.status, 400);

    // A -> B friend request
    const frRes = await fetch(`${baseUrl}/api/social/friends/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ recipientId: userB.user.id }),
    });
    assert.equal(frRes.status, 201);
    const frData = await frRes.json();

    // B accepts
    const accRes = await fetch(`${baseUrl}/api/social/friends/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userB.token}` },
      body: JSON.stringify({ requestId: frData.request.id, action: 'accept' }),
    });
    assert.equal(accRes.status, 200);

    // A sends private message to B (relayed via SSE, NOT stored in cloud/server DB)
    const pmRes = await fetch(`${baseUrl}/api/chat/conversations/${userB.user.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ body: 'Ready for our 50/10 block? 🌸' }),
    });
    assert.equal(pmRes.status, 201);
    const pmData = await pmRes.json();
    assert.equal(pmData.storageMode, 'local-indexeddb');
    assert.equal(studyDb.read().privateMessages.length, 0);

    // Scenario C: Community chat relay (local-only storage)
    const cmRes = await fetch(`${baseUrl}/api/chat/community`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ body: 'Studying Linear Algebra in the Library!' }),
    });
    assert.equal(cmRes.status, 201);

    // Scenario F: Security & isolation checks
    // 1. User C (not a friend) cannot read or send private messages to User A
    const unauthPm = await fetch(`${baseUrl}/api/chat/conversations/${userA.user.id}/messages`, {
      headers: { Authorization: `Bearer ${userC.token}` },
    });
    assert.equal(unauthPm.status, 403);

    // 2. User C cannot modify User A's session breaks
    const unauthBrk = await fetch(`${baseUrl}/api/sessions/${sData.session.id}/breaks`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userC.token}` },
      body: JSON.stringify({ breaks: [] }),
    });
    assert.equal(unauthBrk.status, 404);

    // 3. Unauthenticated community access rejected
    const noAuthComm = await fetch(`${baseUrl}/api/chat/community`);
    assert.equal(noAuthComm.status, 401);
  } finally {
    const db = studyDb.read();
    const idSet = new Set(createdIds);
    db.users = db.users.filter((u) => !idSet.has(u.id));
    db.sessions = db.sessions.filter((s) => !idSet.has(s.userId));
    db.techniques = db.techniques.filter((t) => !idSet.has(t.userId));
    db.friendships = db.friendships.filter((f) => !idSet.has(f.userId) && !idSet.has(f.friendId));
    db.friendRequests = db.friendRequests.filter((r) => !idSet.has(r.senderId) && !idSet.has(r.recipientId));
    db.privateMessages = db.privateMessages.filter((m) => !idSet.has(m.senderId) && !idSet.has(m.recipientId));
    db.communityMessages = db.communityMessages.filter((m) => !idSet.has(m.userId));
    for (const id of createdIds) delete db.livePresence[id];
    studyDb.write(db);
    await new Promise((r) => server.close(r));
  }
});

test('Multi-user E2E Tests A-J: Communities, Invitations, Moderation, Presence, Leaderboard, Goals, Security & Account Deletion', async () => {
  const { server, baseUrl } = await startTestServer();
  const ts = Date.now();
  const createdIds = [];
  const createdCommIds = [];

  const googleSignIn = async (sub, email, name) => {
    const payload = JSON.stringify({ sub, email, name });
    const res = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: `test_google:${payload}` }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    createdIds.push(data.user.id);
    return data;
  };

  try {
    const u1 = await googleSignIn(`e2e_1_${ts}`, `u1_${ts}@test.local`, 'User One');
    const u2 = await googleSignIn(`e2e_2_${ts}`, `u2_${ts}@test.local`, 'User Two');
    const u3 = await googleSignIn(`e2e_3_${ts}`, `u3_${ts}@test.local`, 'User Three');

    // Test A: User 1 creates a public community
    const createPubRes = await fetch(`${baseUrl}/api/communities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
      body: JSON.stringify({
        name: `Algorithms Club ${ts}`,
        description: 'Daily DSA practice',
        category: 'Computer Science',
        visibility: 'public',
        avatarId: 'avatar-02',
      }),
    });
    assert.equal(createPubRes.status, 201);
    const pubComm = (await createPubRes.json()).community;
    createdCommIds.push(pubComm.id);
    assert.equal(pubComm.myRole, 'owner');
    assert.equal(pubComm.memberCount, 1);

    // Test B: User 2 discovers and joins the public community
    const discRes = await fetch(`${baseUrl}/api/communities?q=${encodeURIComponent(`Algorithms Club ${ts}`)}`, {
      headers: { Authorization: `Bearer ${u2.token}` },
    });
    assert.equal(discRes.status, 200);
    const discData = await discRes.json();
    assert.ok(discData.communities.some((c) => c.id === pubComm.id));

    const joinPubRes = await fetch(`${baseUrl}/api/communities/${pubComm.id}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u2.token}` },
      body: JSON.stringify({}),
    });
    assert.equal(joinPubRes.status, 200);
    assert.equal((await joinPubRes.json()).community.memberCount, 2);

    // Test I (partial): User 2 (member) cannot edit community or delete it
    const unauthEdit = await fetch(`${baseUrl}/api/communities/${pubComm.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u2.token}` },
      body: JSON.stringify({ name: 'Hacked Name' }),
    });
    assert.equal(unauthEdit.status, 403);

    // User 1 promotes User 2 to moderator; User 2 can delete inappropriate messages
    const promRes = await fetch(`${baseUrl}/api/communities/${pubComm.id}/members/${u2.user.id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
      body: JSON.stringify({ role: 'moderator' }),
    });
    assert.equal(promRes.status, 200);

    const postMsgRes = await fetch(`${baseUrl}/api/communities/${pubComm.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
      body: JSON.stringify({ body: 'Welcome to Algorithms Club!' }),
    });
    assert.equal(postMsgRes.status, 201);
    const msgId = (await postMsgRes.json()).message.id;

    const delMsgRes = await fetch(`${baseUrl}/api/communities/${pubComm.id}/messages/${msgId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${u2.token}` },
    });
    assert.equal(delMsgRes.status, 200);

    // Test C: User 1 creates a private community and invites User 3 via invite code
    const createPrivRes = await fetch(`${baseUrl}/api/communities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
      body: JSON.stringify({
        name: `Secret Thesis Group ${ts}`,
        description: 'Private accountability',
        category: 'General',
        visibility: 'private',
      }),
    });
    assert.equal(createPrivRes.status, 201);
    const privData = await createPrivRes.json();
    createdCommIds.push(privData.community.id);
    assert.ok(privData.initialInvite?.code);

    // User 2 cannot view private community without membership
    const unauthPriv = await fetch(`${baseUrl}/api/communities/${privData.community.id}`, {
      headers: { Authorization: `Bearer ${u2.token}` },
    });
    assert.equal(unauthPriv.status, 403);

    // User 3 joins private community using invite code
    const joinPrivRes = await fetch(`${baseUrl}/api/communities/join-by-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u3.token}` },
      body: JSON.stringify({ code: privData.initialInvite.code }),
    });
    assert.equal(joinPrivRes.status, 200);
    assert.equal((await joinPrivRes.json()).community.id, privData.community.id);

    // Test D & E: User 2 sends friend request to User 1, User 1 accepts, both exchange private messages
    const frRes = await fetch(`${baseUrl}/api/social/friends/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u2.token}` },
      body: JSON.stringify({ recipientId: u1.user.id }),
    });
    assert.equal(frRes.status, 201);
    const reqId = (await frRes.json()).request.id;

    const accRes = await fetch(`${baseUrl}/api/social/friends/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
      body: JSON.stringify({ requestId: reqId, action: 'accept' }),
    });
    assert.equal(accRes.status, 200);

    const pmRes = await fetch(`${baseUrl}/api/chat/conversations/${u1.user.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u2.token}` },
      body: JSON.stringify({ body: 'Let us study together!' }),
    });
    assert.equal(pmRes.status, 201);

    // Test I (private chat): User 3 cannot read User 1 & User 2's private chat
    const unauthChat = await fetch(`${baseUrl}/api/chat/conversations/${u1.user.id}/messages`, {
      headers: { Authorization: `Bearer ${u3.token}` },
    });
    assert.equal(unauthChat.status, 403);

    // Test F: All three users study simultaneously and see accurate study presence
    for (const u of [u1, u2, u3]) {
      const pRes = await fetch(`${baseUrl}/api/social/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u.token}` },
        body: JSON.stringify({ isStudying: true, location: 'Library', subjectName: 'Math', mode: 'pomodoro' }),
      });
      assert.equal(pRes.status, 200);
    }
    const presList = await (await fetch(`${baseUrl}/api/social/presence`, { headers: { Authorization: `Bearer ${u1.token}` } })).json();
    assert.ok(presList.totalStudying >= 3);

    // Test G: Study hours update in the leaderboard
    const now = Date.now();
    await fetch(`${baseUrl}/api/sessions/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
      body: JSON.stringify({
        clientSessionId: `e2e_s1_${ts}`,
        subjectName: 'Algorithms',
        mode: 'pomodoro',
        location: 'Library',
        startedAt: new Date(now - 1800_000).toISOString(),
        endedAt: new Date(now).toISOString(),
        activeSegments: [{ start: new Date(now - 1800_000).toISOString(), end: new Date(now).toISOString() }],
        breaks: [],
      }),
    });
    const lbRes = await (await fetch(`${baseUrl}/api/social/leaderboard?period=weekly&scope=community`, {
      headers: { Authorization: `Bearer ${u1.token}` },
    })).json();
    const u1Entry = lbRes.entries.find((e) => e.userId === u1.user.id);
    assert.ok(u1Entry && u1Entry.verifiedSeconds >= 1800);

    // Test H & J: User updates study goals & preferences, persists across re-fetch (/me)
    const patchRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.token}` },
      body: JSON.stringify({ dailyGoalMinutes: 240, weeklyGoalMinutes: 1400, defaultTimerMode: 'countdown' }),
    });
    assert.equal(patchRes.status, 200);
    const meRes = await (await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${u1.token}` } })).json();
    assert.equal(meRes.user.dailyGoalMinutes, 240);
    assert.equal(meRes.user.defaultTimerMode, 'countdown');

    // Delete account test on u3
    const delAcc = await fetch(`${baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${u3.token}` },
    });
    assert.equal(delAcc.status, 200);
    const meAfterDel = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${u3.token}` } });
    assert.equal(meAfterDel.status, 404);
  } finally {
    const db = studyDb.read();
    const idSet = new Set(createdIds);
    const commSet = new Set(createdCommIds);
    db.users = db.users.filter((u) => !idSet.has(u.id));
    db.sessions = db.sessions.filter((s) => !idSet.has(s.userId));
    db.techniques = db.techniques.filter((t) => !idSet.has(t.userId));
    db.friendships = db.friendships.filter((f) => !idSet.has(f.userId) && !idSet.has(f.friendId));
    db.friendRequests = db.friendRequests.filter((r) => !idSet.has(r.senderId) && !idSet.has(r.recipientId));
    db.privateMessages = db.privateMessages.filter((m) => !idSet.has(m.senderId) && !idSet.has(m.recipientId));
    db.communityMessages = db.communityMessages.filter((m) => !idSet.has(m.userId) && !commSet.has(m.communityId));
    db.communities = (db.communities || []).filter((c) => !commSet.has(c.id));
    db.communityMemberships = (db.communityMemberships || []).filter((m) => !commSet.has(m.communityId) && !idSet.has(m.userId));
    db.communityInvitations = (db.communityInvitations || []).filter((i) => !commSet.has(i.communityId));
    for (const id of createdIds) delete db.livePresence[id];
    studyDb.write(db);
    await new Promise((r) => server.close(r));
  }
});
