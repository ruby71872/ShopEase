import crypto from 'crypto';
import { rows, row, execute, insert, transaction } from '../database/driver.js';
import {
  CANCELLABLE_STATUSES,
  FREE_SHIPPING_THRESHOLD,
  ONLINE_PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  RETRYABLE_PAYMENT_STATUSES,
  STANDARD_SHIPPING_CHARGE,
} from '../config/constants.js';

export function generateOrderNumber() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `SE-${y}${m}${d}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

export async function buildPreparedOrderFromCart(userId, tx = { rows }) {
  const cartItems = await tx.rows(`
    SELECT ci.id AS cart_item_id, ci.product_id, ci.quantity, p.name, p.price,
      p.discount_price, p.image_url, p.stock_quantity, p.is_active
    FROM cart_items ci JOIN products p ON ci.product_id = p.id WHERE ci.user_id = ?
  `, [userId]);
  if (!cartItems.length) { const err = new Error('Your shopping cart is empty.'); err.statusCode = 400; throw err; }
  let mrpTotal = 0; let subtotal = 0;
  const preparedItems = cartItems.map((item) => {
    if (!item.is_active) { const err = new Error(`"${item.name}" is no longer available.`); err.statusCode = 400; throw err; }
    if (item.stock_quantity < item.quantity) { const err = new Error(`Insufficient stock for "${item.name}". Available: ${item.stock_quantity}, requested: ${item.quantity}.`); err.statusCode = 400; throw err; }
    const unitPrice = item.discount_price !== null && item.discount_price !== undefined ? Number(item.discount_price) : Number(item.price);
    const itemSubtotal = unitPrice * item.quantity;
    mrpTotal += Number(item.price) * item.quantity; subtotal += itemSubtotal;
    return { product_id: item.product_id, product_name: item.name, product_image: item.image_url, unit_price: unitPrice, quantity: item.quantity, subtotal: itemSubtotal };
  });
  const discountAmount = Math.max(0, mrpTotal - subtotal);
  const shippingCharge = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_CHARGE;
  return { preparedItems, mrpTotal, subtotal, discountAmount, shippingCharge, totalAmount: subtotal + shippingCharge };
}

export async function verifyOrderStockAvailable(orderId, tx = { rows }) {
  const items = await tx.rows(`SELECT oi.product_id, oi.product_name, oi.quantity, p.stock_quantity, p.is_active FROM order_items oi JOIN products p ON oi.product_id = p.id WHERE oi.order_id = ?`, [orderId]);
  if (!items.length) { const err = new Error('Order has no line items.'); err.statusCode = 400; throw err; }
  for (const item of items) {
    if (!item.is_active) { const err = new Error(`"${item.product_name}" is no longer available.`); err.statusCode = 400; throw err; }
    if (item.stock_quantity < item.quantity) { const err = new Error(`Insufficient stock for "${item.product_name}". Available: ${item.stock_quantity}, needed: ${item.quantity}.`); err.statusCode = 409; throw err; }
  }
}

export async function deductOrderStockInTx(orderId, tx = { row, rows, execute }) {
  const order = await tx.row('SELECT id, stock_deducted FROM orders WHERE id = ?', [orderId]);
  if (!order || Number(order.stock_deducted) === 1) return false;
  const items = await tx.rows('SELECT product_id, product_name, quantity FROM order_items WHERE order_id = ?', [orderId]);
  for (const item of items) {
    const result = await tx.execute('UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND stock_quantity >= ?', [item.quantity, item.product_id, item.quantity]);
    if (!result.changes) { const err = new Error(`Insufficient stock for "${item.product_name}" while confirming order.`); err.statusCode = 409; throw err; }
  }
  await tx.execute('UPDATE orders SET stock_deducted = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [orderId]);
  return true;
}

export async function restoreOrderStockInTx(orderId, tx = { row, rows, execute }) {
  const order = await tx.row('SELECT id, stock_deducted FROM orders WHERE id = ?', [orderId]);
  if (!order || Number(order.stock_deducted) === 0) return false;
  const items = await tx.rows('SELECT product_id, quantity FROM order_items WHERE order_id = ?', [orderId]);
  for (const item of items) await tx.execute('UPDATE products SET stock_quantity = stock_quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [item.quantity, item.product_id]);
  await tx.execute('UPDATE orders SET stock_deducted = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [orderId]);
  return true;
}

export async function maybeSaveDeliveryAddress(userId, body, tx = { row, execute }) {
  if (!body.save_address) return;
  const existing = await tx.row('SELECT COUNT(*) AS count FROM addresses WHERE user_id = ?', [userId]);
  await tx.execute(`INSERT INTO addresses (user_id, label, full_name, phone, address_line, city, state, pin_code, is_default) VALUES (?, 'Delivery', ?, ?, ?, ?, ?, ?, ?)`, [userId, body.customer_name.trim(), body.customer_phone.trim(), body.shipping_address.trim(), body.city.trim(), body.state.trim(), body.pin_code.trim(), Number(existing?.count || 0) === 0 ? 1 : 0]);
}

export async function markOnlinePaymentSuccess({ paymentId, gatewayPaymentId, gatewaySignature = '', transactionReference, rawEvent = '' }) {
  return transaction(async (tx) => {
    const payment = await tx.row('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (!payment) { const err = new Error('Payment record not found.'); err.statusCode = 404; throw err; }
    const order = await tx.row('SELECT * FROM orders WHERE id = ?', [payment.order_id]);
    if (!order) { const err = new Error('Associated order not found.'); err.statusCode = 404; throw err; }
    if (payment.payment_status === 'SUCCESS' || payment.payment_status === 'REFUNDED') return { alreadyProcessed: true, order, payment };
    if (gatewayPaymentId) {
      const conflict = await tx.row('SELECT id FROM payments WHERE gateway_payment_id = ? AND id != ?', [gatewayPaymentId, payment.id]);
      if (conflict) { const err = new Error('Duplicate gateway payment ID detected.'); err.statusCode = 409; throw err; }
    }
    if (Number(order.stock_deducted) === 0) await deductOrderStockInTx(order.id, tx);
    const finalTxnRef = transactionReference || gatewayPaymentId || payment.transaction_reference;
    await tx.execute(`UPDATE payments SET gateway_payment_id = COALESCE(?, gateway_payment_id), gateway_signature = CASE WHEN ? != '' THEN ? ELSE gateway_signature END, transaction_reference = COALESCE(?, transaction_reference), payment_status = 'SUCCESS', failure_reason = '', raw_event = CASE WHEN ? != '' THEN ? ELSE raw_event END, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [gatewayPaymentId || null, gatewaySignature, gatewaySignature, finalTxnRef || null, rawEvent, rawEvent, payment.id]);
    await tx.execute(`UPDATE payments SET payment_status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP WHERE order_id = ? AND id != ? AND payment_status IN ('CREATED', 'PENDING')`, [order.id, payment.id]);
    const nextOrderStatus = order.status === 'Pending' ? 'Confirmed' : order.status;
    await tx.execute("UPDATE orders SET payment_status = 'PAID', status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [nextOrderStatus, order.id]);
    await tx.execute('DELETE FROM cart_items WHERE user_id = ?', [order.user_id]);
    return { alreadyProcessed: false, order: await tx.row('SELECT * FROM orders WHERE id = ?', [order.id]), payment: await tx.row('SELECT * FROM payments WHERE id = ?', [payment.id]) };
  });
}

export async function getLatestPaymentForOrder(orderId, tx = { row }) {
  return (await tx.row('SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1', [orderId])) || null;
}

export async function enrichOrder(order, items, latestPayment) {
  const pay = latestPayment || await getLatestPaymentForOrder(order.id);
  const isOnline = ONLINE_PAYMENT_METHODS.includes(order.payment_method);
  const effectivePayStatus = order.payment_status || (pay ? pay.payment_status : 'COD_PENDING');
  return { ...order, payment_method_label: PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method, payment_status: effectivePayStatus, transaction_reference: pay?.transaction_reference || null, gateway_order_id: pay?.gateway_order_id || null, gateway_payment_id: pay?.gateway_payment_id || null, refund_id: pay?.refund_id || null, refund_amount: pay?.refund_amount || 0, latest_payment: pay, can_cancel: CANCELLABLE_STATUSES.includes(order.status), can_retry_payment: isOnline && order.status !== 'Cancelled' && RETRYABLE_PAYMENT_STATUSES.includes(effectivePayStatus), items };
}
