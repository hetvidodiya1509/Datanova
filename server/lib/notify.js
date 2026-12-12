import Notification from '../models/Notification.js';
import User from '../models/User.js';

export async function notifyAdmins({ title, message, tone = 'info', category = 'system', targetPage = null, refId = null, upsertUnreadByRef = false }) {
  try {
    const admins = await User.find({ role: 'admin', status: { $ne: 'disabled' } }).select('_id');
    if (!admins.length) return;

    if (upsertUnreadByRef && refId) {
      await Promise.all(
        admins.map((admin) =>
          Notification.findOneAndUpdate(
            { recipient: admin._id, category, refId: String(refId), read: false },
            {
              $set: { title, message, tone, targetPage },
              $setOnInsert: { recipient: admin._id, category, refId: String(refId), read: false },
            },
            { upsert: true, new: true }
          )
        )
      );
      return;
    }

    await Notification.insertMany(
      admins.map((admin) => ({
        recipient: admin._id,
        title,
        message,
        tone,
        category,
        targetPage,
        refId: refId ? String(refId) : null,
        read: false,
      }))
    );
  } catch (err) {
    console.error('Admin notification error:', err.message);
  }
}

export async function notifyTeamAndOwner({ ownerId, teamId, excludeUserId = null, title, message, tone = 'info', category = 'system', targetPage = null, refId = null }) {
  try {
    const recipientIds = new Set();
    if (ownerId) recipientIds.add(String(ownerId));

    if (teamId) {
      const teammates = await User.find({
        teamId,
        role: 'user',
        status: { $ne: 'disabled' },
      }).select('_id');
      teammates.forEach((m) => recipientIds.add(String(m._id)));
    }

    if (excludeUserId) {
      recipientIds.delete(String(excludeUserId));
    }

    if (recipientIds.size === 0) return;

    await Notification.insertMany(
      Array.from(recipientIds).map((recipient) => ({
        recipient,
        title,
        message,
        tone,
        category,
        targetPage,
        refId: refId ? String(refId) : null,
        read: false,
      }))
    );
  } catch (err) {
    console.error('Team notification error:', err.message);
  }
}
