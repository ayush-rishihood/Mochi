import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  MessageSquare,
  Users,
  UserPlus,
  Send,
  Search,
  Check,
  X,
  UserMinus,
  ShieldAlert,
  Ban,
  Smile,
  MapPin,
} from 'lucide-react';
import { studyApi } from '../services/studyApi';
import CommunitiesPanel from './CommunitiesPanel';
import {
  saveLocalPrivateMessage,
  getLocalPrivateMessages,
  markLocalConversationRead,
  getLocalConversationSummaries,
} from '../utils/chatIndexedDb';

const QUICK_EMOJIS = ['🌸', '📚', '🔥', '☕', '✨', '💪', '🎯', '👏'];

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function SocialHubView({
  user,
  realtimeEvent,
  onClearUnread,
  onSelectUserProfile,
}) {
  const [subTab, setSubTab] = useState('chat'); // 'chat' | 'community' | 'friends'

  // Friends & requests state
  const [friendsData, setFriendsData] = useState({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    blockedUserIds: [],
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);

  // Private chat state
  const [conversations, setConversations] = useState([]);
  const [activeFriend, setActiveFriend] = useState(null);
  const activeFriendRef = useRef(activeFriend);
  activeFriendRef.current = activeFriend;
  const [privateMessages, setPrivateMessages] = useState([]);
  const [privateInput, setPrivateInput] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);

  // Community chat state
  const [communityMessages, setCommunityMessages] = useState([]);
  const [communityInput, setCommunityInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);

  const chatEndRef = useRef(null);

  const loadFriends = useCallback(async () => {
    try {
      const res = await studyApi.getFriendsData();
      setFriendsData(res);
    } catch {}
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const [res, localSummaries] = await Promise.all([
        studyApi.listConversations(),
        getLocalConversationSummaries(user?.id),
      ]);
      const merged = (res.conversations || [])
        .map((c) => {
          const local = localSummaries.get(c.conversationId);
          return {
            ...c,
            lastMessage: local?.lastMessage || c.lastMessage || null,
            unreadCount: local?.unreadCount ?? c.unreadCount ?? 0,
          };
        })
        .sort((a, b) => {
          const ta = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
          const tb = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
          return tb - ta;
        });
      setConversations(merged);
      const unreadSum = merged.reduce((s, c) => s + (c.unreadCount || 0), 0);
      onClearUnread?.(unreadSum);
      if (merged.length > 0) {
        setActiveFriend((prev) => prev || merged[0].friend);
      }
    } catch {}
  }, [user?.id, onClearUnread]);

  const loadPrivateMessages = useCallback(async (friendId) => {
    if (!friendId) return;
    setLoadingChat((prev) => prev && false);
    try {
      const res = await studyApi.getConversationMessages(friendId);
      const convId = res.conversationId;
      await markLocalConversationRead(user?.id, convId);
      const localMsgs = await getLocalPrivateMessages(user?.id, convId);
      if (activeFriendRef.current?.id !== friendId) return;
      setPrivateMessages(localMsgs);
      loadConversations();
    } catch (err) {
      if (activeFriendRef.current?.id === friendId) {
        setErrorMsg(err.message || 'Could not load conversation');
      }
    } finally {
      setLoadingChat(false);
    }
  }, [user?.id, loadConversations]);

  const loadCommunity = useCallback(async () => {
    try {
      const res = await studyApi.getCommunityMessages();
      setCommunityMessages(res.messages || []);
    } catch {}
  }, []);

  useEffect(() => {
    loadFriends();
    loadConversations();
  }, [loadFriends, loadConversations]);

  useEffect(() => {
    if (activeFriend?.id) {
      loadPrivateMessages(activeFriend.id);
    }
  }, [activeFriend?.id, loadPrivateMessages]);

  // React to SSE realtime events passed from App
  useEffect(() => {
    if (!realtimeEvent) return;
    const currentFriendId = activeFriendRef.current?.id;
    if (realtimeEvent.type === 'private_message') {
      const msg = realtimeEvent.payload;
      if (
        currentFriendId &&
        (msg?.senderId === currentFriendId || msg?.recipientId === currentFriendId)
      ) {
        markLocalConversationRead(user?.id, msg.conversationId).then(() => loadConversations());
        setPrivateMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
        onClearUnread?.();
      } else {
        loadConversations();
      }
    } else if (realtimeEvent.type === 'community_message') {
      setCommunityMessages((prev) =>
        prev.some((m) => m.id === realtimeEvent.payload.id)
          ? prev
          : [...prev, realtimeEvent.payload]
      );
    } else if (realtimeEvent.type === 'social') {
      loadFriends();
      loadConversations();
    }
  }, [realtimeEvent, loadConversations, loadFriends, user?.id, onClearUnread]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [privateMessages.length, communityMessages.length, subTab]);

  const searchSeqRef = useRef(0);

  const handleSearch = async (q) => {
    setSearchQuery(q);
    const seq = ++searchSeqRef.current;
    try {
      const res = await studyApi.searchUsers(q);
      if (seq !== searchSeqRef.current) return;
      setSearchResults(res.users || []);
    } catch {}
  };

  useEffect(() => {
    if (subTab === 'friends') handleSearch(searchQuery);
  }, [subTab]);

  const handleSendFriendRequest = async (recipientId) => {
    setErrorMsg('');
    try {
      await studyApi.sendFriendRequest(recipientId);
      await Promise.all([loadFriends(), handleSearch(searchQuery)]);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleRespondRequest = async (requestId, action) => {
    setErrorMsg('');
    try {
      await studyApi.respondFriendRequest(requestId, action);
      await Promise.all([loadFriends(), loadConversations(), handleSearch(searchQuery)]);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleRemoveFriend = async (friendId) => {
    try {
      await studyApi.removeFriend(friendId);
      if (activeFriend?.id === friendId) setActiveFriend(null);
      await Promise.all([loadFriends(), loadConversations()]);
    } catch {}
  };

  const handleSendPrivate = async (e) => {
    e.preventDefault();
    if (!activeFriend?.id || !privateInput.trim() || sending) return;
    setSending(true);
    setErrorMsg('');
    try {
      const res = await studyApi.sendPrivateMessage(activeFriend.id, privateInput.trim());
      await saveLocalPrivateMessage(user?.id, res.message);
      setPrivateMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setPrivateInput('');
      loadConversations();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleSendCommunity = async (e) => {
    e.preventDefault();
    if (!communityInput.trim() || sending) return;
    setSending(true);
    setErrorMsg('');
    try {
      const res = await studyApi.sendCommunityMessage(communityInput.trim());
      setCommunityMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setCommunityInput('');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to post message');
    } finally {
      setSending(false);
    }
  };

  const handleBlock = async (targetUserId) => {
    if (!targetUserId || targetUserId === user.id) return;
    await studyApi.blockUser(targetUserId, true);
    if (activeFriend?.id === targetUserId) setActiveFriend(null);
    await Promise.all([loadFriends(), loadConversations(), loadCommunity()]);
  };

  const handleReport = async (targetUserId, messageId, scope) => {
    const reason = window.prompt('Reason for reporting this message/user:');
    if (!reason || reason.trim().length < 3) return;
    try {
      await studyApi.reportUser({ targetUserId, messageId, scope, reason: reason.trim() });
      alert('Report submitted. Thank you for keeping Mochi safe.');
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const incomingCount = friendsData.incomingRequests?.length || 0;
  const totalUnread = conversations.reduce((s, c) => s + (c.unreadCount || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
            Study Social &amp; Community
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Message study friends privately, join the community room, and manage friend requests.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]">
          {[
            { id: 'chat', label: 'Friend Chat', icon: MessageSquare, badge: totalUnread },
            { id: 'community', label: 'Community', icon: Users, badge: 0 },
            { id: 'friends', label: 'Friends & Requests', icon: UserPlus, badge: incomingCount },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setSubTab(t.id);
                setErrorMsg('');
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {t.badge > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[var(--bg-elevated)] text-[var(--accent)] font-bold">
                  {t.id === 'chat' ? `+${t.badge}` : t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-500 font-medium flex items-center justify-between gap-2"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            aria-label="Dismiss error"
            className="text-red-500/80 hover:text-red-500 font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* PRIVATE FRIEND CHAT */}
      {subTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[520px]">
          {/* Conversation List */}
          <div className="lg:col-span-4 surface-card rounded-3xl p-4 space-y-2">
            <div className="text-xs font-semibold text-[var(--text-secondary)] px-2 pb-1">
              Conversations ({conversations.length})
            </div>

            {conversations.length === 0 ? (
              <div className="text-center py-10 px-3 space-y-2">
                <p className="text-xs text-[var(--text-muted)]">
                  Accept a friend request to start chatting 1-on-1.
                </p>
                <button
                  onClick={() => setSubTab('friends')}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Find study friends →
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {conversations.map((c) => {
                  const isActive = activeFriend?.id === c.friend.id;
                  return (
                    <button
                      key={c.conversationId}
                      onClick={() => setActiveFriend(c.friend)}
                      className={`w-full text-left p-2.5 rounded-2xl border transition flex items-center gap-3 ${
                        isActive
                          ? 'bg-[var(--accent-soft)] border-[var(--border-strong)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <img
                          src={c.friend.avatarUrl}
                          alt={c.friend.displayName}
                          className="w-10 h-10 rounded-full border border-[var(--border)]"
                        />
                        {c.friend.isStudyingNow && (
                          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[var(--success)] ring-2 ring-[var(--bg-elevated)]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {c.friend.displayName}
                          </span>
                          {c.unreadCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[10px] font-bold">
                              {c.unreadCount}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {c.lastMessage
                            ? c.lastMessage.body
                            : c.friend.isStudyingNow
                            ? `Studying in ${c.friend.liveLocation}`
                            : 'Say hello!'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Message Thread */}
          <div className="lg:col-span-8 surface-card rounded-3xl flex flex-col overflow-hidden">
            {!activeFriend ? (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-[var(--text-muted)]">
                Select a friend from the left to view your conversation.
              </div>
            ) : (
              <>
                <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={activeFriend.avatarUrl}
                      alt={activeFriend.displayName}
                      className="w-9 h-9 rounded-full border border-[var(--border)]"
                    />
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        {activeFriend.displayName}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                        {activeFriend.isStudyingNow ? (
                          <>
                            <span className="w-2 h-2 rounded-full bg-[var(--success)]" />
                            <span>Studying in {activeFriend.liveLocation}</span>
                          </>
                        ) : (
                          <span>@{activeFriend.username}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleReport(activeFriend.id, null, 'private_chat')}
                      title="Report user"
                      className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--warning)] hover:bg-[var(--bg-subtle)]"
                    >
                      <ShieldAlert className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBlock(activeFriend.id)}
                      title="Block user"
                      className="p-2 rounded-xl text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                    >
                      <Ban className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[380px]">
                  {loadingChat ? (
                    <div className="text-xs text-[var(--text-muted)] text-center py-8">
                      Loading messages...
                    </div>
                  ) : privateMessages.length === 0 ? (
                    <div className="text-xs text-[var(--text-muted)] text-center py-12">
                      No messages yet. Send an encouraging note or share your study goal!
                    </div>
                  ) : (
                    privateMessages.map((m) => {
                      const isMine = m.senderId === user.id;
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                              isMine
                                ? 'bg-[var(--accent)] text-[var(--accent-fg)] rounded-br-sm'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border)] rounded-bl-sm'
                            }`}
                          >
                            {m.body}
                          </div>
                          <span className="text-[10px] text-[var(--text-muted)] mt-1 px-1">
                            {formatTime(m.createdAt)}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={handleSendPrivate}
                  className="p-3.5 border-t border-[var(--border)] space-y-2 bg-[var(--bg-elevated)]"
                >
                  <div className="flex items-center gap-1.5 px-1 overflow-x-auto">
                    <Smile className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setPrivateInput((v) => v + em)}
                        className="text-sm hover:scale-125 transition px-1"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={1000}
                      value={privateInput}
                      onChange={(e) => setPrivateInput(e.target.value)}
                      placeholder={`Message ${activeFriend.displayName}...`}
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="submit"
                      disabled={sending || !privateInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* COMMUNITIES (Create, Discover, Join, Manage, Chat) */}
      {subTab === 'community' && (
        <CommunitiesPanel
          user={user}
          realtimeEvent={realtimeEvent}
          onSelectUserProfile={onSelectUserProfile}
        />
      )}

      {/* FRIENDS & REQUESTS */}
      {subTab === 'friends' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Search Students */}
          <div className="lg:col-span-6 surface-card rounded-3xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Find Students by Username
            </h3>
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search @username or name..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {searchResults.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                >
                  <button
                    type="button"
                    onClick={() => onSelectUserProfile?.(u.id)}
                    className="flex items-center gap-3 min-w-0 text-left"
                  >
                    <img
                      src={u.avatarUrl}
                      alt={u.displayName}
                      className="w-9 h-9 rounded-full border border-[var(--border)] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {u.displayName}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        @{u.username}
                        {u.isStudyingNow ? ` • Studying in ${u.liveLocation}` : ''}
                      </div>
                    </div>
                  </button>

                  {u.relationship === 'friends' ? (
                    <span className="px-2.5 py-1 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold shrink-0">
                      Friends
                    </span>
                  ) : u.relationship === 'request_sent' ? (
                    <button
                      onClick={() => handleRespondRequest(u.requestId, 'cancel')}
                      className="px-2.5 py-1 rounded-xl border border-[var(--border)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                    >
                      Request Sent
                    </button>
                  ) : u.relationship === 'request_received' ? (
                    <button
                      onClick={() => handleRespondRequest(u.requestId, 'accept')}
                      className="px-3 py-1 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-semibold shrink-0"
                    >
                      Accept Request
                    </button>
                  ) : (
                    <button
                      onClick={() => handleSendFriendRequest(u.id)}
                      className="px-3 py-1 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-semibold shrink-0"
                    >
                      Add Friend
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Incoming, Outgoing, and Current Friends */}
          <div className="lg:col-span-6 space-y-5">
            {friendsData.incomingRequests.length > 0 && (
              <div className="surface-card rounded-3xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Incoming Requests ({friendsData.incomingRequests.length})
                </h3>
                {friendsData.incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-strong)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={req.user.avatarUrl}
                        alt={req.user.displayName}
                        className="w-8 h-8 rounded-full"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{req.user.displayName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">@{req.user.username}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleRespondRequest(req.id, 'accept')}
                        className="p-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)]"
                        title="Accept"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleRespondRequest(req.id, 'reject')}
                        className="p-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text-muted)]"
                        title="Reject"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="surface-card rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Your Study Friends ({friendsData.friends.length})
              </h3>
              {friendsData.friends.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-4">
                  No friends yet. Search by username to send a request!
                </p>
              ) : (
                friendsData.friends.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)]"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectUserProfile?.(f.id)}
                      className="flex items-center gap-3 min-w-0 text-left"
                    >
                      <img src={f.avatarUrl} alt={f.displayName} className="w-9 h-9 rounded-full" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {f.displayName}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {f.isStudyingNow
                            ? `Studying in ${f.liveLocation}`
                            : `${f.stats?.streak || 0}d streak`}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => {
                          setActiveFriend(f);
                          setSubTab('chat');
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold"
                      >
                        Message
                      </button>
                      {confirmRemoveId === f.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setConfirmRemoveId(null);
                              handleRemoveFriend(f.id);
                            }}
                            className="px-2 py-1 rounded-lg bg-red-500 text-white text-[10px] font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmRemoveId(null)}
                            className="px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)] text-[10px] text-[var(--text-muted)]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmRemoveId(f.id)}
                          title="Remove friend"
                          className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-red-500"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
