import express from 'express';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// POST /api/payments/activate
// Activates a subscription plan for the authenticated user (mock payment gateway)
router.post('/activate', requireAuth, async (req, res) => {
  try {
    const { plan, billing } = req.body;

    if (!['pro', 'enterprise', 'free'].includes(plan)) {
      return res.status(400).json({ message: 'Invalid plan selected.' });
    }

    let planExpiresAt = null;
    if (plan !== 'free') {
      const now = new Date();
      const days = billing === 'yearly' ? 365 : 30;
      planExpiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.userId,
      { plan, planExpiresAt },
      { new: true }
    );

    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    res.json({
      success: true,
      plan: updatedUser.plan,
      planExpiresAt: updatedUser.planExpiresAt,
      user: updatedUser.toSafeObject(),
      message: `Successfully upgraded to ${plan.toUpperCase()} plan!`,
    });
  } catch (err) {
    console.error('Payment activation error:', err.message);
    res.status(500).json({ message: 'Could not process subscription activation.' });
  }
});

export default router;
