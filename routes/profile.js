import express from 'express';
import bcrypt from 'bcryptjs';
import { rows, row, execute } from '../database/driver.js';
import { requireAuth } from '../middleware/auth.js';
import {
  profileValidation,
  passwordChangeValidation,
  addressValidation,
  handleValidationErrors,
} from '../middleware/validation.js';

const router = express.Router();

router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const user = await row('SELECT id, full_name, email, phone, role, created_at FROM users WHERE id = ?', [req.user.id]);
    const addresses = await rows('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [req.user.id]);
    const stats = await row("SELECT COUNT(*) AS order_count, COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total_amount ELSE 0 END), 0) AS total_spent FROM orders WHERE user_id = ?", [req.user.id]);

    return res.json({
      user,
      addresses,
      stats,
    });
  } catch (err) {
    console.error('Get profile error:', err);
    return res.status(500).json({ error: 'Unable to load profile.' });
  }
});

router.put('/', profileValidation, handleValidationErrors, async (req, res) => {
  try {
    const { full_name, email, phone } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const duplicate = await row('SELECT id FROM users WHERE email = ? AND id != ?', [normalizedEmail, req.user.id]);
    if (duplicate) {
      return res.status(409).json({ error: 'That email address is already registered to another account.' });
    }

    await execute(`UPDATE users SET full_name = ?, email = ?, phone = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [full_name.trim(), normalizedEmail, phone.trim(), req.user.id]);

    const updated = await row('SELECT id, full_name, email, phone, role, created_at FROM users WHERE id = ?', [req.user.id]);

    return res.json({
      message: 'Profile updated successfully.',
      user: updated,
    });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Unable to update profile.' });
  }
});

router.put('/password', passwordChangeValidation, handleValidationErrors, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    const record = await row('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!record) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const match = await bcrypt.compare(current_password, record.password_hash);
    if (!match) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(new_password, 12);
    await execute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newHash, req.user.id]);

    return res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Unable to update password.' });
  }
});

router.get('/addresses', async (req, res) => {
  try {
    const addresses = await rows('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [req.user.id]);
    return res.json({ addresses });
  } catch (err) {
    console.error('List addresses error:', err);
    return res.status(500).json({ error: 'Unable to load addresses.' });
  }
});

router.post('/addresses', addressValidation, handleValidationErrors, async (req, res) => {
  try {
    const { label = 'Home', full_name, phone, address_line, city, state, pin_code, is_default } = req.body;

    const existingCount = (await row('SELECT COUNT(*) AS count FROM addresses WHERE user_id = ?', [req.user.id])).count;
      const shouldBeDefault = is_default || existingCount === 0 ? 1 : 0;

      if (shouldBeDefault) await execute('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);

      await execute(`INSERT INTO addresses (user_id, label, full_name, phone, address_line, city, state, pin_code, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        req.user.id,
        label.trim() || 'Home',
        full_name.trim(),
        phone.trim(),
        address_line.trim(),
        city.trim(),
        state.trim(),
        pin_code.trim(),
        shouldBeDefault
      ]);

    const addresses = await rows('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [req.user.id]);
    return res.status(201).json({ message: 'Address saved.', addresses });
  } catch (err) {
    console.error('Add address error:', err);
    return res.status(500).json({ error: 'Unable to save address.' });
  }
});

router.put('/addresses/:id', addressValidation, handleValidationErrors, async (req, res) => {
  try {
    const addrId = Number(req.params.id);
    const { label = 'Home', full_name, phone, address_line, city, state, pin_code, is_default } = req.body;

    const existing = await row('SELECT id FROM addresses WHERE id = ? AND user_id = ?', [addrId, req.user.id]);
    if (!existing) {
      return res.status(404).json({ error: 'Address not found.' });
    }

    if (is_default) await execute('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
      await execute(`UPDATE addresses SET label = ?, full_name = ?, phone = ?, address_line = ?, city = ?, state = ?, pin_code = ?, is_default = CASE WHEN ? THEN 1 ELSE is_default END, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`, [
        label.trim() || 'Home',
        full_name.trim(),
        phone.trim(),
        address_line.trim(),
        city.trim(),
        state.trim(),
        pin_code.trim(),
        is_default ? 1 : 0,
        addrId,
        req.user.id
      ]);

    const addresses = await rows('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [req.user.id]);
    return res.json({ message: 'Address updated.', addresses });
  } catch (err) {
    console.error('Update address error:', err);
    return res.status(500).json({ error: 'Unable to update address.' });
  }
});

router.delete('/addresses/:id', async (req, res) => {
  try {
    const addrId = Number(req.params.id);
    const result = await execute('DELETE FROM addresses WHERE id = ? AND user_id = ?', [addrId, req.user.id]);
    if ((result.changes ?? result.rowCount ?? 0) === 0) {
      return res.status(404).json({ error: 'Address not found.' });
    }
    const addresses = await rows('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [req.user.id]);
    return res.json({ message: 'Address removed.', addresses });
  } catch (err) {
    console.error('Delete address error:', err);
    return res.status(500).json({ error: 'Unable to remove address.' });
  }
});

export default router;
