import express from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

function signToken(userId) {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

function formatUserResponse(user) {
  const safe = user.toSafeObject();
  const populatedTeam = user.teamId && typeof user.teamId === 'object' && user.teamId.name ? user.teamId : null;
  return {
    ...safe,
    teamId: populatedTeam ? populatedTeam._id : (safe.teamId || null),
    teamName: populatedTeam ? populatedTeam.name : null,
  };
}

// POST /api/auth/signup — creates an Analyst ('user') or Admin ('admin') account as selected.
router.post('/signup', async (req, res) => {
  try {
    const { name, email, password, role: reqRole, accountType } = req.body;

    if (!name || !name.trim() || !email || !password) {
      return res.status(400).json({ message: 'Name, email and password are required.' });
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }
    if (password.length < 4) {
      return res.status(400).json({ message: 'Password must be at least 4 characters.' });
    }

    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const role = reqRole === 'admin' ? 'admin' : 'user';
    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password,
      role,
      accountType: role === 'admin' ? 'team' : (accountType === 'team' ? 'team' : 'solo'),
      roleTitle: role === 'admin' ? 'Admin' : 'Analyst',
      status: 'active',
      mustChangePassword: false,
    });

    const token = signToken(user._id);
    res.status(201).json({ token, user: formatUserResponse(user) });
  } catch (err) {
    console.error('Signup error:', err.message);
    res.status(500).json({ message: 'Something went wrong during signup.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).populate('teamId', 'name');
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    if (user.status === 'disabled') {
      return res.status(403).json({ message: 'Your account has been disabled. Please contact an admin.' });
    }

    const match = await user.comparePassword(password);
    if (!match) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const token = signToken(user._id);
    res.json({ token, user: formatUserResponse(user) });
  } catch (err) {
    console.error('Login error:', err.message);
    res.status(500).json({ message: 'Something went wrong during login.' });
  }
});

// POST /api/auth/demo — creates/reuses a fixed Solo Analyst demo account only
router.post('/demo', async (req, res) => {
  try {
    if (req.body.role === 'admin' || req.body.accountType === 'team') {
      return res.status(403).json({ message: 'Demo login is only available for Solo Analyst accounts.' });
    }
    const role = 'user';
    const demoEmail = 'demo.user@datanova.demo';

    let user = await User.findOne({ email: demoEmail }).populate('teamId', 'name');
    if (!user) {
      user = await User.create({
        name: 'Hetvi Thakkar',
        email: demoEmail,
        password: 'demo1234',
        role,
        accountType: 'solo',
        status: 'active',
        mustChangePassword: false,
      });
    }

    if (user.status === 'disabled') {
      return res.status(403).json({ message: 'This demo account has been disabled.' });
    }

    const token = signToken(user._id);
    res.json({ token, user: formatUserResponse(user) });
  } catch (err) {
    console.error('Demo login error:', err.message);
    res.status(500).json({ message: 'Something went wrong starting the demo account.' });
  }
});

// GET /api/auth/me — restores session on page refresh using the stored token
router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.userId).populate('teamId', 'name');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.status === 'disabled') {
      return res.status(403).json({ message: 'Your account has been disabled. Please contact an admin.' });
    }
    res.json({ user: formatUserResponse(user) });
  } catch (err) {
    res.status(500).json({ message: 'Could not load session.' });
  }
});

export default router;
