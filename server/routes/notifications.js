import { Router } from 'express';
import Notification from '../models/Notification.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// GET /api/notifications — latest 30 notifications for the current logged-in user
router.get('/', requireAuth, async (req, res) => {
  try {
    const docs = await Notification.find({ recipient: req.userId })
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(30);
    res.json({ notifications: docs.map((d) => d.toClient()) });
  } catch (err) {
    console.error('Load notifications error:', err.message);
    res.status(500).json({ message: 'Could not load notifications.' });
  }
});

// PUT /api/notifications/read — mark one notification or all notifications as read
router.put('/read', requireAuth, async (req, res) => {
  try {
    const { id } = req.body || {};
    if (id) {
      await Notification.updateOne(
        { _id: id, recipient: req.userId },
        { $set: { read: true } }
      );
    } else {
      await Notification.updateMany(
        { recipient: req.userId, read: false },
        { $set: { read: true } }
      );
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark notifications read error:', err.message);
    res.status(500).json({ message: 'Could not mark notifications as read.' });
  }
});

// DELETE /api/notifications — clear all notifications for the current user
router.delete('/', requireAuth, async (req, res) => {
  try {
    await Notification.deleteMany({ recipient: req.userId });
    res.json({ ok: true });
  } catch (err) {
    console.error('Clear notifications error:', err.message);
    res.status(500).json({ message: 'Could not clear notifications.' });
  }
});

export default router;
