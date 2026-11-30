import { useState, useEffect, useCallback, useRef } from 'react';
import { studyApi, enqueueSyncItem, flushSyncQueue, getSyncQueue } from '../services/studyApi';

const DEFAULT_TECHNIQUES = [
  { id: 'tech_classic', name: 'Classic Pomodoro', mode: 'pomodoro', studyMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, cyclesBeforeLongBreak: 4, autoTransition: true, isPreset: true },
  { id: 'tech_deep', name: 'Deep Work', mode: 'pomodoro', studyMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 20, cyclesBeforeLongBreak: 3, autoTransition: true, isPreset: true },
  { id: 'tech_long', name: 'Long Focus', mode: 'pomodoro', studyMinutes: 90, shortBreakMinutes: 15, longBreakMinutes: 30, cyclesBeforeLongBreak: 2, autoTransition: false, isPreset: true },
];

function readCache(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function useStudyStore(userId) {
  const prefix = userId ? `mochi_store_${userId}` : 'mochi_store_guest';

  const [sessions, setSessions] = useState(() => readCache(`${prefix}_sessions`, []));
  const [subjects, setSubjects] = useState(() => readCache(`${prefix}_subjects`, []));
  const [topics, setTopics] = useState(() => readCache(`${prefix}_topics`, []));
  const [techniques, setTechniques] = useState(() => readCache(`${prefix}_techniques`, DEFAULT_TECHNIQUES));
  const [reminders, setReminders] = useState(() => readCache(`${prefix}_reminders`, []));
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [syncQueueCount, setSyncQueueCount] = useState(() => getSyncQueue().length);
  const [syncing, setSyncing] = useState(false);

  const subjectsRef = useRef(subjects);
  const topicsRef = useRef(topics);
  const techniquesRef = useRef(techniques);
  subjectsRef.current = subjects;
  topicsRef.current = topics;
  techniquesRef.current = techniques;

  // Reload cache when user changes
  useEffect(() => {
    const nextSessions = readCache(`${prefix}_sessions`, []);
    const nextSubjects = readCache(`${prefix}_subjects`, []);
    const nextTopics = readCache(`${prefix}_topics`, []);
    const nextTechniques = readCache(`${prefix}_techniques`, DEFAULT_TECHNIQUES);
    const nextReminders = readCache(`${prefix}_reminders`, []);
    subjectsRef.current = nextSubjects;
    topicsRef.current = nextTopics;
    techniquesRef.current = nextTechniques;
    setSessions(nextSessions);
    setSubjects(nextSubjects);
    setTopics(nextTopics);
    setTechniques(nextTechniques);
    setReminders(nextReminders);
  }, [prefix]);

  // Persist locally
  useEffect(() => writeCache(`${prefix}_sessions`, sessions), [prefix, sessions]);
  useEffect(() => writeCache(`${prefix}_subjects`, subjects), [prefix, subjects]);
  useEffect(() => writeCache(`${prefix}_topics`, topics), [prefix, topics]);
  useEffect(() => writeCache(`${prefix}_techniques`, techniques), [prefix, techniques]);
  useEffect(() => writeCache(`${prefix}_reminders`, reminders), [prefix, reminders]);

  const syncNow = useCallback(async () => {
    if (!userId) return;
    setSyncing(true);
    try {
      const res = await flushSyncQueue();
      setSyncQueueCount(res.remaining);
      const [sessRes, acadRes] = await Promise.all([
        studyApi.listSessions(),
        studyApi.getAcademics(),
      ]);
      if (Array.isArray(sessRes.sessions)) {
        // Merge server sessions with any unsynced local sessions
        setSessions((prev) => {
          const serverMap = new Map(sessRes.sessions.map((s) => [s.clientSessionId, s]));
          const unsyncedLocal = prev.filter((s) => !s.id?.startsWith('sess_') && !serverMap.has(s.clientSessionId));
          return [...unsyncedLocal, ...sessRes.sessions].sort(
            (a, b) => new Date(b.startedAt) - new Date(a.startedAt)
          );
        });
      }
      if (res.remaining === 0) {
        if (Array.isArray(acadRes.subjects)) {
          subjectsRef.current = acadRes.subjects;
          setSubjects(acadRes.subjects);
        }
        if (Array.isArray(acadRes.topics)) {
          topicsRef.current = acadRes.topics;
          setTopics(acadRes.topics);
        }
        if (Array.isArray(acadRes.techniques) && acadRes.techniques.length > 0) {
          techniquesRef.current = acadRes.techniques;
          setTechniques(acadRes.techniques);
        }
      }
    } catch {
      // Offline or server unavailable; local cache remains intact
    } finally {
      setSyncing(false);
    }
  }, [userId]);

  useEffect(() => {
    syncNow();
  }, [syncNow]);

  // Listen to browser online/offline events
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncNow();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  const persistAcademics = useCallback(
    async (nextSubjects, nextTopics, nextTechniques) => {
      if (!userId) return;
      const payload = {
        subjects: nextSubjects,
        topics: nextTopics,
        techniques: nextTechniques,
      };
      try {
        await studyApi.saveAcademics(payload);
      } catch {
        enqueueSyncItem({ path: '/api/academics', method: 'PUT', body: payload });
        setSyncQueueCount(getSyncQueue().length);
      }
    },
    [userId]
  );

  const submitSession = useCallback(
    async (sessionPayload) => {
      // Save immediately locally
      const localRecord = {
        ...sessionPayload,
        id: sessionPayload.id || `local_${sessionPayload.clientSessionId}`,
        pendingSync: true,
      };
      setSessions((prev) => [localRecord, ...prev]);

      try {
        const res = await studyApi.syncSession(sessionPayload);
        if (res.session) {
          setSessions((prev) =>
            prev.map((s) =>
              s.clientSessionId === sessionPayload.clientSessionId ? { ...res.session, pendingSync: false } : s
            )
          );
          return res.session;
        }
      } catch {
        const count = enqueueSyncItem({
          path: '/api/sessions/sync',
          method: 'POST',
          body: sessionPayload,
        });
        setSyncQueueCount(count);
      }
      return localRecord;
    },
    []
  );

  const updateSessionBreaks = useCallback(async (sessionId, breaks) => {
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const newBreakSec = breaks.reduce((sum, b) => sum + (b.durationSeconds || 0), 0);
        const gross = s.grossActiveSeconds ?? s.verifiedStudySeconds + s.verifiedBreakSeconds;
        const recalcStudy = Math.max(0, Math.min(s.verifiedStudySeconds, gross - newBreakSec));
        return { ...s, breaks, verifiedBreakSeconds: newBreakSec, verifiedStudySeconds: recalcStudy };
      })
    );
    try {
      if (!sessionId.startsWith('local_')) {
        const res = await studyApi.updateSessionBreaks(sessionId, breaks);
        if (res.session) {
          setSessions((prev) => prev.map((s) => (s.id === sessionId ? res.session : s)));
        }
      }
    } catch {
      const count = enqueueSyncItem({
        path: `/api/sessions/${encodeURIComponent(sessionId)}/breaks`,
        method: 'PATCH',
        body: { breaks },
      });
      setSyncQueueCount(count);
    }
  }, []);

  const updateSessionNotes = useCallback(async (sessionId, updates) => {
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, ...updates } : s)));
    try {
      if (!sessionId.startsWith('local_')) {
        const res = await studyApi.updateSessionNotes(sessionId, updates);
        if (res.session) {
          setSessions((prev) => prev.map((s) => (s.id === sessionId ? res.session : s)));
        }
      }
    } catch {
      const count = enqueueSyncItem({
        path: `/api/sessions/${encodeURIComponent(sessionId)}/notes`,
        method: 'PATCH',
        body: updates,
      });
      setSyncQueueCount(count);
    }
  }, []);

  const addSubject = useCallback(
    (name, color = '#C87D87', weeklyTargetMinutes = 300) => {
      const cleanName = String(name || '').trim();
      if (!cleanName) return null;
      const subj = {
        id: `subj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        color,
        weeklyTargetMinutes: Math.max(15, Math.min(4800, Number(weeklyTargetMinutes) || 300)),
      };
      const next = [...subjectsRef.current, subj];
      subjectsRef.current = next;
      setSubjects(next);
      persistAcademics(next, topicsRef.current, techniquesRef.current);
      return subj;
    },
    [persistAcademics]
  );

  const addTopic = useCallback(
    (subjectId, title, plannedDate = null) => {
      const cleanTitle = String(title || '').trim();
      if (!cleanTitle) return null;
      const topic = {
        id: `top_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subjectId,
        title: cleanTitle,
        status: 'pending',
        carriedForwardCount: 0,
        plannedDate,
        completedAt: null,
      };
      const next = [...topicsRef.current, topic];
      topicsRef.current = next;
      setTopics(next);
      persistAcademics(subjectsRef.current, next, techniquesRef.current);
      return topic;
    },
    [persistAcademics]
  );

  const updateTopicStatus = useCallback(
    (topicId, status, carryForward = false) => {
      const next = topicsRef.current.map((t) => {
        if (t.id !== topicId) return t;
        return {
          ...t,
          status,
          carriedForwardCount: carryForward ? (t.carriedForwardCount || 0) + 1 : t.carriedForwardCount,
          completedAt: status === 'completed' ? new Date().toISOString() : null,
        };
      });
      topicsRef.current = next;
      setTopics(next);
      persistAcademics(subjectsRef.current, next, techniquesRef.current);
    },
    [persistAcademics]
  );

  const saveTechnique = useCallback(
    (tech) => {
      const exists = tech.id && techniquesRef.current.some((t) => t.id === tech.id);
      const savedTech = exists ? tech : { ...tech, id: `tech_${Date.now()}` };
      const next = exists
        ? techniquesRef.current.map((t) => (t.id === tech.id ? savedTech : t))
        : [...techniquesRef.current, savedTech];
      techniquesRef.current = next;
      setTechniques(next);
      persistAcademics(subjectsRef.current, topicsRef.current, next);
      return savedTech;
    },
    [persistAcademics]
  );

  const deleteTechnique = useCallback(
    (techId) => {
      const next = techniquesRef.current.filter((t) => t.id !== techId);
      techniquesRef.current = next;
      setTechniques(next);
      persistAcademics(subjectsRef.current, topicsRef.current, next);
    },
    [persistAcademics]
  );

  return {
    sessions,
    subjects,
    topics,
    techniques,
    reminders,
    setReminders,
    isOnline,
    syncQueueCount,
    syncing,
    syncNow,
    submitSession,
    updateSessionBreaks,
    updateSessionNotes,
    addSubject,
    addTopic,
    updateTopicStatus,
    saveTechnique,
    deleteTechnique,
  };
}
