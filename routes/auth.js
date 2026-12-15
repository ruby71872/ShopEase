import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { body } from 'express-validator';
import { row, execute, insert } from '../database/driver.js';
import {
  registerValidation,
  loginValidation,
  handleValidationErrors,
} from '../middleware/validation.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  SESSION_COOKIE_NAME,
  LEGACY_SESSION_COOKIE_NAME,
  applySessionCookiePolicy,
  getClearCookieOptions,
} from '../middleware/sessionPolicy.js';

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    created_at: user.created_at,
  };
}

function establishSession(req, user, rememberMe = false) {
  return new Promise((resolve, reject) => {
    const existingCsrf = req.session?.csrfToken || crypto.randomBytes(32).toString('hex');
    const maxAgeMs = rememberMe ? 14 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = user.id;
      req.session.userRole = user.role;
      req.session.csrfToken = existingCsrf;
      applySessionCookiePolicy(req, maxAgeMs);
      req.session.save((saveErr) => {
        if (saveErr) return reject(saveErr);
        resolve(existingCsrf);
      });
    });
  });
}

router.post('/register', authLimiter, registerValidation, handleValidationErrors, async (req, res) => {
  try {
    const { full_name, email, phone, password } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await row('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await insert(`INSERT INTO users (full_name, email, phone, password_hash, role, is_active) VALUES (?, ?, ?, ?, 'customer', 1)`, [full_name.trim(), normalizedEmail, phone.trim(), passwordHash]);

    const newUser = await row('SELECT id, full_name, email, phone, role, created_at FROM users WHERE id = ?', [result.lastInsertRowid]);

    const csrfToken = await establishSession(req, newUser, false);
    return res.status(201).json({
      message: 'Account created successfully.',
      user: sanitizeUser(newUser),
      csrfToken,
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Unable to complete registration. Please try again.' });
  }
});

router.post('/login', authLimiter, loginValidation, handleValidationErrors, async (req, res) => {
  try {
    const { email, password, remember_me } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const user = await row('SELECT * FROM users WHERE email = ?', [normalizedEmail]);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.is_active !== 1) {
      return res.status(403).json({ error: 'Your account has been deactivated. Please contact support.' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const csrfToken = await establishSession(req, user, Boolean(remember_me));
    return res.json({
      message: 'Signed in successfully.',
      user: sanitizeUser(user),
      csrfToken,
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

router.post('/logout', (req, res) => {
  const clearOpts = getClearCookieOptions(req);
  req.session.destroy((err) => {
    res.clearCookie(SESSION_COOKIE_NAME, clearOpts);
    res.clearCookie(LEGACY_SESSION_COOKIE_NAME, clearOpts);
    if (err) {
      return res.status(500).json({ error: 'Failed to clear session cleanly.' });
    }
    return res.json({ message: 'Signed out successfully.' });
  });
});

router.get('/me', (req, res) => {
  return res.json({
    user: sanitizeUser(req.user),
    csrfToken: req.session?.csrfToken || null,
  });
});

router.post(
  '/forgot-password',
  authLimiter,
  [
    body('email')
      .trim()
      .isEmail().withMessage('Please enter a valid email address.')
      .normalizeEmail({
        gmail_remove_dots: false,
        gmail_remove_subaddress: false,
        outlookdotcom_remove_subaddress: false,
        yahoo_remove_subaddress: false,
        icloud_remove_subaddress: false,
      }),
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const normalizedEmail = req.body.email.trim().toLowerCase();
      const user = await row('SELECT id, email, is_active FROM users WHERE email = ?', [normalizedEmail]);

      if (user && user.is_active === 1) {
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

        await execute('UPDATE password_reset_tokens SET used = 1 WHERE user_id = ? AND used = 0', [user.id]);
        await execute('INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used) VALUES (?, ?, ?, 0)', [user.id, tokenHash, expiresAt]);

        const baseUrl = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
        console.info(`[ShopEase Password Reset] Reset link for ${user.email}: ${baseUrl}/reset-password.html?token=${rawToken}`);
      }

      return res.json({
        message: 'If an active account matches that email, password reset instructions have been issued.',
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      return res.status(500).json({ error: 'Unable to process password reset request.' });
    }
  }
);

router.post(
  '/reset-password',
  authLimiter,
  [
    body('token').trim().isLength({ min: 20, max: 128 }).withMessage('Valid reset token is required.'),
    body('password')
      .isLength({ min: 8 }).withMessage('Password must be at least 8 characters long.')
      .matches(/[A-Z]/).withMessage('Password must include at least one uppercase letter.')
      .matches(/[a-z]/).withMessage('Password must include at least one lowercase letter.')
      .matches(/[0-9]/).withMessage('Password must include at least one number.'),
    body('confirm_password').custom((val, { req }) => {
      if (val !== req.body.password) {
        throw new Error('Confirm password does not match password.');
      }
      return true;
    }),
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const { token, password } = req.body;
      const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
      const nowIso = new Date().toISOString();

      const record = await row('SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used = 0 AND expires_at > ?', [tokenHash, nowIso]);

      if (!record) {
        return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      await execute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [passwordHash, record.user_id]);
      await execute('UPDATE password_reset_tokens SET used = 1 WHERE id = ?', [record.id]);

      return res.json({ message: 'Password has been reset successfully. You may now sign in.' });
    } catch (err) {
      console.error('Reset password error:', err);
      return res.status(500).json({ error: 'Unable to reset password right now.' });
    }
  }
);

export default router;
