const TOKEN_KEY = 'mochi_auth_token';
const QUEUE_KEY = 'mochi_sync_queue';

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    ...(options.body != null ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(path, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export function getSyncQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveSyncQueue(queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {}
}

export function enqueueSyncItem(item) {
  const queue = getSyncQueue();
  // Prevent duplicate session sync entries for the same clientSessionId
  if (item.path === '/api/sessions/sync' && item.body?.clientSessionId) {
    const exists = queue.some(
      (q) => q.path === '/api/sessions/sync' && q.body?.clientSessionId === item.body.clientSessionId
    );
    if (exists) return queue.length;
  }
  queue.push({
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    retries: 0,
    ...item,
  });
  saveSyncQueue(queue);
  return queue.length;
}

let flushingPromise = null;

export async function flushSyncQueue() {
  if (flushingPromise) return flushingPromise;
  flushingPromise = (async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { flushed: 0, remaining: getSyncQueue().length };
    }
    const token = getAuthToken();
    if (!token) return { flushed: 0, remaining: getSyncQueue().length };

    const queue = getSyncQueue();
    if (queue.length === 0) return { flushed: 0, remaining: 0 };

    const remaining = [];
    let flushed = 0;

    for (const item of queue) {
      try {
        await request(item.path, {
          method: item.method || 'POST',
          body: JSON.stringify(item.body),
        });
        flushed++;
      } catch (err) {
        const isTransient =
          !err.status ||
          err.status >= 500 ||
          err.status === 401 ||
          err.status === 408 ||
          err.status === 429;
        if (isTransient && (item.retries || 0) < 10) {
          remaining.push({ ...item, retries: (item.retries || 0) + 1, lastAttemptAt: new Date().toISOString() });
        }
      }
    }

    saveSyncQueue(remaining);
    return { flushed, remaining: remaining.length };
  })().finally(() => {
    flushingPromise = null;
  });
  return flushingPromise;
}

export const studyApi = {
  getAuthConfig: () => request('/api/auth/config'),
  loginWithGoogle: (idToken) =>
    request('/api/auth/google', { method: 'POST', body: JSON.stringify({ idToken }) }),
  completeOnboarding: (payload) =>
    request('/api/auth/onboarding', { method: 'POST', body: JSON.stringify(payload) }),
  getMe: () => request('/api/auth/me'),
  updateProfile: (payload) => request('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteAccount: () => request('/api/auth/account', { method: 'DELETE' }),

  listSessions: () => request('/api/sessions'),
  syncSession: (payload) => request('/api/sessions/sync', { method: 'POST', body: JSON.stringify(payload) }),
  updateSessionBreaks: (id, breaks) =>
    request(`/api/sessions/${encodeURIComponent(id)}/breaks`, { method: 'PATCH', body: JSON.stringify({ breaks }) }),
  updateSessionNotes: (id, payload) =>
    request(`/api/sessions/${encodeURIComponent(id)}/notes`, { method: 'PATCH', body: JSON.stringify(payload) }),

  getPresence: () => request('/api/social/presence'),
  updatePresence: (payload) => request('/api/social/presence', { method: 'POST', body: JSON.stringify(payload) }),
  getLeaderboard: (period = 'weekly', scope = 'community') =>
    request(`/api/social/leaderboard?period=${encodeURIComponent(period)}&scope=${encodeURIComponent(scope)}`),
  getPublicUser: (id) => request(`/api/social/users/${encodeURIComponent(id)}`),
  searchUsers: (q = '') => request(`/api/social/users/search?q=${encodeURIComponent(q)}`),
  getFriendsData: () => request('/api/social/friends'),
  sendFriendRequest: (recipientId) =>
    request('/api/social/friends/request', { method: 'POST', body: JSON.stringify({ recipientId }) }),
  respondFriendRequest: (requestId, action) =>
    request('/api/social/friends/respond', { method: 'POST', body: JSON.stringify({ requestId, action }) }),
  removeFriend: (friendId) =>
    request(`/api/social/friends/${encodeURIComponent(friendId)}`, { method: 'DELETE' }),

  listConversations: () => request('/api/chat/conversations'),
  getConversationMessages: (friendId) =>
    request(`/api/chat/conversations/${encodeURIComponent(friendId)}/messages`),
  sendPrivateMessage: (friendId, body) =>
    request(`/api/chat/conversations/${encodeURIComponent(friendId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),
  getCommunityMessages: () => request('/api/chat/community'),
  sendCommunityMessage: (body) =>
    request('/api/chat/community', { method: 'POST', body: JSON.stringify({ body }) }),
  listBlockedUsers: () => request('/api/chat/blocks'),
  blockUser: (targetUserId, block = true) =>
    request('/api/chat/block', { method: 'POST', body: JSON.stringify({ targetUserId, block }) }),
  reportUser: (payload) =>
    request('/api/chat/report', { method: 'POST', body: JSON.stringify(payload) }),

  listCommunities: ({ q = '', category = '', sort = 'popular', filter = 'all' } = {}) =>
    request(
      `/api/communities?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&sort=${encodeURIComponent(sort)}&filter=${encodeURIComponent(filter)}`
    ),
  createCommunity: (payload) =>
    request('/api/communities', { method: 'POST', body: JSON.stringify(payload) }),
  joinCommunityByCode: (code) =>
    request('/api/communities/join-by-code', { method: 'POST', body: JSON.stringify({ code }) }),
  getCommunity: (id) => request(`/api/communities/${encodeURIComponent(id)}`),
  updateCommunity: (id, payload) =>
    request(`/api/communities/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteCommunity: (id) =>
    request(`/api/communities/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  joinCommunity: (id, inviteCode = '') =>
    request(`/api/communities/${encodeURIComponent(id)}/join`, {
      method: 'POST',
      body: JSON.stringify({ inviteCode }),
    }),
  leaveCommunity: (id) =>
    request(`/api/communities/${encodeURIComponent(id)}/leave`, { method: 'POST' }),
  createCommunityInvite: (id, payload = {}) =>
    request(`/api/communities/${encodeURIComponent(id)}/invites`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  revokeCommunityInvite: (id, inviteId) =>
    request(`/api/communities/${encodeURIComponent(id)}/invites/${encodeURIComponent(inviteId)}`, {
      method: 'DELETE',
    }),
  updateCommunityMemberRole: (id, userId, role) =>
    request(`/api/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  removeCommunityMember: (id, userId) =>
    request(`/api/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    }),
  getCommunityMessagesById: (id) =>
    request(`/api/communities/${encodeURIComponent(id)}/messages`),
  sendCommunityMessageTo: (id, body) =>
    request(`/api/communities/${encodeURIComponent(id)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),
  deleteCommunityMessage: (id, messageId) =>
    request(`/api/communities/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`, {
      method: 'DELETE',
    }),
  resolveCommunityReport: (id, reportId, payload) =>
    request(`/api/communities/${encodeURIComponent(id)}/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getAcademics: () => request('/api/academics'),
  saveAcademics: (payload) => request('/api/academics', { method: 'PUT', body: JSON.stringify(payload) }),
};
