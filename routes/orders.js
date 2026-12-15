import express from 'express';
import { rows, row, execute, insert, transaction } from '../database/driver.js';
import { requireAuth } from '../middleware/auth.js';
import { checkoutValidation, handleValidationErrors } from '../middleware/validation.js';
import { CANCELLABLE_STATUSES, OFFLINE_PAYMENT_METHODS } from '../config/constants.js';
import { buildPreparedOrderFromCart, deductOrderStockInTx, enrichOrder, generateOrderNumber, getLatestPaymentForOrder, maybeSaveDeliveryAddress, restoreOrderStockInTx } from '../services/orderService.js';

const router = express.Router();
router.use(requireAuth);

router.post('/', checkoutValidation, handleValidationErrors, async (req, res) => {
  try {
    const { customer_name, customer_email, customer_phone, shipping_address, city, state, pin_code, payment_method, payment_submethod } = req.body;
    if (!OFFLINE_PAYMENT_METHODS.includes(payment_method)) return res.status(400).json({ error: 'Only Cash on Delivery is available right now.' });
    const order = await transaction(async (tx) => {
      const { preparedItems, subtotal, discountAmount, shippingCharge, totalAmount } = await buildPreparedOrderFromCart(req.user.id, tx);
      const orderNumber = generateOrderNumber();
      const orderResult = await tx.insert(`INSERT INTO orders (order_number, user_id, customer_name, customer_email, customer_phone, shipping_address, city, state, pin_code, payment_method, payment_submethod, payment_status, stock_deducted, subtotal, discount_amount, shipping_charge, total_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COD_PENDING', 0, ?, ?, ?, ?, 'Confirmed')`, [orderNumber, req.user.id, customer_name.trim(), customer_email.trim().toLowerCase(), customer_phone.trim(), shipping_address.trim(), city.trim(), state.trim(), pin_code.trim(), payment_method, (payment_submethod || '').trim(), subtotal, discountAmount, shippingCharge, totalAmount]);
      const orderId = orderResult.lastInsertRowid;
      for (const item of preparedItems) await tx.execute('INSERT INTO order_items (order_id, product_id, product_name, product_image, unit_price, quantity, subtotal) VALUES (?, ?, ?, ?, ?, ?, ?)', [orderId, item.product_id, item.product_name, item.product_image, item.unit_price, item.quantity, item.subtotal]);
      await deductOrderStockInTx(orderId, tx);
      await tx.execute(`INSERT INTO payments (order_id, user_id, payment_gateway, payment_method, payment_submethod, amount, currency, payment_status, transaction_reference) VALUES (?, ?, 'OFFLINE', ?, ?, ?, 'INR', 'COD_PENDING', ?)`, [orderId, req.user.id, payment_method, (payment_submethod || '').trim(), totalAmount, `${payment_method}-${orderNumber}`]);
      await maybeSaveDeliveryAddress(req.user.id, req.body, tx);
      await tx.execute('DELETE FROM cart_items WHERE user_id = ?', [req.user.id]);
      const createdOrder = await tx.row('SELECT * FROM orders WHERE id = ?', [orderId]);
      const items = await tx.rows('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
      const latestPayment = await getLatestPaymentForOrder(orderId, tx);
      return enrichOrder(createdOrder, items, latestPayment);
    });
    return res.status(201).json({ message: 'Order confirmed successfully.', order });
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    console.error('Create order error:', err);
    return res.status(500).json({ error: 'Unable to place order. Please try again.' });
  }
});

router.get('/', async (req, res) => {
  try {
    const orders = await rows('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC', [req.user.id]);
    if (!orders.length) return res.json({ orders: [] });
    const ids = orders.map((o) => o.id);
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');
    const itemSql = process.env.DATABASE_URL ? `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC` : `SELECT * FROM order_items WHERE order_id IN (${ids.map(() => '?').join(', ')}) ORDER BY id ASC`;
    const paymentSql = process.env.DATABASE_URL ? `SELECT * FROM payments WHERE order_id IN (${placeholders}) ORDER BY id DESC` : `SELECT * FROM payments WHERE order_id IN (${ids.map(() => '?').join(', ')}) ORDER BY id DESC`;
    const [allItems, allPayments] = await Promise.all([rows(itemSql, ids), rows(paymentSql, ids)]);
    const itemsByOrder = new Map(); const latestPaymentByOrder = new Map();
    for (const item of allItems) { if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []); itemsByOrder.get(item.order_id).push(item); }
    for (const pay of allPayments) if (!latestPaymentByOrder.has(pay.order_id)) latestPaymentByOrder.set(pay.order_id, pay);
    const enriched = await Promise.all(orders.map((o) => enrichOrder(o, itemsByOrder.get(o.id) || [], latestPaymentByOrder.get(o.id) || null)));
    return res.json({ orders: enriched });
  } catch (err) { console.error('List orders error:', err); return res.status(500).json({ error: 'Unable to load your orders.' }); }
});

router.get('/:id', async (req, res) => {
  try {
    const idParam = req.params.id; const isNumeric = /^\d+$/.test(idParam);
    const order = await row(`SELECT * FROM orders WHERE ${isNumeric ? 'id = ?' : 'order_number = ?'} AND user_id = ?`, [isNumeric ? Number(idParam) : idParam, req.user.id]);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    const [items, payments] = await Promise.all([rows('SELECT * FROM order_items WHERE order_id = ?', [order.id]), rows('SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC', [order.id])]);
    const enriched = await enrichOrder(order, items, payments[0] || null);
    return res.json({ order: { ...enriched, payments } });
  } catch (err) { console.error('Get order details error:', err); return res.status(500).json({ error: 'Unable to load order details.' }); }
});

router.patch('/:id/cancel', async (req, res) => {
  try {
    const idParam = req.params.id; const isNumeric = /^\d+$/.test(idParam);
    const order = await transaction(async (tx) => {
      const found = await tx.row(`SELECT * FROM orders WHERE ${isNumeric ? 'id = ?' : 'order_number = ?'} AND user_id = ?`, [isNumeric ? Number(idParam) : idParam, req.user.id]);
      if (!found) { const err = new Error('Order not found.'); err.statusCode = 404; throw err; }
      if (!CANCELLABLE_STATUSES.includes(found.status)) { const err = new Error(`Orders with status "${found.status}" cannot be cancelled.`); err.statusCode = 400; throw err; }
      const nextPayStatus = found.payment_status === 'PAID' || found.payment_status === 'REFUNDED' ? found.payment_status : 'CANCELLED';
      await tx.execute("UPDATE orders SET status = 'Cancelled', payment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [nextPayStatus, found.id]);
      await tx.execute("UPDATE payments SET payment_status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP WHERE order_id = ? AND payment_status IN ('CREATED', 'PENDING', 'COD_PENDING', 'UNPAID')", [found.id]);
      await restoreOrderStockInTx(found.id, tx);
      const updated = await tx.row('SELECT * FROM orders WHERE id = ?', [found.id]);
      const items = await tx.rows('SELECT * FROM order_items WHERE order_id = ?', [found.id]);
      return enrichOrder(updated, items, await getLatestPaymentForOrder(found.id, tx));
    });
    return res.json({ message: 'Order cancelled and inventory updated.', order });
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    console.error('Cancel order error:', err); return res.status(500).json({ error: 'Unable to cancel order.' });
  }
});

export default router;
