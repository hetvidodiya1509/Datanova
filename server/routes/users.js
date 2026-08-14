import express from 'express';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const router = express.Router();

// GET /api/users — admin only, full directory (Users.jsx page)
// Populates teamId so the table can show the team name directly.
router.get('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: 1 }).populate('teamId', 'name');
    const mapped = users.map((u) => ({
      id: u._id,
      name: u.name,
      email: u.email,
      role: u.role,
      accountType: u.accountType,
      roleTitle: u.roleTitle,
      teamId: u.teamId ? u.teamId._id : null,
      teamName: u.teamId ? u.teamId.name : null,
    }));
    res.json({ users: mapped });
  } catch (err) {
    res.status(500).json({ message: 'Could not load users.' });
  }
});

// PUT /api/users/:id — admin only. Edit role, team assignment, title, account type.
router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { role, teamId, roleTitle, accountType } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (role !== undefined) user.role = role === 'admin' ? 'admin' : 'user';
    if (teamId !== undefined) user.teamId = teamId || null;
    if (roleTitle !== undefined) user.roleTitle = roleTitle;
    if (accountType !== undefined) user.accountType = accountType === 'team' ? 'team' : 'solo';

    await user.save();
    res.json({ user: user.toSafeObject() });
  } catch (err) {
    res.status(500).json({ message: 'Could not update user.' });
  }
});

// DELETE /api/users/:id — admin only
router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found.' });

    // Prevent an admin from deleting their own account by accident via this route
    if (String(target._id) === String(req.userId)) {
      return res.status(400).json({ message: 'You cannot delete your own account here.' });
    }

    await target.deleteOne();
    res.json({ message: 'User deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete user.' });
  }
});

export default router;
