import express from 'express';
import { body } from 'express-validator';
import { rows, row, execute } from '../database/driver.js';
import { requireAuth } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validation.js';

const router = express.Router();

async function getWishlistItems(userId) {
  return rows(`
    SELECT w.id, w.product_id, w.created_at, p.name, p.slug, p.brand,
      p.price, p.discount_price, p.image_url, p.stock_quantity, p.rating,
      p.is_active, c.name AS category_name
    FROM wishlist w
    JOIN products p ON w.product_id = p.id
    JOIN categories c ON p.category_id = c.id
    WHERE w.user_id = ? AND p.is_active = 1
    ORDER BY w.created_at DESC
  `, [userId]);
}

router.use(requireAuth);

router.get('/', async (req, res) => {
  try { return res.json({ items: await getWishlistItems(req.user.id) }); }
  catch (err) { console.error('Get wishlist error:', err); return res.status(500).json({ error: 'Unable to load wishlist.' }); }
});

router.post('/', [body('product_id').isInt({ min: 1 }).withMessage('Valid product ID is required.')], handleValidationErrors, async (req, res) => {
  try {
    const productId = Number(req.body.product_id);
    const product = await row('SELECT id, is_active FROM products WHERE id = ?', [productId]);
    if (!product || product.is_active !== 1) return res.status(404).json({ error: 'Product not found.' });
    const existing = await row('SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?', [req.user.id, productId]);
    if (existing) return res.json({ message: 'Product is already in your wishlist.', items: await getWishlistItems(req.user.id) });
    await execute('INSERT INTO wishlist (user_id, product_id) VALUES (?, ?)', [req.user.id, productId]);
    return res.status(201).json({ message: 'Added to wishlist.', items: await getWishlistItems(req.user.id) });
  } catch (err) { console.error('Add wishlist error:', err); return res.status(500).json({ error: 'Unable to update wishlist.' }); }
});

router.delete('/product/:productId', async (req, res) => {
  try {
    const result = await execute('DELETE FROM wishlist WHERE product_id = ? AND user_id = ?', [Number(req.params.productId), req.user.id]);
    const changes = result.changes ?? result.rowCount ?? 0;
    if (!changes) return res.status(404).json({ error: 'Wishlist item not found.' });
    return res.json({ message: 'Removed from wishlist.', items: await getWishlistItems(req.user.id) });
  } catch (err) { console.error('Delete wishlist by product error:', err); return res.status(500).json({ error: 'Unable to remove item from wishlist.' }); }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await execute('DELETE FROM wishlist WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
    const changes = result.changes ?? result.rowCount ?? 0;
    if (!changes) return res.status(404).json({ error: 'Wishlist item not found.' });
    return res.json({ message: 'Removed from wishlist.', items: await getWishlistItems(req.user.id) });
  } catch (err) { console.error('Delete wishlist error:', err); return res.status(500).json({ error: 'Unable to remove item from wishlist.' }); }
});

export default router;
