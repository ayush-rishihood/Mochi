import express from 'express';
import { studyDb } from '../services/studyDb.js';
import { requireAuth } from '../middleware/auth.js';
import { cloudStore } from '../services/cloudStore.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const uid = req.user.userId;
    if (cloudStore.isEnabled()) {
      const data = await cloudStore.getAcademics(uid);
      return res.json(data);
    }
    const db = studyDb.read();
    res.json({
      subjects: db.subjects.filter((s) => s.userId === uid),
      topics: db.topics.filter((t) => t.userId === uid),
      techniques: db.techniques.filter((t) => t.userId === uid),
    });
  } catch (err) {
    next(err);
  }
});

router.put('/', requireAuth, async (req, res, next) => {
  try {
    const uid = req.user.userId;
    const { subjects, topics, techniques } = req.body || {};

    if (cloudStore.isEnabled()) {
      await cloudStore.saveAcademics(uid, { subjects, topics, techniques });
      return res.json({ ok: true });
    }

    const db = studyDb.read();
    if (Array.isArray(subjects)) {
      db.subjects = [
        ...db.subjects.filter((s) => s.userId !== uid),
        ...subjects.map((s) => ({ ...s, userId: uid })),
      ];
    }

    if (Array.isArray(topics)) {
      db.topics = [
        ...db.topics.filter((t) => t.userId !== uid),
        ...topics.map((t) => ({ ...t, userId: uid })),
      ];
    }

    if (Array.isArray(techniques)) {
      db.techniques = [
        ...db.techniques.filter((t) => t.userId !== uid),
        ...techniques.map((t) => ({ ...t, userId: uid })),
      ];
    }

    studyDb.write(db);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
