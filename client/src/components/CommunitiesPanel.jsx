import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Globe,
  Lock,
  Plus,
  Search,
  Users,
  MessageSquare,
  Settings,
  Shield,
  Send,
  Trash2,
  KeyRound,
  Copy,
  Check,
  ArrowLeft,
  LogOut,
  ShieldAlert,
  Crown,
  Smile,
  X,
} from 'lucide-react';
import { studyApi } from '../services/studyApi';
import { JAPANESE_AVATARS } from '../utils/avatars';
import {
  saveLocalCommunityMessage,
  getLocalCommunityMessages,
  deleteLocalCommunityMessage,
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

export default function CommunitiesPanel({ user, realtimeEvent, onSelectUserProfile }) {
  const [communities, setCommunities] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Discovery filters
  const [searchQ, setSearchQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState('popular');
  const [listFilter, setListFilter] = useState('all'); // 'all' | 'joined'

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    description: '',
    category: 'General',
    visibility: 'public',
    avatarId: 'avatar-01',
  });
  const [creating, setCreating] = useState(false);

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [joiningByCode, setJoiningByCode] = useState(false);

  // Selected Community Page
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null); // { community, members, invitations, reports }
  const [detailTab, setDetailTab] = useState('chat'); // 'chat' | 'members' | 'settings'
  const [messages, setMessages] = useState([]);
  const [msgInput, setMsgInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [reportTarget, setReportTarget] = useState(null); // { targetUserId, messageId }
  const [reportReason, setReportReason] = useState('');

  // Edit community form
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const chatEndRef = useRef(null);
  const listSeqRef = useRef(0);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const loadCommunities = useCallback(async () => {
    const seq = ++listSeqRef.current;
    setLoading((prev) => prev && communities.length === 0);
    setErrorMsg('');
    try {
      const res = await studyApi.listCommunities({
        q: searchQ,
        category: categoryFilter === 'All' ? '' : categoryFilter,
        sort: sortBy,
        filter: listFilter,
      });
      if (seq !== listSeqRef.current) return;
      setCommunities(res.communities || []);
      if (Array.isArray(res.categories)) setCategories(res.categories);
    } catch (err) {
      if (seq !== listSeqRef.current) return;
      setErrorMsg(err.message || 'Failed to load communities');
    } finally {
      if (seq === listSeqRef.current) setLoading(false);
    }
  }, [searchQ, categoryFilter, sortBy, listFilter]);

  useEffect(() => {
    loadCommunities();
  }, [loadCommunities]);

  const loadDetail = useCallback(async (id) => {
    if (!id) return;
    setErrorMsg('');
    try {
      const [detRes] = await Promise.all([
        studyApi.getCommunity(id),
        studyApi.getCommunityMessagesById(id),
      ]);
      const localMsgs = await getLocalCommunityMessages(user?.id, id);
      if (selectedIdRef.current !== id) return;
      setDetail(detRes);
      setMessages(localMsgs);
      setEditForm({
        name: detRes.community.name,
        description: detRes.community.description || '',
        category: detRes.community.category || 'General',
        visibility: detRes.community.visibility || 'public',
        avatarId: detRes.community.avatarId || 'avatar-01',
      });
    } catch (err) {
      if (selectedIdRef.current === id) {
        setErrorMsg(err.message || 'Could not open community');
      }
    }
  }, [user?.id]);

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
    } else {
      setDetail(null);
      setMessages([]);
    }
  }, [selectedId, loadDetail]);

  // Realtime SSE updates for active community
  useEffect(() => {
    if (!realtimeEvent || !selectedId) return;
    if (realtimeEvent.type === 'community_message' && realtimeEvent.payload?.communityId === selectedId) {
      setMessages((prev) =>
        prev.some((m) => m.id === realtimeEvent.payload.id) ? prev : [...prev, realtimeEvent.payload]
      );
    } else if (
      realtimeEvent.type === 'community_message_deleted' &&
      realtimeEvent.payload?.communityId === selectedId
    ) {
      setMessages((prev) => prev.filter((m) => m.id !== realtimeEvent.payload.messageId));
    }
  }, [realtimeEvent, selectedId]);

  useEffect(() => {
    if (detailTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, detailTab]);

  const handleCreateCommunity = async (e) => {
    e.preventDefault();
    if (!createForm.name.trim() || creating) return;
    setCreating(true);
    setErrorMsg('');
    try {
      const res = await studyApi.createCommunity(createForm);
      setShowCreate(false);
      setCreateForm({
        name: '',
        description: '',
        category: 'General',
        visibility: 'public',
        avatarId: 'avatar-01',
      });
      await loadCommunities();
      if (res.community?.id) {
        setSelectedId(res.community.id);
        setDetailTab('chat');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to create community');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async (e) => {
    e.preventDefault();
    if (!inviteCodeInput.trim() || joiningByCode) return;
    setJoiningByCode(true);
    setErrorMsg('');
    try {
      const res = await studyApi.joinCommunityByCode(inviteCodeInput.trim());
      setInviteCodeInput('');
      await loadCommunities();
      if (res.community?.id) {
        setSelectedId(res.community.id);
        setDetailTab('chat');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Invalid invite code');
    } finally {
      setJoiningByCode(false);
    }
  };

  const handleJoin = async (id) => {
    setErrorMsg('');
    try {
      await studyApi.joinCommunity(id);
      await loadCommunities();
      if (selectedId === id) await loadDetail(id);
    } catch (err) {
      setErrorMsg(err.message || 'Could not join community');
    }
  };

  const handleLeave = async (id) => {
    setErrorMsg('');
    try {
      await studyApi.leaveCommunity(id);
      await loadCommunities();
      if (selectedId === id) {
        if (detail?.community?.visibility === 'private') setSelectedId(null);
        else await loadDetail(id);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not leave community');
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!selectedId || !msgInput.trim() || sending) return;
    setSending(true);
    setErrorMsg('');
    try {
      const res = await studyApi.sendCommunityMessageTo(selectedId, msgInput.trim());
      await saveLocalCommunityMessage(user?.id, res.message);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setMsgInput('');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (messageId) => {
    if (!selectedId) return;
    try {
      await studyApi.deleteCommunityMessage(selectedId, messageId);
      await deleteLocalCommunityMessage(user?.id, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete message');
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!reportTarget || reportReason.trim().length < 3) return;
    try {
      await studyApi.reportUser({
        targetUserId: reportTarget.targetUserId,
        messageId: reportTarget.messageId,
        communityId: selectedId,
        scope: 'community',
        reason: reportReason.trim(),
      });
      setReportTarget(null);
      setReportReason('');
      if (selectedId) loadDetail(selectedId);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit report');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!selectedId || !editForm || savingEdit) return;
    setSavingEdit(true);
    setErrorMsg('');
    try {
      await studyApi.updateCommunity(selectedId, editForm);
      await Promise.all([loadDetail(selectedId), loadCommunities()]);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update community');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteCommunity = async () => {
    if (!selectedId) return;
    if (!window.confirm('Delete this community permanently? All messages and memberships will be removed.')) {
      return;
    }
    try {
      await studyApi.deleteCommunity(selectedId);
      setSelectedId(null);
      await loadCommunities();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete community');
    }
  };

  const handleGenerateInvite = async () => {
    if (!selectedId) return;
    try {
      await studyApi.createCommunityInvite(selectedId);
      await loadDetail(selectedId);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to generate invite');
    }
  };

  const handleRevokeInvite = async (inviteId) => {
    if (!selectedId) return;
    try {
      await studyApi.revokeCommunityInvite(selectedId, inviteId);
      await loadDetail(selectedId);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to revoke invite');
    }
  };

  const handleRoleChange = async (targetUserId, role) => {
    if (!selectedId) return;
    if (role === 'owner' && !window.confirm('Transfer community ownership to this member?')) return;
    try {
      await studyApi.updateCommunityMemberRole(selectedId, targetUserId, role);
      await Promise.all([loadDetail(selectedId), loadCommunities()]);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update role');
    }
  };

  const handleRemoveMember = async (targetUserId) => {
    if (!selectedId) return;
    try {
      await studyApi.removeCommunityMember(selectedId, targetUserId);
      await Promise.all([loadDetail(selectedId), loadCommunities()]);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to remove member');
    }
  };

  const handleResolveReport = async (reportId, deleteMessage) => {
    if (!selectedId) return;
    try {
      await studyApi.resolveCommunityReport(selectedId, reportId, {
        status: 'resolved',
        deleteMessage,
      });
      await loadDetail(selectedId);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to resolve report');
    }
  };

  // ==================== COMMUNITY DETAIL PAGE ====================
  if (selectedId && detail?.community) {
    const comm = detail.community;
    const myRole = comm.myRole;
    const isOwner = myRole === 'owner';
    const isAdminOrOwner = myRole === 'owner' || myRole === 'admin';
    const isModOrAbove = isAdminOrOwner || myRole === 'moderator';

    return (
      <div className="space-y-4">
        {errorMsg && (
          <div className="px-4 py-2.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-500 font-medium flex items-center justify-between">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg('')}><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {/* Community Header */}
        <div className="surface-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              onClick={() => setSelectedId(null)}
              className="p-2 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              title="Back to Communities"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <img
              src={comm.avatarUrl}
              alt={comm.name}
              className="w-12 h-12 rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-[var(--text-primary)] truncate">{comm.name}</h2>
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)]">
                  {comm.visibility === 'private' ? <Lock className="w-2.5 h-2.5" /> : <Globe className="w-2.5 h-2.5" />}
                  {comm.visibility}
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                  {comm.category}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] truncate max-w-xl mt-0.5">
                {comm.description || 'No description provided.'}
              </p>
              <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                {comm.memberCount} {comm.memberCount === 1 ? 'member' : 'members'} • Owner:{' '}
                <span className="font-semibold">@{comm.owner?.username || 'unknown'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!comm.isMember ? (
              <button
                onClick={() => handleJoin(comm.id)}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
              >
                Join Community
              </button>
            ) : !isOwner ? (
              <button
                onClick={() => handleLeave(comm.id)}
                className="px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold text-red-500 flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Leave
              </button>
            ) : null}
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] w-fit">
          <button
            onClick={() => setDetailTab('chat')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
              detailTab === 'chat' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" /> Chat
          </button>
          <button
            onClick={() => setDetailTab('members')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
              detailTab === 'members' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Members ({detail.members?.length || 0})
          </button>
          {isModOrAbove && (
            <button
              onClick={() => setDetailTab('settings')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                detailTab === 'settings' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Settings className="w-3.5 h-3.5" /> {isAdminOrOwner ? 'Manage & Moderation' : 'Moderation'}
            </button>
          )}
        </div>

        {/* CHAT TAB */}
        {detailTab === 'chat' && (
          <div className="surface-card rounded-3xl flex flex-col h-[520px] overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)] text-center">
                  No messages in {comm.name} yet. Start the study conversation!
                </div>
              ) : (
                messages.map((m) => {
                  const isSelf = m.userId === user.id;
                  const canDelete = isSelf || isModOrAbove;
                  return (
                    <div key={m.id} className="flex items-start gap-2.5 group">
                      <img
                        src={m.author?.avatarUrl}
                        alt={m.author?.displayName}
                        onClick={() => onSelectUserProfile?.(m.userId)}
                        className="w-8 h-8 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onSelectUserProfile?.(m.userId)}
                            className="text-xs font-bold text-[var(--text-primary)] hover:underline"
                          >
                            {m.author?.displayName}
                          </button>
                          {m.authorRole && m.authorRole !== 'member' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold capitalize">
                              {m.authorRole}
                            </span>
                          )}
                          {m.author?.isStudyingNow && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-semibold">
                              Studying
                            </span>
                          )}
                          <span className="text-[10px] text-[var(--text-muted)]">{formatTime(m.createdAt)}</span>
                          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1.5 ml-auto transition">
                            {!isSelf && (
                              <button
                                onClick={() => setReportTarget({ targetUserId: m.userId, messageId: m.id })}
                                title="Report message"
                                className="text-[10px] text-[var(--text-muted)] hover:text-red-500"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                onClick={() => handleDeleteMessage(m.id)}
                                title="Delete message"
                                className="text-[10px] text-[var(--text-muted)] hover:text-red-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 break-words">{m.body}</p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {reportTarget && (
              <form
                onSubmit={handleSubmitReport}
                className="px-4 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border)] flex items-center gap-2"
              >
                <input
                  type="text"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Reason for reporting this message..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] text-xs"
                  required
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-semibold"
                >
                  Report
                </button>
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="px-2 py-1.5 text-xs text-[var(--text-muted)]"
                >
                  Cancel
                </button>
              </form>
            )}

            <div className="p-3 border-t border-[var(--border)] space-y-2">
              {!comm.isMember ? (
                <div className="text-center text-xs text-[var(--text-muted)] py-2">
                  Join this community to post messages.
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    <Smile className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setMsgInput((prev) => prev + em)}
                        className="px-1.5 py-0.5 rounded-lg hover:bg-[var(--bg-subtle)] text-xs"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={msgInput}
                      onChange={(e) => setMsgInput(e.target.value)}
                      placeholder={`Message #${comm.name}...`}
                      maxLength={1000}
                      className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                    />
                    <button
                      type="submit"
                      disabled={sending || !msgInput.trim()}
                      className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" /> Post
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {/* MEMBERS TAB */}
        {detailTab === 'members' && (
          <div className="surface-card rounded-3xl p-5 space-y-3">
            <div className="divide-y divide-[var(--border)]">
              {(detail.members || []).map((m) => (
                <div key={m.userId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div
                    onClick={() => onSelectUserProfile?.(m.userId)}
                    className="flex items-center gap-3 cursor-pointer"
                  >
                    <img
                      src={m.avatarUrl}
                      alt={m.displayName}
                      className="w-9 h-9 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)]"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[var(--text-primary)]">{m.displayName}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-semibold capitalize inline-flex items-center gap-1">
                          {m.role === 'owner' && <Crown className="w-2.5 h-2.5" />}
                          {m.role}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        @{m.username}
                        {m.isStudyingNow ? ` • Studying in ${m.liveLocation}` : ''}
                      </div>
                    </div>
                  </div>

                  {m.userId !== user.id && (
                    <div className="flex items-center gap-2">
                      {isOwner && (
                        <select
                          value={m.role}
                          onChange={(e) => handleRoleChange(m.userId, e.target.value)}
                          className="px-2.5 py-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                        >
                          <option value="member">Member</option>
                          <option value="moderator">Moderator</option>
                          <option value="admin">Admin</option>
                          <option value="owner">Transfer Owner</option>
                        </select>
                      )}
                      {isModOrAbove && m.role !== 'owner' && !(myRole === 'moderator' && m.role === 'admin') && (
                        <button
                          onClick={() => handleRemoveMember(m.userId)}
                          className="px-2.5 py-1 rounded-xl bg-red-500/10 text-red-500 text-xs font-semibold hover:bg-red-500/20"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SETTINGS & MODERATION TAB */}
        {detailTab === 'settings' && isModOrAbove && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {isAdminOrOwner && editForm && (
              <form onSubmit={handleSaveEdit} className="surface-card rounded-3xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">Community Settings</h3>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Community Avatar</label>
                  <div className="grid grid-cols-5 gap-2">
                    {JAPANESE_AVATARS.map((av) => (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setEditForm({ ...editForm, avatarId: av.id })}
                        className={`p-1 rounded-xl border flex items-center justify-center ${
                          editForm.avatarId === av.id
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <img src={av.url} alt={av.name} className="w-8 h-8 rounded-full" />
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Name</label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">Category</label>
                    <select
                      value={editForm.category}
                      onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                    >
                      {categories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">Visibility</label>
                    <select
                      value={editForm.visibility}
                      onChange={(e) => setEditForm({ ...editForm, visibility: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                    >
                      <option value="public">Public</option>
                      <option value="private">Private</option>
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2">
                  {isOwner ? (
                    <button
                      type="button"
                      onClick={handleDeleteCommunity}
                      className="text-xs font-semibold text-red-500 hover:underline flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Community
                    </button>
                  ) : <span />}
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                  >
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-6">
              {isAdminOrOwner && (
                <div className="surface-card rounded-3xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-[var(--accent)]" /> Invite Codes
                    </h3>
                    <button
                      onClick={handleGenerateInvite}
                      className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> New Code
                    </button>
                  </div>
                  {(detail.invitations || []).length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">No active invite codes.</p>
                  ) : (
                    <div className="space-y-2">
                      {detail.invitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                        >
                          <div>
                            <span className="font-mono-timer font-bold text-[var(--text-primary)]">{inv.code}</span>
                            <span className="text-[11px] text-[var(--text-muted)] ml-2">
                              {inv.usesCount} uses
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                navigator.clipboard?.writeText(inv.code);
                                setCopiedCode(inv.id);
                                setTimeout(() => setCopiedCode(''), 1500);
                              }}
                              className="p-1 text-[var(--text-secondary)] hover:text-[var(--accent)]"
                              title="Copy code"
                            >
                              {copiedCode === inv.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="text-[11px] text-red-500 hover:underline"
                            >
                              Revoke
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="surface-card rounded-3xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[var(--accent)]" /> Moderation Reports
                </h3>
                {(detail.reports || []).length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No reports in this community.</p>
                ) : (
                  <div className="space-y-2">
                    {detail.reports.map((r) => (
                      <div
                        key={r.id}
                        className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[var(--text-primary)]">{r.reason}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border)] capitalize">
                            {r.status}
                          </span>
                        </div>
                        {r.status === 'open' && (
                          <div className="flex items-center gap-2">
                            {r.messageId && (
                              <button
                                onClick={() => handleResolveReport(r.id, true)}
                                className="px-2.5 py-1 rounded-lg bg-red-500 text-white text-[11px] font-semibold"
                              >
                                Delete Message &amp; Resolve
                              </button>
                            )}
                            <button
                              onClick={() => handleResolveReport(r.id, false)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)] text-[11px] font-semibold"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== DISCOVERY & LIST VIEW ====================
  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-500 font-medium flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Top Action Bar */}
      <div className="surface-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Study Communities</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Create your own study room, discover public groups, or join a private circle via invite code.
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Create Community
          </button>
        </div>

        {/* Search, Category, Sort, Filter, Invite Code */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search communities..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="md:col-span-3 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
          >
            <option value="All">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <div className="md:col-span-2 flex p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold">
            <button
              onClick={() => setSortBy('popular')}
              className={`flex-1 py-1 rounded-lg ${sortBy === 'popular' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-secondary)]'}`}
            >
              Popular
            </button>
            <button
              onClick={() => setSortBy('recent')}
              className={`flex-1 py-1 rounded-lg ${sortBy === 'recent' ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--text-secondary)]'}`}
            >
              Recent
            </button>
          </div>

          <div className="md:col-span-3 flex p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold">
            <button
              onClick={() => setListFilter('all')}
              className={`flex-1 py-1 rounded-lg ${listFilter === 'all' ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-muted)]'}`}
            >
              Discover
            </button>
            <button
              onClick={() => setListFilter('joined')}
              className={`flex-1 py-1 rounded-lg ${listFilter === 'joined' ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-muted)]'}`}
            >
              Joined
            </button>
          </div>
        </div>

        {/* Join by Invite Code */}
        <form onSubmit={handleJoinByCode} className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
          <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
          <input
            type="text"
            value={inviteCodeInput}
            onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
            placeholder="Have a private invite code? Enter code..."
            className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-mono-timer uppercase"
          />
          <button
            type="submit"
            disabled={joiningByCode || !inviteCodeInput.trim()}
            className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--accent)] disabled:opacity-50"
          >
            {joiningByCode ? 'Joining...' : 'Join with Code'}
          </button>
        </form>
      </div>

      {/* Communities Grid */}
      {loading ? (
        <div className="surface-card rounded-3xl p-10 text-center text-xs text-[var(--text-muted)]">
          Loading communities...
        </div>
      ) : communities.length === 0 ? (
        <div className="surface-card rounded-3xl p-10 text-center space-y-3">
          <p className="text-xs text-[var(--text-secondary)]">
            {listFilter === 'joined'
              ? 'You have not joined any communities yet.'
              : 'No communities match your search yet. Create the first one!'}
          </p>
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Create Community
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {communities.map((c) => (
            <div key={c.id} className="surface-card rounded-3xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start gap-3">
                  <img
                    src={c.avatarUrl}
                    alt={c.name}
                    className="w-11 h-11 rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">{c.name}</h3>
                      {c.visibility === 'private' ? (
                        <Lock className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                      ) : (
                        <Globe className="w-3 h-3 text-[var(--accent)] shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {c.category} • {c.memberCount} {c.memberCount === 1 ? 'member' : 'members'}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                  {c.description || 'A focused study community.'}
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <span className="text-[11px] text-[var(--text-muted)]">
                  by @{c.owner?.username || 'student'}
                </span>
                <div className="flex items-center gap-2">
                  {c.isMember ? (
                    <button
                      onClick={() => {
                        setSelectedId(c.id);
                        setDetailTab('chat');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                    >
                      Open
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => {
                          setSelectedId(c.id);
                          setDetailTab('chat');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-semibold text-[var(--text-secondary)]"
                      >
                        View
                      </button>
                      <button
                        onClick={() => handleJoin(c.id)}
                        className="px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                      >
                        Join
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* CREATE COMMUNITY MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
          <form
            onSubmit={handleCreateCommunity}
            className="surface-elevated rounded-3xl w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[var(--text-primary)]">Create Study Community</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1.5 rounded-xl hover:bg-[var(--bg-subtle)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5">Community Avatar</label>
              <div className="grid grid-cols-5 gap-2">
                {JAPANESE_AVATARS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setCreateForm({ ...createForm, avatarId: av.id })}
                    className={`p-1.5 rounded-xl border flex items-center justify-center ${
                      createForm.avatarId === av.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border)] bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <img src={av.url} alt={av.name} className="w-9 h-9 rounded-full" />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Community Name</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                placeholder="e.g. Late Night Algorithms Club"
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Description</label>
              <textarea
                rows={2}
                maxLength={500}
                value={createForm.description}
                onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                placeholder="What will members study together?"
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Category</label>
                <select
                  value={createForm.category}
                  onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                >
                  {(categories.length > 0 ? categories : ['General']).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Visibility</label>
                <select
                  value={createForm.visibility}
                  onChange={(e) => setCreateForm({ ...createForm, visibility: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-xs"
                >
                  <option value="public">Public (Discoverable)</option>
                  <option value="private">Private (Invite Code)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create Community'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
