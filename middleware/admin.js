import { row } from '../database/driver.js';

export async function requireAdmin(req, res, next) {
  try {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: 'Administrator authentication required.' });
    }

    const user = await row(
      'SELECT id, full_name, email, phone, role, is_active FROM users WHERE id = ?',
      [req.session.userId],
    );

    if (!user || Number(user.is_active) !== 1) {
      return res.status(401).json({ error: 'Administrator session is no longer valid.' });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied. Administrator privileges required.' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}
