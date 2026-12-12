import express from 'express';
import User from '../models/User.js';
import Team from '../models/Team.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const router = express.Router();

function mapUser(u) {
  const populatedTeam = u.teamId && typeof u.teamId === 'object' && u.teamId.name ? u.teamId : null;
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    role: u.role,
    accountType: u.accountType,
    roleTitle: u.roleTitle,
    teamId: populatedTeam ? populatedTeam._id : (u.teamId || null),
    teamName: populatedTeam ? populatedTeam.name : null,
    status: u.status || 'active',
    mustChangePassword: Boolean(u.mustChangePassword),
    createdAt: u.createdAt,
  };
}

// PUT /api/users/me/password — any logged-in user changes their own password
router.put('/me/password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Current password and new password are required.' });
    }
    if (String(newPassword).length < 4) {
      return res.status(400).json({ message: 'New password must be at least 4 characters.' });
    }

    const user = await User.findById(req.userId).populate('teamId', 'name');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const match = await user.comparePassword(currentPassword);
    if (!match) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }

    user.password = newPassword;
    user.mustChangePassword = false;
    await user.save();

    res.json({ user: mapUser(user), message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not update password.' });
  }
});

// GET /api/users — admin only, full directory
router.get('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: 1 }).populate('teamId', 'name');
    res.json({ users: users.map(mapUser) });
  } catch (err) {
    res.status(500).json({ message: 'Could not load users.' });
  }
});

// POST /api/users — admin only, add a new user with temporary password
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, email, role, teamId, temporaryPassword, roleTitle } = req.body;

    if (!name || !name.trim() || !email || !temporaryPassword) {
      return res.status(400).json({ message: 'Name, email, and temporary password are required.' });
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }
    if (String(temporaryPassword).length < 4) {
      return res.status(400).json({ message: 'Temporary password must be at least 4 characters.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    let validTeamId = null;
    if (teamId) {
      const team = await Team.findById(teamId);
      if (!team) return res.status(404).json({ message: 'Selected team not found.' });
      validTeamId = team._id;
    }

    const nextRole = role === 'admin' ? 'admin' : 'user';
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: temporaryPassword,
      role: nextRole,
      accountType: nextRole === 'admin' || validTeamId ? 'team' : 'solo',
      teamId: validTeamId,
      roleTitle: roleTitle ? String(roleTitle).trim() : (nextRole === 'admin' ? 'Admin' : 'Analyst'),
      status: 'active',
      mustChangePassword: true,
    });

    await user.populate('teamId', 'name');
    res.status(201).json({ user: mapUser(user) });
  } catch (err) {
    res.status(500).json({ message: 'Could not create user.' });
  }
});

// PUT /api/users/:id — admin only. Edit name, role, team, roleTitle, accountType, status.
router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, role, teamId, roleTitle, accountType, status } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const isSelf = String(user._id) === String(req.userId);
    const nextRole = role !== undefined ? (role === 'admin' ? 'admin' : 'user') : user.role;
    const nextStatus = status !== undefined ? (status === 'disabled' ? 'disabled' : 'active') : (user.status || 'active');

    // Prevent self-demotion or self-disable
    if (isSelf && nextRole !== 'admin') {
      return res.status(400).json({ message: 'You cannot demote your own admin account.' });
    }
    if (isSelf && nextStatus === 'disabled') {
      return res.status(400).json({ message: 'You cannot disable your own account.' });
    }

    // Protect the last remaining active admin from demotion or disabling
    if (user.role === 'admin' && (nextRole !== 'admin' || nextStatus === 'disabled')) {
      const otherActiveAdmins = await User.countDocuments({
        _id: { $ne: user._id },
        role: 'admin',
        status: { $ne: 'disabled' },
      });
      if (otherActiveAdmins === 0) {
        return res.status(400).json({ message: 'Cannot demote or disable the last remaining admin.' });
      }
    }

    if (name !== undefined) {
      if (!String(name).trim()) return res.status(400).json({ message: 'Name cannot be empty.' });
      user.name = String(name).trim();
    }

    if (teamId !== undefined) {
      if (teamId) {
        const team = await Team.findById(teamId);
        if (!team) return res.status(404).json({ message: 'Selected team not found.' });
        if (user.teamId && String(user.teamId) !== String(team._id)) {
          await Team.updateMany({ _id: user.teamId, leaderId: user._id }, { leaderId: null });
        }
        user.teamId = team._id;
      } else {
        if (user.teamId) {
          await Team.updateMany({ _id: user.teamId, leaderId: user._id }, { leaderId: null });
        }
        user.teamId = null;
      }
    }

    user.role = nextRole;
    user.status = nextStatus;
    if (roleTitle !== undefined) user.roleTitle = String(roleTitle).trim() || 'Analyst';
    if (accountType !== undefined) {
      user.accountType = accountType === 'team' ? 'team' : 'solo';
    } else if (teamId !== undefined) {
      user.accountType = user.teamId ? 'team' : (nextRole === 'admin' ? 'team' : 'solo');
    }

    await user.save();
    await user.populate('teamId', 'name');
    res.json({ user: mapUser(user) });
  } catch (err) {
    res.status(500).json({ message: 'Could not update user.' });
  }
});

// PUT /api/users/:id/reset-password — admin only
router.put('/:id/reset-password', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { temporaryPassword } = req.body;
    if (!temporaryPassword || String(temporaryPassword).length < 4) {
      return res.status(400).json({ message: 'Temporary password must be at least 4 characters.' });
    }

    const user = await User.findById(req.params.id).populate('teamId', 'name');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    user.password = temporaryPassword;
    user.mustChangePassword = true;
    await user.save();

    res.json({ user: mapUser(user), message: 'Temporary password updated. User will be asked to change it on next login.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not reset password.' });
  }
});

// DELETE /api/users/:id — admin only
router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found.' });

    if (String(target._id) === String(req.userId)) {
      return res.status(400).json({ message: 'You cannot delete your own account.' });
    }

    if (target.role === 'admin') {
      const otherAdmins = await User.countDocuments({
        _id: { $ne: target._id },
        role: 'admin',
        status: { $ne: 'disabled' },
      });
      if (otherAdmins === 0) {
        return res.status(400).json({ message: 'Cannot delete the last remaining admin.' });
      }
    }

    await Team.updateMany({ leaderId: target._id }, { leaderId: null });
    await target.deleteOne();
    res.json({ message: 'User deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete user.' });
  }
});

export default router;
