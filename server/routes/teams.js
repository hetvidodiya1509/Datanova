import express from 'express';
import Team from '../models/Team.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const router = express.Router();

// GET /api/teams — any signed-in user can see the team list (matches Teams.jsx page)
// Returns full leader + member details (name/email) so the UI can render
// avatars and "Led by ___" without extra round trips per team.
router.get('/', requireAuth, async (req, res) => {
  try {
    const teams = await Team.find().sort({ createdAt: 1 }).populate('leaderId', 'name email');
    const withMembers = await Promise.all(
      teams.map(async (t) => {
        const members = await User.find({ teamId: t._id }).select('name email roleTitle');
        return {
          id: t._id,
          name: t.name,
          description: t.description,
          leader: t.leaderId ? { id: t.leaderId._id, name: t.leaderId.name, email: t.leaderId.email } : null,
          stats: t.stats,
          members: members.map((m) => ({ id: m._id, name: m.name, email: m.email, roleTitle: m.roleTitle })),
        };
      })
    );
    res.json({ teams: withMembers });
  } catch (err) {
    res.status(500).json({ message: 'Could not load teams.' });
  }
});

// GET /api/teams/:id/members — full member details for one team
router.get('/:id/members', requireAuth, async (req, res) => {
  try {
    const members = await User.find({ teamId: req.params.id }).select('-password');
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

    const existing = await Team.findOne({ name: name.trim() });
    if (existing) return res.status(409).json({ message: 'A team with this name already exists.' });

    const team = await Team.create({ name: name.trim(), description: description || '', leaderId: leaderId || null });

    if (leaderId) {
      await User.findByIdAndUpdate(leaderId, { teamId: team._id, roleTitle: 'Team Leader' });
    }

    res.status(201).json({ team: team.toSafeObject() });
  } catch (err) {
    console.error('Create team error:', err.message);
    res.status(500).json({ message: 'Could not create team.' });
  }
});

// PUT /api/teams/:id — admin only
router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, description, leaderId } = req.body;
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found.' });

    if (name) team.name = name.trim();
    if (description !== undefined) team.description = description;
    if (leaderId !== undefined) {
      team.leaderId = leaderId || null;
      if (leaderId) await User.findByIdAndUpdate(leaderId, { teamId: team._id, roleTitle: 'Team Leader' });
    }

    await team.save();
    res.json({ team: team.toSafeObject() });
  } catch (err) {
    res.status(500).json({ message: 'Could not update team.' });
  }
});

// DELETE /api/teams/:id — admin only. Members are unassigned, not deleted.
router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found.' });

    await User.updateMany({ teamId: team._id }, { teamId: null, roleTitle: 'Analyst' });
    await team.deleteOne();

    res.json({ message: 'Team deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete team.' });
  }
});

export default router;
