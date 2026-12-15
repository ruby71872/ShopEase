import express from 'express';
import { body } from 'express-validator';
import { rows, row, execute, insert } from '../database/driver.js';
import { requireAuth } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validation.js';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_CHARGE } from '../config/constants.js';

const router = express.Router();

async function buildCartPayload(userId) {
  const cartRows = await rows(`
    SELECT ci.id, ci.product_id, ci.quantity, p.name, p.slug, p.brand,
      p.price, p.discount_price, p.image_url, p.stock_quantity, p.is_active,
      c.name AS category_name
    FROM cart_items ci JOIN products p ON ci.product_id = p.id
    JOIN categories c ON p.category_id = c.id
    WHERE ci.user_id = ? ORDER BY ci.created_at DESC
  `, [userId]);
  let mrpTotal = 0, subtotal = 0, totalItems = 0;
  const items = cartRows.map((r) => {
    const unitPrice = r.discount_price != null ? Number(r.discount_price) : Number(r.price);
    const originalPrice = Number(r.price);
    const itemSubtotal = unitPrice * r.quantity;
    mrpTotal += originalPrice * r.quantity;
    subtotal += itemSubtotal;
    totalItems += r.quantity;
    return {
      id: r.id, product_id: r.product_id, name: r.name, slug: r.slug,
      brand: r.brand, category_name: r.category_name, image_url: r.image_url,
      price: originalPrice, discount_price: r.discount_price != null ? Number(r.discount_price) : null,
      unit_price: unitPrice, quantity: r.quantity, stock_quantity: r.stock_quantity,
      is_active: Boolean(r.is_active), item_subtotal: itemSubtotal,
      out_of_stock: !r.is_active || r.stock_quantity < r.quantity,
    };
  });
  const discountTotal = Math.max(0, mrpTotal - subtotal);
  const shippingCharge = items.length === 0 ? 0 : subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_CHARGE;
  return { items, summary: { total_items: totalItems, mrp_total: mrpTotal, subtotal,
    discount_amount: discountTotal, shipping_charge: shippingCharge,
    free_shipping_threshold: FREE_SHIPPING_THRESHOLD, total_amount: subtotal + shippingCharge } };
}

router.use(requireAuth);
router.get('/', async (req, res) => {
  try { return res.json(await buildCartPayload(req.user.id)); }
  catch (err) { console.error('Get cart error:', err); return res.status(500).json({ error: 'Unable to load shopping cart.' }); }
});

router.post('/', [body('product_id').isInt({ min: 1 }), body('quantity').optional().isInt({ min: 1, max: 99 })], handleValidationErrors, async (req, res) => {
  try {
    const productId = Number(req.body.product_id), quantityToAdd = Number(req.body.quantity || 1);
    const product = await row('SELECT id, name, stock_quantity, is_active FROM products WHERE id = ?', [productId]);
    if (!product || !product.is_active) return res.status(404).json({ error: 'Product is not available.' });
    if (product.stock_quantity <= 0) return res.status(400).json({ error: 'This product is currently out of stock.' });
    const existing = await row('SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ?', [req.user.id, productId]);
    const newQty = (existing?.quantity || 0) + quantityToAdd;
    if (newQty > product.stock_quantity) return res.status(400).json({ error: `Only ${product.stock_quantity} unit(s) of "${product.name}" available in stock.` });
    if (existing) await execute('UPDATE cart_items SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newQty, existing.id]);
    else await insert('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)', [req.user.id, productId, newQty]);
    return res.status(201).json({ message: 'Product added to cart.', ...await buildCartPayload(req.user.id) });
  } catch (err) { console.error('Add to cart error:', err); return res.status(500).json({ error: 'Unable to update shopping cart.' }); }
});

router.post('/sync', async (req, res) => {
  try {
    const guestItems = Array.isArray(req.body.items) ? req.body.items : [];
    for (const item of guestItems) {
      const productId = Number(item.product_id), qty = Math.max(1, parseInt(item.quantity || '1', 10) || 1);
      if (!Number.isInteger(productId) || productId <= 0) continue;
      const product = await row('SELECT id, stock_quantity, is_active FROM products WHERE id = ?', [productId]);
      if (!product || !product.is_active || product.stock_quantity <= 0) continue;
      const existing = await row('SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ?', [req.user.id, productId]);
      const targetQty = Math.min(product.stock_quantity, (existing?.quantity || 0) + qty);
      if (existing) await execute('UPDATE cart_items SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [targetQty, existing.id]);
      else await insert('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)', [req.user.id, productId, targetQty]);
    }
    return res.json(await buildCartPayload(req.user.id));
  } catch (err) { console.error('Sync cart error:', err); return res.status(500).json({ error: 'Unable to sync guest cart.' }); }
});

router.put('/:id', [body('quantity').isInt({ min: 1, max: 99 })], handleValidationErrors, async (req, res) => {
  try {
    const cartItemId = Number(req.params.id), quantity = Number(req.body.quantity);
    const cartItem = await row(`SELECT ci.id, ci.product_id, p.stock_quantity, p.name, p.is_active
      FROM cart_items ci JOIN products p ON ci.product_id = p.id WHERE ci.id = ? AND ci.user_id = ?`, [cartItemId, req.user.id]);
    if (!cartItem) return res.status(404).json({ error: 'Cart item not found.' });
    if (!cartItem.is_active) return res.status(400).json({ error: 'This product is no longer available.' });
    if (quantity > cartItem.stock_quantity) return res.status(400).json({ error: `Only ${cartItem.stock_quantity} unit(s) available for "${cartItem.name}".` });
    await execute('UPDATE cart_items SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [quantity, cartItem.id]);
    return res.json({ message: 'Cart updated.', ...await buildCartPayload(req.user.id) });
  } catch (err) { console.error('Update cart error:', err); return res.status(500).json({ error: 'Unable to update cart quantity.' }); }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await execute('DELETE FROM cart_items WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
    if ((result.changes ?? result.rowCount ?? 0) === 0) return res.status(404).json({ error: 'Cart item not found.' });
    return res.json({ message: 'Item removed from cart.', ...await buildCartPayload(req.user.id) });
  } catch (err) { console.error('Remove cart error:', err); return res.status(500).json({ error: 'Unable to remove item from cart.' }); }
});

export default router;
export { buildCartPayload };
