import React, { useState, useEffect, useCallback } from 'react';
import { useTheme } from './hooks/useTheme';
import { useStudyAuth } from './hooks/useStudyAuth';
import { useStudyStore } from './hooks/useStudyStore';
import { useStudyTimer } from './hooks/useStudyTimer';
import { useStudyPiP } from './hooks/useStudyPiP';
import { usePwaStatus } from './hooks/usePwaStatus';
import { studyApi, getAuthToken } from './services/studyApi';
import { soundEngine } from './utils/audioEngine';
import { computeLocalStreak } from './utils/time';
import {
  saveLocalPrivateMessage,
  saveLocalCommunityMessage,
  deleteLocalCommunityMessage,
  getLocalConversationSummaries,
} from './utils/chatIndexedDb';
import { connectSupabaseRealtime } from './utils/realtimeClient';

import SakuraPetals from './components/SakuraPetals';
import AuthScreen, { OnboardingModal } from './components/AuthScreen';
import NavShell from './components/NavShell';
import HomeView from './components/HomeView';
import StudyLibraryView from './components/StudyLibraryView';
import SocialHubView from './components/SocialHubView';
import ProgressView from './components/ProgressView';
import LeaderboardView from './components/LeaderboardView';
import ProfileView from './components/ProfileView';
import SessionReportModal from './components/SessionReportModal';
import StudyPiPWindow from './components/StudyPiPWindow';
import UserCompareModal from './components/UserCompareModal';

export default function App() {
  const { theme, setTheme, toggleTheme } = useTheme('sakura');
  const auth = useStudyAuth();
  const store = useStudyStore(auth.user?.id);

  const [activeTab, setActiveTabState] = useState(() => {
    try {
      const saved = sessionStorage.getItem('mochi_active_tab');
      return ['home', 'study', 'progress', 'leaderboard', 'social', 'profile'].includes(saved) ? saved : 'home';
    } catch {
      return 'home';
    }
  });
  const setActiveTab = useCallback((tab) => {
    setActiveTabState(tab);
    try {
      sessionStorage.setItem('mochi_active_tab', tab);
    } catch {}
  }, []);
  const [presence, setPresence] = useState({ totalStudying: 0, friendsStudying: [], peers: [] });
  const [reportSession, setReportSession] = useState(null);

  // Sound state
  const [trackStates, setTrackStates] = useState(() => {
    try {
      const saved = localStorage.getItem('mochi_sound_tracks');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [masterVolume, setMasterVolume] = useState(0.65);
  const [soundPlaying, setSoundPlaying] = useState(false);

  const refreshPresence = useCallback(async () => {
    try {
      const res = await studyApi.getPresence();
      setPresence(res);
    } catch {}
  }, []);

  const handlePresenceChange = useCallback(
    async (payload) => {
      if (!auth.user) return;
      try {
        await studyApi.updatePresence(payload);
        refreshPresence();
      } catch {}
    },
    [auth.user, refreshPresence]
  );

  const timer = useStudyTimer({ onPresenceChange: handlePresenceChange });
  const pip = useStudyPiP({ theme });
  const pwa = usePwaStatus();
  const [realtimeEvent, setRealtimeEvent] = useState(null);
  const [socialBadge, setSocialBadge] = useState(0);
  const [compareProfile, setCompareProfile] = useState(null);

  // Sync user's preferred theme, sound volume, and default timer mode when logged in
  useEffect(() => {
    if (auth.user?.theme && (auth.user.theme === 'sakura' || auth.user.theme === 'crimson')) {
      setTheme(auth.user.theme);
    }
    if (typeof auth.user?.soundMasterVolume === 'number') {
      setMasterVolume(auth.user.soundMasterVolume);
      soundEngine.setMasterVolume(auth.user.soundMasterVolume);
    }
    if (auth.user?.defaultTimerMode && timer.state.status === 'idle') {
      timer.setConfig({ mode: auth.user.defaultTimerMode });
    }
    if (auth.user?.id) {
      getLocalConversationSummaries(auth.user.id)
        .then((summaries) => {
          let total = 0;
          for (const entry of summaries.values()) total += entry.unreadCount || 0;
          setSocialBadge(total);
        })
        .catch(() => {});
    } else {
      setSocialBadge(0);
    }
  }, [auth.user?.id]);

  // Keep live study presence alive via 2-minute heartbeat while studying
  useEffect(() => {
    if (!auth.user || timer.state.status === 'idle') return;
    const hb = setInterval(() => {
      handlePresenceChange({
        isStudying: true,
        isOnBreak: timer.state.status === 'break' || timer.state.status === 'break_paused' || timer.state.status === 'paused',
        location: timer.state.location,
        customLocation: timer.state.customLocation,
        subjectName: timer.state.subjectName,
        mode: timer.state.mode,
        startedAt: timer.state.startedAt,
      });
    }, 120000);
    return () => clearInterval(hb);
  }, [auth.user, timer.state.status, timer.state.location, timer.state.customLocation, timer.state.subjectName, timer.state.mode, timer.state.startedAt, handlePresenceChange]);

  // Realtime presence & chat subscription (Supabase Realtime WebSocket in cloud, SSE fallback locally)
  useEffect(() => {
    if (!auth.user) return;
    refreshPresence();
    const pollId = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        refreshPresence();
      }
    }, 20000);

    let es = null;
    let chatEs = null;
    let closeSupabaseWs = null;
    let cancelled = false;

    const handleIncomingChatEvent = async (eventName, payload) => {
      if (!payload) return;
      if (eventName === 'private_message') {
        await saveLocalPrivateMessage(auth.user?.id, payload);
        setRealtimeEvent({ type: 'private_message', payload });
        if (payload.senderId !== auth.user?.id) {
          setSocialBadge((c) => c + 1);
        }
      } else if (eventName === 'community_message') {
        await saveLocalCommunityMessage(auth.user?.id, payload);
        setRealtimeEvent({ type: 'community_message', payload });
      } else if (eventName === 'community_message_deleted') {
        await deleteLocalCommunityMessage(auth.user?.id, payload.messageId);
        setRealtimeEvent({ type: 'community_message_deleted', payload });
      }
    };

    studyApi
      .getAuthConfig()
      .then((cfg) => {
        if (cancelled) return;
        if (cfg?.realtime?.url && cfg?.realtime?.anonKey) {
          closeSupabaseWs = connectSupabaseRealtime({
            url: cfg.realtime.url,
            anonKey: cfg.realtime.anonKey,
            userId: auth.user.id,
            onEvent: handleIncomingChatEvent,
          });
        }
      })
      .catch(() => {});

    const safeParse = (raw) => {
      try {
        return JSON.parse(raw || '{}');
      } catch {
        return {};
      }
    };

    if (typeof EventSource !== 'undefined') {
      try {
        es = new EventSource('/api/social/presence/stream');
        es.addEventListener('presence', () => {
          refreshPresence();
        });
        es.addEventListener('social', (e) => {
          setRealtimeEvent({ type: 'social', payload: safeParse(e.data) });
          refreshPresence();
        });
      } catch {}

      const token = getAuthToken();
      if (token) {
        try {
          chatEs = new EventSource(`/api/chat/stream?token=${encodeURIComponent(token)}`);
          chatEs.addEventListener('private_message', (e) => {
            handleIncomingChatEvent('private_message', safeParse(e.data));
          });
          chatEs.addEventListener('community_message', (e) => {
            handleIncomingChatEvent('community_message', safeParse(e.data));
          });
          chatEs.addEventListener('community_message_deleted', (e) => {
            handleIncomingChatEvent('community_message_deleted', safeParse(e.data));
          });
        } catch {}
      }
    }

    return () => {
      cancelled = true;
      clearInterval(pollId);
      if (closeSupabaseWs) closeSupabaseWs();
      if (es) es.close();
      if (chatEs) chatEs.close();
    };
  }, [auth.user, refreshPresence]);

  // Persist sound track preferences
  useEffect(() => {
    try {
      localStorage.setItem('mochi_sound_tracks', JSON.stringify(trackStates));
    } catch {}
  }, [trackStates]);

  const handleToggleTrack = useCallback(
    (id) => {
      const curr = trackStates[id] || { active: false, volume: 0.7 };
      const nextActive = !curr.active;
      soundEngine.setTrack(id, nextActive, curr.volume);
      const next = { ...trackStates, [id]: { ...curr, active: nextActive } };
      setTrackStates(next);
      setSoundPlaying(Object.values(next).some((t) => t.active));
    },
    [trackStates]
  );

  const handleTrackVolume = useCallback((id, volume) => {
    soundEngine.setTrackVolume(id, volume);
    setTrackStates((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { active: true }), volume },
    }));
  }, []);

  const handleMasterVolume = useCallback((vol) => {
    setMasterVolume(vol);
    soundEngine.setMasterVolume(vol);
  }, []);

  const handleTogglePlayAll = useCallback(() => {
    if (soundPlaying) {
      soundEngine.pauseAll();
      setSoundPlaying(false);
    } else {
      const anyActive = Object.values(trackStates).some((t) => t.active);
      if (!anyActive) return;
      soundEngine.resumeAll(trackStates);
      setSoundPlaying(true);
    }
  }, [soundPlaying, trackStates]);

  const handleFinishSession = useCallback(async () => {
    const payload = timer.finishSession();
    if (!payload) return;
    try {
      const saved = await store.submitSession(payload);
      setReportSession(saved);
      auth.refreshMe();
    } catch {}
  }, [timer, store, auth]);

  const handleSaveReport = useCallback(
    async ({
      session,
      subjectId,
      subjectName,
      notes,
      breaks,
      coveredTopicIds,
      carryForwardTopicIds,
      topicsCovered,
      topicsRemaining,
      tasksCompleted,
      extraRemaining,
    }) => {
      try {
        const sessionId = session.id;
        if (sessionId) {
          await store.updateSessionBreaks(sessionId, breaks);
          await store.updateSessionNotes(sessionId, {
            subjectId,
            subjectName,
            topicsCovered,
            topicsRemaining,
            tasksCompleted,
            notes,
          });
        }

        // Update topic statuses & carry unfinished topics forward
        for (const id of coveredTopicIds) {
          store.updateTopicStatus(id, 'completed', false);
        }
        for (const id of carryForwardTopicIds) {
          store.updateTopicStatus(id, 'in_progress', true);
        }
        if (Array.isArray(extraRemaining) && subjectId) {
          for (const title of extraRemaining) {
            const created = store.addTopic(subjectId, title);
            if (created) store.updateTopicStatus(created.id, 'in_progress', true);
          }
        }
      } finally {
        setReportSession(null);
        auth.refreshMe();
      }
    },
    [store, auth]
  );

  const streak = Math.max(computeLocalStreak(store.sessions), auth.user?.stats?.streak || 0);

  if (auth.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-muted)]">
        <SakuraPetals theme={theme} />
        <span className="relative z-10">Loading your study space...</span>
      </div>
    );
  }

  if (!auth.user) {
    return (
      <>
        <SakuraPetals theme={theme} />
        <AuthScreen auth={auth} theme={theme} onToggleTheme={toggleTheme} />
      </>
    );
  }

  if (auth.user.onboardingCompleted === false) {
    return (
      <>
        <SakuraPetals theme={theme} />
        <OnboardingModal
          user={auth.user}
          onComplete={auth.completeOnboarding}
          onLogout={auth.logout}
        />
      </>
    );
  }

  return (
    <>
      <SakuraPetals theme={theme} intense={activeTab === 'study'} />

      <NavShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={auth.user}
        theme={theme}
        onToggleTheme={toggleTheme}
        timerState={timer.state}
        elapsedStudySeconds={timer.elapsedStudySeconds}
        isOnline={store.isOnline}
        syncQueueCount={store.syncQueueCount}
        syncing={store.syncing}
        onSyncNow={store.syncNow}
        soundPlaying={soundPlaying}
        onToggleSound={handleTogglePlayAll}
        pipMode={pip.pipMode}
        onOpenPiP={pip.openPiP}
        socialBadge={socialBadge}
        pwa={pwa}
      >
        {activeTab === 'home' && (
          <HomeView
            user={auth.user}
            sessions={store.sessions}
            subjects={store.subjects}
            topics={store.topics}
            streak={streak}
            presence={presence}
            onGoToStudy={() => setActiveTab('study')}
            onGoToProgress={() => setActiveTab('progress')}
            onToggleTopic={(id, status) => store.updateTopicStatus(id, status)}
          />
        )}

        {activeTab === 'study' && (
          <StudyLibraryView
            timer={timer}
            subjects={store.subjects}
            topics={store.topics}
            techniques={store.techniques}
            streak={streak}
            presence={presence}
            onFinishSession={handleFinishSession}
            onAddTopic={store.addTopic}
            onSaveTechnique={store.saveTechnique}
            pip={pip}
            soundProps={{
              trackStates,
              masterVolume,
              isPlaying: soundPlaying,
              onToggleTrack: handleToggleTrack,
              onTrackVolume: handleTrackVolume,
              onMasterVolume: handleMasterVolume,
              onTogglePlayAll: handleTogglePlayAll,
            }}
          />
        )}

        {activeTab === 'social' && (
          <SocialHubView
            user={auth.user}
            realtimeEvent={realtimeEvent}
            onClearUnread={(count = 0) => setSocialBadge(count)}
            onSelectUserProfile={async (uid) => {
              try {
                const res = await studyApi.getPublicUser(uid);
                setCompareProfile(res.profile);
              } catch {}
            }}
          />
        )}

        {activeTab === 'progress' && (
          <ProgressView
            user={auth.user}
            sessions={store.sessions}
            subjects={store.subjects}
            topics={store.topics}
            streak={streak}
            reminders={store.reminders}
            onSetReminders={store.setReminders}
            onAddSubject={store.addSubject}
            onAddTopic={store.addTopic}
            onUpdateTopicStatus={store.updateTopicStatus}
            onUpdateProfile={auth.updateProfile}
            onInspectSession={(s) => setReportSession(s)}
          />
        )}

        {activeTab === 'leaderboard' && <LeaderboardView user={auth.user} />}

        {activeTab === 'profile' && (
          <ProfileView
            user={auth.user}
            sessions={store.sessions}
            streak={streak}
            theme={theme}
            onSetTheme={setTheme}
            techniques={store.techniques}
            onSaveTechnique={store.saveTechnique}
            onDeleteTechnique={store.deleteTechnique}
            onUpdateProfile={auth.updateProfile}
            onLogout={auth.logout}
            onDeleteAccount={auth.deleteAccount}
            masterVolume={masterVolume}
            onMasterVolume={handleMasterVolume}
          />
        )}
      </NavShell>

      <StudyPiPWindow
        pipMode={pip.pipMode}
        isCompact={pip.isCompact}
        pipContainer={pip.pipContainer}
        timer={timer}
        presence={presence}
        soundPlaying={soundPlaying}
        onToggleSound={handleTogglePlayAll}
        onFinishSession={handleFinishSession}
        onToggleCompact={pip.toggleCompact}
        onExpandToMain={() => pip.expandToMainApp(() => setActiveTab('study'))}
        onClosePiP={pip.closePiP}
      />

      <UserCompareModal
        targetProfile={compareProfile}
        selfUser={auth.user}
        onToggleFriend={async (target) => {
          try {
            if (target.relationship === 'friends') {
              await studyApi.removeFriend(target.id);
              setCompareProfile((p) => (p ? { ...p, isFriend: false, relationship: 'none' } : p));
            } else if (target.relationship === 'request_sent' && target.requestId) {
              await studyApi.respondFriendRequest(target.requestId, 'cancel');
              setCompareProfile((p) => (p ? { ...p, relationship: 'none', requestId: null } : p));
            } else if (target.relationship === 'request_received' && target.requestId) {
              await studyApi.respondFriendRequest(target.requestId, 'accept');
              setCompareProfile((p) => (p ? { ...p, isFriend: true, relationship: 'friends' } : p));
            } else {
              const res = await studyApi.sendFriendRequest(target.id);
              setCompareProfile((p) =>
                p ? { ...p, relationship: 'request_sent', requestId: res.request?.id } : p
              );
            }
          } catch {}
        }}
        onClose={() => setCompareProfile(null)}
      />

      {reportSession && (
        <SessionReportModal
          key={reportSession.id || reportSession.clientSessionId}
          session={reportSession}
          subjects={store.subjects}
          topics={store.topics}
          onSaveReport={handleSaveReport}
          onClose={() => setReportSession(null)}
        />
      )}
    </>
  );
}
