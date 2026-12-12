import express from 'express';
import Team from '../models/Team.js';
import User from '../models/User.js';
import Dataset from '../models/Dataset.js';
import Report from '../models/Report.js';
import AnalysisRequest from '../models/AnalysisRequest.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const router = express.Router();

async function hydrateTeam(t) {
  const [members, datasetsCount, pendingCertCount, completedAnalysesCount, reportsCount] = await Promise.all([
    User.find({ teamId: t._id }).select('name email role roleTitle status').sort({ name: 1 }),
    Dataset.countDocuments({ teamId: t._id }),
    Dataset.countDocuments({ teamId: t._id, 'certification.status': 'pending' }),
    AnalysisRequest.countDocuments({ teamId: t._id, status: 'completed' }),
    Report.countDocuments({ teamId: t._id }),
  ]);

  return {
    id: t._id,
    name: t.name,
    description: t.description,
    leader: t.leaderId ? { id: t.leaderId._id, name: t.leaderId.name, email: t.leaderId.email } : null,
    stats: {
      datasets: datasetsCount,
      pendingCert: pendingCertCount,
      completedAnalyses: completedAnalysesCount,
      reports: reportsCount,
    },
    members: members.map((m) => ({
      id: m._id,
      name: m.name,
      email: m.email,
      role: m.role,
      roleTitle: m.roleTitle,
      status: m.status || 'active',
    })),
    createdAt: t.createdAt,
  };
}

// GET /api/teams — Admin sees all teams; Analyst sees ONLY their own team.
router.get('/', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user?.role === 'admin';
    if (!isAdmin && !req.user?.teamId) {
      return res.json({ teams: [] });
    }

    const filter = isAdmin ? {} : { _id: req.user.teamId };
    const teams = await Team.find(filter).sort({ createdAt: 1 }).populate('leaderId', 'name email');
    const hydrated = await Promise.all(teams.map(hydrateTeam));
    res.json({ teams: hydrated });
  } catch (err) {
    res.status(500).json({ message: 'Could not load teams.' });
  }
});

// GET /api/teams/:id/members — Admin or member of that team only (other teams -> 404)
router.get('/:id/members', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user?.role === 'admin';
    if (!isAdmin && String(req.user?.teamId) !== String(req.params.id)) {
      return res.status(404).json({ message: 'Team not found.' });
    }
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found.' });

    const members = await User.find({ teamId: team._id }).select('-password').sort({ name: 1 });
    res.json({ members: members.map((m) => m.toSafeObject()) });
  } catch (err) {
    res.status(500).json({ message: 'Could not load team members.' });
  }
});

// POST /api/teams — admin only
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, description, leaderId } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ message: 'Team name is required.' });

    const trimmed = name.trim();
    const existing = await Team.findOne({ name: new RegExp(`^${trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    if (existing) return res.status(409).json({ message: 'A team with this name already exists.' });

    const team = await Team.create({ name: trimmed, description: description || '', leaderId: leaderId || null });

    if (leaderId) {
      await User.findByIdAndUpdate(leaderId, { teamId: team._id, accountType: 'team', roleTitle: 'Team Leader' });
    }

    await team.populate('leaderId', 'name email');
    res.status(201).json({ team: await hydrateTeam(team) });
  } catch (err) {
    console.error('Create team error:', err.message);
    res.status(500).json({ message: 'Could not create team.' });
  }
});

// PUT /api/teams/:id — admin only (rename, description, leader)
router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, description, leaderId } = req.body;
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found.' });

    if (name !== undefined) {
      const trimmed = String(name).trim();
      if (!trimmed) return res.status(400).json({ message: 'Team name cannot be empty.' });
      const duplicate = await Team.findOne({
        _id: { $ne: team._id },
        name: new RegExp(`^${trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
      });
      if (duplicate) return res.status(409).json({ message: 'A team with this name already exists.' });
      team.name = trimmed;
    }

    if (description !== undefined) team.description = description;
    if (leaderId !== undefined) {
      team.leaderId = leaderId || null;
      if (leaderId) {
        await User.findByIdAndUpdate(leaderId, { teamId: team._id, accountType: 'team', roleTitle: 'Team Leader' });
      }
    }

    await team.save();
    await team.populate('leaderId', 'name email');
    res.json({ team: await hydrateTeam(team) });
  } catch (err) {
    res.status(500).json({ message: 'Could not update team.' });
  }
});

// POST /api/teams/:id/members — admin only. Add or move a user into this team.
router.post('/:id/members', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { userId } = req.body;
    if (!userId) return res.status(400).json({ message: 'userId is required.' });

    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found.' });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    // If user was leader of their old team, clear old leaderId
    if (user.teamId && String(user.teamId) !== String(team._id)) {
      await Team.updateMany({ _id: user.teamId, leaderId: user._id }, { leaderId: null });
    }

    user.teamId = team._id;
    user.accountType = 'team';
    await user.save();

    await team.populate('leaderId', 'name email');
    res.json({ team: await hydrateTeam(team) });
  } catch (err) {
    res.status(500).json({ message: 'Could not assign member to team.' });
  }
});

// DELETE /api/teams/:id/members/:userId — admin only. Remove user from this team.
router.delete('/:id/members/:userId', requireAuth, requireAdmin, async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found.' });

    const user = await User.findById(req.params.userId);
    if (!user || String(user.teamId) !== String(team._id)) {
      return res.status(404).json({ message: 'Member not found in this team.' });
    }

    if (team.leaderId && String(team.leaderId) === String(user._id)) {
      team.leaderId = null;
      await team.save();
    }

    user.teamId = null;
    if (user.role !== 'admin') {
      user.roleTitle = 'Analyst';
    }
    await user.save();

    await team.populate('leaderId', 'name email');
    res.json({ team: await hydrateTeam(team) });
  } catch (err) {
    res.status(500).json({ message: 'Could not remove member from team.' });
  }
});

// DELETE /api/teams/:id — admin only. Blocked if team still has members.
router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found.' });

    const memberCount = await User.countDocuments({ teamId: team._id });
    if (memberCount > 0) {
      return res.status(400).json({
        message: `Move or reassign this team's ${memberCount} member${memberCount === 1 ? '' : 's'} before deleting it.`,
      });
    }

    await team.deleteOne();
    res.json({ message: 'Team deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete team.' });
  }
});

export default router;
