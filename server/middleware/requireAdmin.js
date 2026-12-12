import User from '../models/User.js';

// Must run AFTER requireAuth — verifies the user's current role directly from MongoDB.
export async function requireAdmin(req, res, next) {
  try {
    const user = req.user || await User.findById(req.userId).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.status === 'disabled') {
      return res.status(403).json({ message: 'Your account has been disabled. Please contact an admin.' });
    }
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Admin access required.' });
    }
    req.user = user;
    next();
  } catch (err) {
    res.status(500).json({ message: 'Could not verify admin access.' });
  }
}
