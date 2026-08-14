import User from '../models/User.js';

// Must run AFTER requireAuth — relies on req.userId being set already.
export async function requireAdmin(req, res, next) {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Admin access required.' });
    }
    req.user = user; // handy for routes that need more than just the id
    next();
  } catch (err) {
    res.status(500).json({ message: 'Could not verify admin access.' });
  }
}
