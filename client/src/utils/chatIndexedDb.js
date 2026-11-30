/**
 * Local-only IndexedDB storage for Private 1-to-1 and Community chat history.
 * Conversations NEVER leave the device or get stored in any cloud database.
 */

const DB_NAME = 'mochi_local_chat_v1';
const DB_VERSION = 1;
const PRIVATE_STORE = 'private_messages';
const COMMUNITY_STORE = 'community_messages';

let cachedDbPromise = null;

function openChatDb() {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      return resolve(null);
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PRIVATE_STORE)) {
          const ps = db.createObjectStore(PRIVATE_STORE, { keyPath: 'storageKey' });
          ps.createIndex('by_owner_conv', ['ownerUserId', 'conversationId'], { unique: false });
          ps.createIndex('by_owner', 'ownerUserId', { unique: false });
        }
        if (!db.objectStoreNames.contains(COMMUNITY_STORE)) {
          const cs = db.createObjectStore(COMMUNITY_STORE, { keyPath: 'storageKey' });
          cs.createIndex('by_owner_comm', ['ownerUserId', 'communityId'], { unique: false });
          cs.createIndex('by_owner', 'ownerUserId', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        db.onclose = () => {
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });
  return cachedDbPromise;
}

export async function saveLocalPrivateMessage(ownerUserId, msg) {
  if (!ownerUserId || !msg?.id) return;
  const db = await openChatDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(PRIVATE_STORE, 'readwrite');
    tx.objectStore(PRIVATE_STORE).put({
      ...msg,
      ownerUserId,
      storageKey: `${ownerUserId}:${msg.id}`,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getLocalPrivateMessages(ownerUserId, conversationId) {
  if (!ownerUserId || !conversationId) return [];
  const db = await openChatDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(PRIVATE_STORE, 'readonly');
    const idx = tx.objectStore(PRIVATE_STORE).index('by_owner_conv');
    const req = idx.getAll([ownerUserId, conversationId]);
    req.onsuccess = () => {
      const rows = (req.result || []).sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
      );
      resolve(rows);
    };
    req.onerror = () => resolve([]);
  });
}

export async function markLocalConversationRead(ownerUserId, conversationId) {
  if (!ownerUserId || !conversationId) return;
  const db = await openChatDb();
  if (!db) return;
  const nowIso = new Date().toISOString();
  return new Promise((resolve) => {
    const tx = db.transaction(PRIVATE_STORE, 'readwrite');
    const store = tx.objectStore(PRIVATE_STORE);
    const idx = store.index('by_owner_conv');
    const req = idx.getAll([ownerUserId, conversationId]);
    req.onsuccess = () => {
      for (const m of req.result || []) {
        if (m.senderId !== ownerUserId && !m.readAt) {
          store.put({ ...m, readAt: nowIso });
        }
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getLocalConversationSummaries(ownerUserId) {
  if (!ownerUserId) return new Map();
  const db = await openChatDb();
  if (!db) return new Map();
  return new Promise((resolve) => {
    const tx = db.transaction(PRIVATE_STORE, 'readonly');
    const idx = tx.objectStore(PRIVATE_STORE).index('by_owner');
    const req = idx.getAll(ownerUserId);
    req.onsuccess = () => {
      const map = new Map();
      for (const m of req.result || []) {
        const entry = map.get(m.conversationId) || { lastMessage: null, unreadCount: 0 };
        if (!entry.lastMessage || new Date(m.createdAt) > new Date(entry.lastMessage.createdAt)) {
          entry.lastMessage = m;
        }
        if (m.senderId !== ownerUserId && !m.readAt) {
          entry.unreadCount += 1;
        }
        map.set(m.conversationId, entry);
      }
      resolve(map);
    };
    req.onerror = () => resolve(new Map());
  });
}

export async function saveLocalCommunityMessage(ownerUserId, msg) {
  if (!ownerUserId || !msg?.id) return;
  const db = await openChatDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(COMMUNITY_STORE, 'readwrite');
    tx.objectStore(COMMUNITY_STORE).put({
      ...msg,
      ownerUserId,
      storageKey: `${ownerUserId}:${msg.id}`,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getLocalCommunityMessages(ownerUserId, communityId) {
  if (!ownerUserId || !communityId) return [];
  const db = await openChatDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(COMMUNITY_STORE, 'readonly');
    const idx = tx.objectStore(COMMUNITY_STORE).index('by_owner_comm');
    const req = idx.getAll([ownerUserId, communityId]);
    req.onsuccess = () => {
      const rows = (req.result || []).sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
      );
      resolve(rows);
    };
    req.onerror = () => resolve([]);
  });
}

export async function deleteLocalCommunityMessage(ownerUserId, messageId) {
  if (!ownerUserId || !messageId) return;
  const db = await openChatDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(COMMUNITY_STORE, 'readwrite');
    tx.objectStore(COMMUNITY_STORE).delete(`${ownerUserId}:${messageId}`);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
