import { row } from '../database/driver.js';

export async function attachCurrentUser(req, res, next) {
  try {
    if (req.session && req.session.userId) {
      const user = await row(
        'SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = ?',
        [req.session.userId],
      );

      if (user && Number(user.is_active) === 1) {
        req.user = user;
      } else {
        req.session.userId = null;
        req.session.userRole = null;
        req.user = null;
      }
    } else {
      req.user = null;
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function requireAuth(req, res, next) {
  try {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    const user = await row(
      'SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = ?',
      [req.session.userId],
    );

    if (!user) {
      req.session.destroy(() => {});
      return res.status(401).json({ error: 'Account not found. Please sign in again.' });
    }

    if (Number(user.is_active) !== 1) {
      req.session.destroy(() => {});
      return res.status(403).json({ error: 'Your account has been deactivated. Contact support.' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}
