import express from 'express';
import crypto from 'crypto';
import { studyDb, validateAndComputeSession, computeUserStats } from '../services/studyDb.js';
import { requireAuth } from '../middleware/auth.js';
import { broadcastPresenceUpdate } from './social.js';
import { cloudStore } from '../services/cloudStore.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    if (cloudStore.isEnabled()) {
      const sessions = await cloudStore.listUserSessions(req.user.userId);
      return res.json({ sessions });
    }
    const db = studyDb.read();
    const userSessions = db.sessions
      .filter((s) => s.userId === req.user.userId)
      .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
    res.json({ sessions: userSessions });
  } catch (err) {
    next(err);
  }
});

router.post('/sync', requireAuth, async (req, res, next) => {
  try {
    const payload = req.body || {};
    const clientSessionId = String(payload.clientSessionId || '').trim();
    if (!clientSessionId) {
      return res.status(400).json({ error: 'clientSessionId is required for idempotent sync' });
    }

    if (cloudStore.isEnabled()) {
      const existing = await cloudStore.findSessionByClientId(req.user.userId, clientSessionId);
      if (existing) {
        const allUserSessions = await cloudStore.listUserSessions(req.user.userId);
        return res.json({
          session: existing,
          deduplicated: true,
          stats: computeUserStats(req.user.userId, allUserSessions),
        });
      }

      let verified;
      try {
        verified = validateAndComputeSession(payload);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }

      const record = {
        id: `sess_${crypto.randomUUID().slice(0, 10)}`,
        clientSessionId,
        userId: req.user.userId,
        subjectId: payload.subjectId || null,
        subjectName: String(payload.subjectName || 'General Study').slice(0, 80),
        mode: ['stopwatch', 'countdown', 'pomodoro'].includes(payload.mode) ? payload.mode : 'pomodoro',
        techniqueName: String(payload.techniqueName || 'Classic Pomodoro').slice(0, 80),
        location: String(payload.location || 'Library').slice(0, 80),
        startedAt: verified.startedAt,
        endedAt: verified.endedAt,
        grossActiveSeconds: verified.grossActiveSeconds,
        initialVerifiedStudySeconds: verified.verifiedStudySeconds,
        verifiedStudySeconds: verified.verifiedStudySeconds,
        verifiedBreakSeconds: verified.verifiedBreakSeconds,
        breaks: verified.breaks,
        completedCycles: Math.max(0, Math.min(50, Number(payload.completedCycles) || 0)),
        topicsCovered: Array.isArray(payload.topicsCovered) ? payload.topicsCovered : [],
        topicsRemaining: Array.isArray(payload.topicsRemaining) ? payload.topicsRemaining : [],
        tasksCompleted: Array.isArray(payload.tasksCompleted) ? payload.tasksCompleted : [],
        notes: String(payload.notes || '').slice(0, 4000),
        isDemoSeed: false,
        createdAt: new Date().toISOString(),
      };

      await cloudStore.insertSession(record);
      broadcastPresenceUpdate();
      const allUserSessions = await cloudStore.listUserSessions(req.user.userId);
      return res.status(201).json({
        session: record,
        deduplicated: false,
        stats: computeUserStats(req.user.userId, allUserSessions),
      });
    }

    const db = studyDb.read();

  // Duplicate session prevention
  const existing = db.sessions.find(
    (s) => s.userId === req.user.userId && s.clientSessionId === clientSessionId
  );
  if (existing) {
    return res.json({
      session: existing,
      deduplicated: true,
      stats: computeUserStats(req.user.userId, db.sessions),
    });
  }

  let verified;
  try {
    verified = validateAndComputeSession(payload);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const record = {
    id: `sess_${crypto.randomUUID().slice(0, 10)}`,
    clientSessionId,
    userId: req.user.userId,
    subjectId: payload.subjectId || null,
    subjectName: String(payload.subjectName || 'General Study').slice(0, 80),
    mode: ['stopwatch', 'countdown', 'pomodoro'].includes(payload.mode) ? payload.mode : 'pomodoro',
    techniqueName: String(payload.techniqueName || 'Classic Pomodoro').slice(0, 80),
    location: String(payload.location || 'Library').slice(0, 80),
    startedAt: verified.startedAt,
    endedAt: verified.endedAt,
    grossActiveSeconds: verified.grossActiveSeconds,
    initialVerifiedStudySeconds: verified.verifiedStudySeconds,
    verifiedStudySeconds: verified.verifiedStudySeconds,
    verifiedBreakSeconds: verified.verifiedBreakSeconds,
    breaks: verified.breaks,
    completedCycles: Math.max(0, Math.min(50, Number(payload.completedCycles) || 0)),
    topicsCovered: Array.isArray(payload.topicsCovered) ? payload.topicsCovered : [],
    topicsRemaining: Array.isArray(payload.topicsRemaining) ? payload.topicsRemaining : [],
    tasksCompleted: Array.isArray(payload.tasksCompleted) ? payload.tasksCompleted : [],
    notes: String(payload.notes || '').slice(0, 4000),
    isDemoSeed: false,
    createdAt: new Date().toISOString(),
  };

  db.sessions.push(record);

  // Clear live presence if it matches this session
  if (db.livePresence[req.user.userId]) {
    db.livePresence[req.user.userId].isStudying = false;
    db.livePresence[req.user.userId].isOnBreak = false;
    db.livePresence[req.user.userId].updatedAt = new Date().toISOString();
  }

  studyDb.write(db);
  broadcastPresenceUpdate();

  res.status(201).json({
    session: record,
    deduplicated: false,
    stats: computeUserStats(req.user.userId, db.sessions),
  });
  } catch (err) {
    next(err);
  }
});

/**
 * Edit break records ONLY.
 * Users CANNOT increase verified study time beyond the original recorded active time.
 */
router.patch('/:id/breaks', requireAuth, async (req, res, next) => {
  try {
    if (cloudStore.isEnabled()) {
      const session = await cloudStore.getSessionById(req.user.userId, req.params.id);
      if (!session) return res.status(404).json({ error: 'Session not found' });

      const rawBreaks = Array.isArray(req.body.breaks) ? req.body.breaks : [];
      const totalSpanSec = Math.max(
        0,
        Math.round((new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()) / 1000)
      );
      const originalMaxStudy = session.grossActiveSeconds ?? (session.verifiedStudySeconds + session.verifiedBreakSeconds);
      const studyCeiling = session.initialVerifiedStudySeconds ?? session.verifiedStudySeconds;

      let newBreakSec = 0;
      const cleanBreaks = rawBreaks.map((b) => {
        const dur = Math.max(0, Math.min(totalSpanSec, Math.round(Number(b.durationSeconds) || 0)));
        newBreakSec += dur;
        return {
          id: b.id || `brk_${crypto.randomUUID().slice(0, 6)}`,
          startedAt: b.startedAt || session.startedAt,
          endedAt: b.endedAt || session.endedAt,
          durationSeconds: dur,
          isManual: b.isManual !== false,
        };
      });

      newBreakSec = Math.min(totalSpanSec, newBreakSec);
      const recalculatedStudy = Math.max(0, Math.min(studyCeiling, originalMaxStudy - newBreakSec));

      await cloudStore.updateSessionBreaks(req.user.userId, session.id, {
        breaks: cleanBreaks,
        verifiedBreakSeconds: newBreakSec,
        verifiedStudySeconds: recalculatedStudy,
      });

      const updated = {
        ...session,
        breaks: cleanBreaks,
        verifiedBreakSeconds: newBreakSec,
        verifiedStudySeconds: recalculatedStudy,
      };
      const allUserSessions = await cloudStore.listUserSessions(req.user.userId);
      return res.json({
        session: updated,
        stats: computeUserStats(req.user.userId, allUserSessions),
      });
    }

    const db = studyDb.read();
    const idx = db.sessions.findIndex(
      (s) => s.id === req.params.id && s.userId === req.user.userId
    );
    if (idx === -1) return res.status(404).json({ error: 'Session not found' });

    const session = db.sessions[idx];
    const rawBreaks = Array.isArray(req.body.breaks) ? req.body.breaks : [];
    const totalSpanSec = Math.max(
      0,
      Math.round((new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()) / 1000)
    );
    const originalMaxStudy = session.grossActiveSeconds ?? (session.verifiedStudySeconds + session.verifiedBreakSeconds);
    const studyCeiling = session.initialVerifiedStudySeconds ?? session.verifiedStudySeconds;

    let newBreakSec = 0;
    const cleanBreaks = rawBreaks.map((b) => {
      const dur = Math.max(0, Math.min(totalSpanSec, Math.round(Number(b.durationSeconds) || 0)));
      newBreakSec += dur;
      return {
        id: b.id || `brk_${crypto.randomUUID().slice(0, 6)}`,
        startedAt: b.startedAt || session.startedAt,
        endedAt: b.endedAt || session.endedAt,
        durationSeconds: dur,
        isManual: b.isManual !== false,
      };
    });

    newBreakSec = Math.min(totalSpanSec, newBreakSec);
    const recalculatedStudy = Math.max(
      0,
      Math.min(studyCeiling, originalMaxStudy - newBreakSec)
    );

    db.sessions[idx] = {
      ...session,
      breaks: cleanBreaks,
      verifiedBreakSeconds: newBreakSec,
      verifiedStudySeconds: recalculatedStudy,
    };

    studyDb.write(db);
    res.json({
      session: db.sessions[idx],
      stats: computeUserStats(req.user.userId, db.sessions),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Edit subject, topics, tasks, and notes ONLY.
 */
router.patch('/:id/notes', requireAuth, async (req, res, next) => {
  try {
    if (cloudStore.isEnabled()) {
      const session = await cloudStore.getSessionById(req.user.userId, req.params.id);
      if (!session) return res.status(404).json({ error: 'Session not found' });
      const patch = {
        subjectId: req.body.subjectId !== undefined ? req.body.subjectId : session.subjectId,
        subjectName: req.body.subjectName !== undefined ? String(req.body.subjectName).slice(0, 80) : session.subjectName,
        topicsCovered: Array.isArray(req.body.topicsCovered) ? req.body.topicsCovered : session.topicsCovered,
        topicsRemaining: Array.isArray(req.body.topicsRemaining) ? req.body.topicsRemaining : session.topicsRemaining,
        tasksCompleted: Array.isArray(req.body.tasksCompleted) ? req.body.tasksCompleted : session.tasksCompleted,
        notes: req.body.notes !== undefined ? String(req.body.notes).slice(0, 4000) : session.notes,
      };
      await cloudStore.updateSessionNotes(req.user.userId, session.id, patch);
      return res.json({ session: { ...session, ...patch } });
    }

    const db = studyDb.read();
    const idx = db.sessions.findIndex(
      (s) => s.id === req.params.id && s.userId === req.user.userId
    );
    if (idx === -1) return res.status(404).json({ error: 'Session not found' });

    const session = db.sessions[idx];
    db.sessions[idx] = {
      ...session,
      subjectId: req.body.subjectId !== undefined ? req.body.subjectId : session.subjectId,
      subjectName: req.body.subjectName !== undefined ? String(req.body.subjectName).slice(0, 80) : session.subjectName,
      topicsCovered: Array.isArray(req.body.topicsCovered) ? req.body.topicsCovered : session.topicsCovered,
      topicsRemaining: Array.isArray(req.body.topicsRemaining) ? req.body.topicsRemaining : session.topicsRemaining,
      tasksCompleted: Array.isArray(req.body.tasksCompleted) ? req.body.tasksCompleted : session.tasksCompleted,
      notes: req.body.notes !== undefined ? String(req.body.notes).slice(0, 4000) : session.notes,
    };

    studyDb.write(db);
    res.json({ session: db.sessions[idx] });
  } catch (err) {
    next(err);
  }
});

export default router;
