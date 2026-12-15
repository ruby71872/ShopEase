import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { body } from 'express-validator';
import { rows as pgRows, row as pgRow, execute as pgExecute, insert as pgInsert, transaction } from '../database/driver.js';
import { requireAdmin } from '../middleware/admin.js';
import { applySessionCookiePolicy } from '../middleware/sessionPolicy.js';
import { uploadProductImage, persistProductImage } from '../middleware/upload.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  loginValidation,
  registerValidation,
  productValidation,
  profileValidation,
  passwordChangeValidation,
  handleValidationErrors,
} from '../middleware/validation.js';
import {
  ALL_PAYMENT_METHODS,
  LOW_STOCK_THRESHOLD,
  ORDER_STATUSES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUSES,
} from '../config/constants.js';
import { formatProduct } from './products.js';
import { deductOrderStockInTx, restoreOrderStockInTx } from '../services/orderService.js';

const router = express.Router();

const adminAuthLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many administrator sign-in attempts. Please try again later.',
});

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function establishAdminSession(req, user) {
  return new Promise((resolve, reject) => {
    const existingCsrf = req.session?.csrfToken || crypto.randomBytes(32).toString('hex');
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = user.id;
      req.session.userRole = 'admin';
      req.session.csrfToken = existingCsrf;
      applySessionCookiePolicy(req, 12 * 60 * 60 * 1000);
      req.session.save((saveErr) => {
        if (saveErr) return reject(saveErr);
        resolve(existingCsrf);
      });
    });
  });
}

async function getNeedsAdminSetup() {
  const envConfigured = Boolean((process.env.ADMIN_EMAIL || '').trim() && (process.env.ADMIN_PASSWORD || '').trim());
  if (envConfigured) return false;
  const adminCount = Number((await pgRow("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")).count);
  return adminCount === 0;
}

function handleMulterUpload(req, res, next) {
  uploadProductImage.single('image_file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Image upload failed.' });
    }
    next();
  });
}

// Public admin auth / initial setup endpoints
router.get('/setup-status', async (_req, res) => {
  try { return res.json({ needsSetup: await getNeedsAdminSetup() }); }
  catch (err) { console.error('Admin setup status error:', err); return res.status(500).json({ error: 'Unable to check administrator setup.' }); }
});

router.post('/setup', adminAuthLimiter, registerValidation, handleValidationErrors, async (req, res) => {
  try {
    if (!(await getNeedsAdminSetup())) {
      return res.status(403).json({ error: 'Initial administrator account has already been configured.' });
    }

    const { full_name, email, phone, password } = req.body;
    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);

    const adminUser = await transaction(async (tx) => {
      const count = Number((await tx.row("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")).count);
      if (count > 0) {
        const err = new Error('Administrator account already exists.');
        err.statusCode = 403;
        throw err;
      }
      const existingEmail = await tx.row('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
      if (existingEmail) {
        const err = new Error('An account with this email already exists.');
        err.statusCode = 409;
        throw err;
      }
      const result = await tx.insert(`
        INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
        VALUES (?, ?, ?, ?, 'admin', 1)
      `, [full_name.trim(), normalizedEmail, phone.trim(), passwordHash]);
      return tx.row('SELECT id, full_name, email, phone, role, created_at FROM users WHERE id = ?', [result.lastInsertRowid]);
    });

    const csrfToken = await establishAdminSession(req, adminUser);
    return res.status(201).json({
      message: 'Administrator account created and signed in.',
      user: adminUser,
      csrfToken,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('Admin setup error:', err);
    return res.status(500).json({ error: 'Unable to complete administrator setup.' });
  }
});

router.post('/login', adminAuthLimiter, loginValidation, handleValidationErrors, async (req, res) => {
  try {
    const normalizedEmail = req.body.email.trim().toLowerCase();
    const user = await pgRow('SELECT * FROM users WHERE email = ?', [normalizedEmail]);

    if (!user || user.role !== 'admin') {
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }
    if (!Boolean(user.is_active)) {
      return res.status(403).json({ error: 'Administrator account is inactive.' });
    }

    const valid = await bcrypt.compare(req.body.password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    const csrfToken = await establishAdminSession(req, user);
    return res.json({
      message: 'Signed in to Admin Console.',
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        created_at: user.created_at,
      },
      csrfToken,
    });
  } catch (err) {
    console.error('Admin login error:', err);
    return res.status(500).json({ error: 'Unable to sign in.' });
  }
});

// Protect all remaining admin APIs
router.use(requireAdmin);

router.get('/dashboard', async (_req, res) => {
  try {
    const revenueRow = await pgRow("SELECT COALESCE(SUM(total_amount), 0) AS total_revenue, COUNT(*) AS total_orders FROM orders WHERE status != 'Cancelled'");
    const allOrders = await pgRow('SELECT COUNT(*) AS count FROM orders');
    const pendingOrders = await pgRow("SELECT COUNT(*) AS count FROM orders WHERE status IN ('Pending', 'Confirmed', 'Processing')");
    const customers = await pgRow("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'");
    const products = await pgRow('SELECT COUNT(*) AS count FROM products WHERE is_active = 1');
    const lowStock = await pgRow('SELECT COUNT(*) AS count FROM products WHERE is_active = 1 AND stock_quantity <= ?', [LOW_STOCK_THRESHOLD]);

    const recentOrders = await pgRows(`
      SELECT id, order_number, customer_name, customer_email, total_amount, status, created_at
      FROM orders ORDER BY created_at DESC, id DESC LIMIT 6
    `);
    const popularProducts = await pgRows(`
      SELECT p.id, p.name, p.sku, p.price, p.discount_price, p.stock_quantity, p.image_url,
        COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN oi.quantity ELSE 0 END), 0) AS units_sold,
        COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN oi.subtotal ELSE 0 END), 0) AS revenue
      FROM products p
      LEFT JOIN order_items oi ON oi.product_id = p.id
      LEFT JOIN orders o ON oi.order_id = o.id
      WHERE p.is_active = 1
      GROUP BY p.id
      ORDER BY units_sold DESC, p.is_bestseller DESC, p.rating DESC LIMIT 5
    `);
    const recentCustomers = await pgRows(`
      SELECT id, full_name, email, phone, is_active, created_at FROM users
      WHERE role = 'customer' ORDER BY created_at DESC, id DESC LIMIT 5
    `);
    const inventoryAlerts = await pgRows(`
      SELECT p.id, p.name, p.sku, p.stock_quantity, c.name AS category_name
      FROM products p JOIN categories c ON p.category_id = c.id
      WHERE p.is_active = 1 AND p.stock_quantity <= ?
      ORDER BY p.stock_quantity ASC, p.id ASC LIMIT 8
    `, [LOW_STOCK_THRESHOLD]);
    const dailySales = await pgRows(`
      SELECT created_at::date AS day, COUNT(*) AS orders, COALESCE(SUM(total_amount), 0) AS revenue
      FROM orders WHERE status != 'Cancelled' AND created_at >= NOW() - INTERVAL '6 days'
      GROUP BY created_at::date ORDER BY day ASC
    `);
    const paymentStats = await pgRow(`
      SELECT
        0::numeric AS online_collected,
        COALESCE(SUM(CASE WHEN payment_gateway = 'OFFLINE' AND payment_status = 'SUCCESS' THEN amount ELSE 0 END), 0) AS cod_collected,
        COALESCE(SUM(CASE WHEN payment_gateway = 'OFFLINE' AND payment_status IN ('COD_PENDING', 'UNPAID') THEN amount ELSE 0 END), 0) AS cod_pending,
        COALESCE(SUM(CASE WHEN payment_status = 'REFUNDED' THEN refund_amount ELSE 0 END), 0) AS total_refunded
      FROM payments
    `);

    return res.json({
      stats: {
        total_revenue: Number(revenueRow.total_revenue),
        total_orders: Number(allOrders.count),
        pending_orders: Number(pendingOrders.count),
        total_customers: Number(customers.count),
        total_products: Number(products.count),
        low_stock_products: Number(lowStock.count),
        online_collected: 0,
        cod_collected: Number(paymentStats.cod_collected),
        cod_pending: Number(paymentStats.cod_pending),
        total_refunded: Number(paymentStats.total_refunded),
      },
      daily_sales: dailySales,
      recent_orders: recentOrders,
      popular_products: popularProducts,
      recent_customers: recentCustomers,
      inventory_alerts: inventoryAlerts,
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    return res.status(500).json({ error: 'Unable to load dashboard analytics.' });
  }
});

// Product Management
router.get('/products', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const category = (req.query.category || '').trim();
    const stockFilter = (req.query.stock || '').trim();

    const conditions = [];
    const params = [];

    if (q) {
      const pattern = `%${q}%`;
      conditions.push('(p.name LIKE ? OR p.brand LIKE ? OR p.sku LIKE ?)');
      params.push(pattern, pattern, pattern);
    }
    if (category && /^\d+$/.test(category)) {
      conditions.push('p.category_id = ?');
      params.push(Number(category));
    }
    if (stockFilter === 'low') {
      conditions.push('p.stock_quantity > 0 AND p.stock_quantity <= ?');
      params.push(LOW_STOCK_THRESHOLD);
    } else if (stockFilter === 'out') {
      conditions.push('p.stock_quantity = 0');
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const productRows = await pgRows(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p JOIN categories c ON p.category_id = c.id
      ${where} ORDER BY p.created_at DESC, p.id DESC
    `, params);

    return res.json({ products: productRows.map(formatProduct) });
  } catch (err) {
    console.error('Admin list products error:', err);
    return res.status(500).json({ error: 'Unable to load products.' });
  }
});

router.get('/products/:id', async (req, res) => {
  try {
    const productRow = await pgRow(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p JOIN categories c ON p.category_id = c.id WHERE p.id = ?
    `, [Number(req.params.id)]);

    if (!productRow) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    return res.json({ product: formatProduct(productRow) });
  } catch (err) {
    console.error('Admin get product error:', err);
    return res.status(500).json({ error: 'Unable to load product.' });
  }
});

router.post('/products', handleMulterUpload, productValidation, handleValidationErrors, async (req, res) => {
  try {
    const {
      name,
      description,
      price,
      discount_price,
      category_id,
      stock_quantity,
      rating,
      brand,
      sku,
      image_url,
      specifications,
      is_featured,
      is_trending,
      is_bestseller,
    } = req.body;

    const category = await pgRow('SELECT id FROM categories WHERE id = ?', [Number(category_id)]);
    if (!category) {
      return res.status(400).json({ error: 'Selected category does not exist.' });
    }

    const normalizedSku = sku.trim().toUpperCase();
    const existingSku = await pgRow('SELECT id FROM products WHERE sku = ?', [normalizedSku]);
    if (existingSku) {
      return res.status(409).json({ error: `SKU "${normalizedSku}" is already assigned to another product.` });
    }

    let finalImageUrl = '/images/products/default-product.svg';
    if (req.file) {
      finalImageUrl = await persistProductImage(req.file);
    } else if (image_url && image_url.trim()) {
      const candidate = image_url.trim();
      if (candidate.startsWith('/') || /^https?:\/\//i.test(candidate)) {
        finalImageUrl = candidate;
      }
    }

    let parsedSpecs = {};
    if (specifications) {
      try {
        parsedSpecs = typeof specifications === 'string' ? JSON.parse(specifications) : specifications;
      } catch {
        parsedSpecs = {};
      }
    }

    const baseSlug = slugify(name) || `product-${Date.now()}`;
    let finalSlug = baseSlug;
    let suffix = 1;
    while (await pgRow('SELECT id FROM products WHERE slug = ?', [finalSlug])) {
      finalSlug = `${baseSlug}-${suffix++}`;
    }

    const result = await pgInsert(`
      INSERT INTO products (
        name, slug, description, price, discount_price, category_id,
        image_url, gallery_images, stock_quantity, rating, brand, sku,
        specifications, is_featured, is_trending, is_bestseller, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `, [name.trim(), finalSlug, description.trim(), Number(price), discount_price !== '' && discount_price !== undefined && discount_price !== null ? Number(discount_price) : null, Number(category_id), finalImageUrl, JSON.stringify([finalImageUrl]), Number(stock_quantity), rating !== '' && rating !== undefined && rating !== null ? Number(rating) : 4.5, brand.trim(), normalizedSku, JSON.stringify(parsedSpecs), is_featured === 'true' || is_featured === true || is_featured === '1' ? 1 : 0, is_trending === 'true' || is_trending === true || is_trending === '1' ? 1 : 0, is_bestseller === 'true' || is_bestseller === true || is_bestseller === '1' ? 1 : 0]);

    const created = await pgRow(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p JOIN categories c ON p.category_id = c.id
      WHERE p.id = ?
    `, [result.lastInsertRowid]);

    return res.status(201).json({
      message: 'Product created successfully.',
      product: formatProduct(created),
    });
  } catch (err) {
    console.error('Admin create product error:', err);
    return res.status(500).json({ error: 'Unable to create product.' });
  }
});

router.put('/products/:id', handleMulterUpload, productValidation, handleValidationErrors, async (req, res) => {
  try {
    const productId = Number(req.params.id);
    const existing = await pgRow('SELECT * FROM products WHERE id = ?', [productId]);
    if (!existing) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const {
      name,
      description,
      price,
      discount_price,
      category_id,
      stock_quantity,
      rating,
      brand,
      sku,
      image_url,
      specifications,
      is_featured,
      is_trending,
      is_bestseller,
      is_active,
    } = req.body;

    const normalizedSku = sku.trim().toUpperCase();
    const skuOwner = await pgRow('SELECT id FROM products WHERE sku = ? AND id != ?', [normalizedSku, productId]);
    if (skuOwner) {
      return res.status(409).json({ error: `SKU "${normalizedSku}" is already used by another product.` });
    }

    let finalImageUrl = existing.image_url;
    if (req.file) {
      finalImageUrl = await persistProductImage(req.file);
    } else if (image_url && image_url.trim()) {
      const candidate = image_url.trim();
      if (candidate.startsWith('/') || /^https?:\/\//i.test(candidate)) {
        finalImageUrl = candidate;
      }
    }

    let parsedSpecs = {};
    if (specifications) {
      try {
        parsedSpecs = typeof specifications === 'string' ? JSON.parse(specifications) : specifications;
      } catch {
        parsedSpecs = {};
      }
    } else {
      try {
        parsedSpecs = JSON.parse(existing.specifications || '{}');
      } catch {
        parsedSpecs = {};
      }
    }

    const activeFlag =
      is_active === undefined
        ? existing.is_active
        : is_active === 'true' || is_active === true || is_active === '1'
        ? 1
        : 0;

    await pgExecute(`
      UPDATE products SET
        name = ?, description = ?, price = ?, discount_price = ?, category_id = ?,
        image_url = ?, gallery_images = ?, stock_quantity = ?, rating = ?, brand = ?, sku = ?,
        specifications = ?, is_featured = ?, is_trending = ?, is_bestseller = ?, is_active = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [name.trim(), description.trim(), Number(price), discount_price !== '' && discount_price !== undefined && discount_price !== null ? Number(discount_price) : null, Number(category_id), finalImageUrl, JSON.stringify([finalImageUrl]), Number(stock_quantity), rating !== '' && rating !== undefined && rating !== null ? Number(rating) : existing.rating, brand.trim(), normalizedSku, JSON.stringify(parsedSpecs), is_featured === 'true' || is_featured === true || is_featured === '1' ? 1 : 0, is_trending === 'true' || is_trending === true || is_trending === '1' ? 1 : 0, is_bestseller === 'true' || is_bestseller === true || is_bestseller === '1' ? 1 : 0, activeFlag, productId]);

    const updated = await pgRow(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p JOIN categories c ON p.category_id = c.id
      WHERE p.id = ?
    `, [productId]);

    return res.json({
      message: 'Product updated successfully.',
      product: formatProduct(updated),
    });
  } catch (err) {
    console.error('Admin update product error:', err);
    return res.status(500).json({ error: 'Unable to update product.' });
  }
});

router.delete('/products/:id', async (req, res) => {
  try {
    const productId = Number(req.params.id);
    const existing = await pgRow('SELECT id, name FROM products WHERE id = ?', [productId]);
    if (!existing) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const orderCount = Number((await pgRow('SELECT COUNT(*) AS count FROM order_items WHERE product_id = ?', [productId])).count);
    if (orderCount > 0) {
      await pgExecute('UPDATE products SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [productId]);
      await pgExecute('DELETE FROM cart_items WHERE product_id = ?', [productId]);
      return res.json({
        archived: true,
        message: `"${existing.name}" has existing order history, so it was deactivated and hidden from the storefront.`,
      });
    }

    await pgExecute('DELETE FROM products WHERE id = ?', [productId]);
    return res.json({
      archived: false,
      message: `"${existing.name}" deleted permanently.`,
    });
  } catch (err) {
    console.error('Admin delete product error:', err);
    return res.status(500).json({ error: 'Unable to delete product.' });
  }
});

// Category Management
router.get('/categories', async (_req, res) => {
  try {
    const categories = await pgRows(`
      SELECT c.*, COUNT(p.id) AS product_count
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id
      ORDER BY c.id ASC
    `, []);
    return res.json({ categories });
  } catch (err) {
    console.error('Admin categories error:', err);
    return res.status(500).json({ error: 'Unable to load categories.' });
  }
});

router.post(
  '/categories',
  [
    body('name').trim().isLength({ min: 2, max: 60 }).withMessage('Category name must be 2–60 characters.'),
    body('description').optional().trim().isLength({ max: 300 }),
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const name = req.body.name.trim();
      const description = (req.body.description || '').trim();
      const slug = slugify(name);

      const exists = await pgRow('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) OR slug = ?', [name, slug]);
      if (exists) {
        return res.status(409).json({ error: 'A category with this name already exists.' });
      }

      const result = await pgInsert(`
        INSERT INTO categories (name, slug, description, image_url)
        VALUES (?, ?, ?, '/images/products/default-product.svg')
      `, [name, slug, description]);

      const created = await pgRow('SELECT * FROM categories WHERE id = ?', [result.lastInsertRowid]);
      return res.status(201).json({ message: 'Category added.', category: created });
    } catch (err) {
      console.error('Create category error:', err);
      return res.status(500).json({ error: 'Unable to create category.' });
    }
  }
);

router.put(
  '/categories/:id',
  [
    body('name').trim().isLength({ min: 2, max: 60 }).withMessage('Category name must be 2–60 characters.'),
    body('description').optional().trim().isLength({ max: 300 }),
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const catId = Number(req.params.id);
      const existing = await pgRow('SELECT id FROM categories WHERE id = ?', [catId]);
      if (!existing) {
        return res.status(404).json({ error: 'Category not found.' });
      }

      const name = req.body.name.trim();
      const description = (req.body.description || '').trim();
      const slug = slugify(name);

      const dup = await pgRow('SELECT id FROM categories WHERE (LOWER(name) = LOWER(?) OR slug = ?) AND id != ?', [name, slug, catId]);
      if (dup) {
        return res.status(409).json({ error: 'Another category already uses this name.' });
      }

      await pgExecute('UPDATE categories SET name = ?, slug = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [name, slug, description, catId]);

      const updated = await pgRow('SELECT * FROM categories WHERE id = ?', [catId]);
      return res.json({ message: 'Category updated.', category: updated });
    } catch (err) {
      console.error('Update category error:', err);
      return res.status(500).json({ error: 'Unable to update category.' });
    }
  }
);

router.delete('/categories/:id', async (req, res) => {
  try {
    const catId = Number(req.params.id);
    const prodCount = Number((await pgRow('SELECT COUNT(*) AS count FROM products WHERE category_id = ?', [catId])).count);
    if (prodCount > 0) {
      return res.status(400).json({
        error: `Cannot delete category because ${prodCount} product(s) belong to it. Reassign those products first.`,
      });
    }
    const result = await pgExecute('DELETE FROM categories WHERE id = ?', [catId]);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    return res.json({ message: 'Category deleted.' });
  } catch (err) {
    console.error('Delete category error:', err);
    return res.status(500).json({ error: 'Unable to delete category.' });
  }
});

// Order Management
router.get('/orders', async (req, res) => {
  try {
    const status = (req.query.status || '').trim();
    const q = (req.query.q || '').trim();

    const conditions = [];
    const params = [];

    if (status && ORDER_STATUSES.includes(status)) {
      conditions.push('o.status = ?');
      params.push(status);
    }
    if (q) {
      const pattern = `%${q}%`;
      conditions.push('(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_email LIKE ?)');
      params.push(pattern, pattern, pattern);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orders = await pgRows(`
      SELECT o.*, u.full_name AS account_name
      FROM orders o
      LEFT JOIN users u ON o.user_id = u.id
      ${where}
      ORDER BY o.created_at DESC, o.id DESC
    `, params);

    const enrichedOrders = await Promise.all(orders.map(async (o) => {
      const [pay, items] = await Promise.all([
        pgRow('SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1', [o.id]),
        pgRows('SELECT * FROM order_items WHERE order_id = ?', [o.id]),
      ]);
      return { ...o, payment_method_label: PAYMENT_METHOD_LABELS[o.payment_method] || o.payment_method, transaction_reference: pay?.transaction_reference || null, gateway_payment_id: pay?.gateway_payment_id || null, latest_payment: pay, items };
    }));
    return res.json({ orders: enrichedOrders });
  } catch (err) {
    console.error('Admin orders error:', err);
    return res.status(500).json({ error: 'Unable to load orders.' });
  }
});

router.get('/orders/:id', async (req, res) => {
  try {
    const order = await pgRow('SELECT * FROM orders WHERE id = ?', [Number(req.params.id)]);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const items = await pgRows('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
    const payments = await pgRows('SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC', [order.id]);
    return res.json({
      order: {
        ...order,
        payment_method_label: PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method,
        transaction_reference: payments[0]?.transaction_reference || null,
        latest_payment: payments[0] || null,
        payments,
        items,
      },
    });
  } catch (err) {
    console.error('Admin order detail error:', err);
    return res.status(500).json({ error: 'Unable to load order.' });
  }
});

router.put(
  '/orders/:id/status',
  [body('status').isIn(ORDER_STATUSES).withMessage('Invalid order status.')],
  handleValidationErrors,
  async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const nextStatus = req.body.status;

      const updated = await transaction(async (tx) => {
        const order = await tx.row('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) {
          const err = new Error('Order not found.');
          err.statusCode = 404;
          throw err;
        }

        if (order.status === nextStatus) {
          return order;
        }

        if (order.status !== 'Cancelled' && nextStatus === 'Cancelled') {
          await restoreOrderStockInTx(order.id, tx);
        } else if (order.status === 'Cancelled' && nextStatus !== 'Cancelled') {
          await deductOrderStockInTx(order.id, tx);
        }

        await tx.execute('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [nextStatus, order.id]);

        return tx.row('SELECT * FROM orders WHERE id = ?', [order.id]);
      });

      const items = await pgRows('SELECT * FROM order_items WHERE order_id = ?', [updated.id]);
      return res.json({
        message: `Order ${updated.order_number} updated to ${updated.status}.`,
        order: { ...updated, items },
      });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('Update order status error:', err);
      return res.status(500).json({ error: 'Unable to update order status.' });
    }
  }
);

// Customer Management
router.get('/customers', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const params = [];
    let searchClause = '';
    if (q) {
      const pattern = `%${q}%`;
      searchClause = 'AND (u.full_name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)';
      params.push(pattern, pattern, pattern);
    }

    const customers = await pgRows(`
      SELECT
        u.id, u.full_name, u.email, u.phone, u.is_active, u.created_at,
        COUNT(o.id) AS order_count,
        COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN o.total_amount ELSE 0 END), 0) AS total_spent
      FROM users u
      LEFT JOIN orders o ON o.user_id = u.id
      WHERE u.role = 'customer' ${searchClause}
      GROUP BY u.id
      ORDER BY u.created_at DESC, u.id DESC
    `, params);

    return res.json({ customers });
  } catch (err) {
    console.error('Admin customers error:', err);
    return res.status(500).json({ error: 'Unable to load customers.' });
  }
});

router.get('/customers/:id', async (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const customer = await pgRow(`
      SELECT id, full_name, email, phone, is_active, created_at
      FROM users WHERE id = ? AND role = 'customer'
    `, [customerId]);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found.' });
    }
    const orders = await pgRows('SELECT id, order_number, total_amount, status, payment_method, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC', [customerId]);
    const addresses = await pgRows('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC', [customerId]);

    return res.json({ customer, orders, addresses });
  } catch (err) {
    console.error('Admin customer detail error:', err);
    return res.status(500).json({ error: 'Unable to load customer details.' });
  }
});

router.patch(
  '/customers/:id/status',
  [body('is_active').isBoolean().withMessage('is_active must be boolean.')],
  handleValidationErrors,
  async (req, res) => {
    try {
      const customerId = Number(req.params.id);
      const target = await pgRow("SELECT id, full_name, role FROM users WHERE id = ? AND role = 'customer'", [customerId]);
      if (!target) {
        return res.status(404).json({ error: 'Customer not found.' });
      }
      const nextActive = req.body.is_active ? 1 : 0;
      await pgExecute('UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [nextActive, customerId]);
      return res.json({
        message: `${target.full_name} account ${nextActive ? 'activated' : 'deactivated'}.`,
        is_active: Boolean(nextActive),
      });
    } catch (err) {
      console.error('Toggle customer status error:', err);
      return res.status(500).json({ error: 'Unable to update customer status.' });
    }
  }
);

// Inventory Management
router.get('/inventory', async (req, res) => {
  try {
    const filter = (req.query.filter || '').trim();
    let where = '';
    if (filter === 'low') {
      where = `WHERE p.stock_quantity > 0 AND p.stock_quantity <= ${LOW_STOCK_THRESHOLD}`;
    } else if (filter === 'out') {
      where = 'WHERE p.stock_quantity = 0';
    }

    const items = await pgRows(`
      SELECT p.id, p.name, p.sku, p.brand, p.price, p.discount_price, p.stock_quantity, p.is_active, p.image_url, c.name AS category_name
      FROM products p
      JOIN categories c ON p.category_id = c.id
      ${where}
      ORDER BY p.stock_quantity ASC, p.name ASC
    `, []);

    return res.json({
      items,
      low_stock_threshold: LOW_STOCK_THRESHOLD,
    });
  } catch (err) {
    console.error('Admin inventory error:', err);
    return res.status(500).json({ error: 'Unable to load inventory.' });
  }
});

router.patch(
  '/inventory/:id',
  [body('stock_quantity').isInt({ min: 0 }).withMessage('Stock quantity must be 0 or greater.')],
  handleValidationErrors,
  async (req, res) => {
    try {
      const productId = Number(req.params.id);
      const stockQty = Number(req.body.stock_quantity);
      const result = await pgExecute('UPDATE products SET stock_quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [stockQty, productId]);
      if (result.changes === 0) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      return res.json({ message: 'Inventory updated.', stock_quantity: stockQty });
    } catch (err) {
      console.error('Update inventory error:', err);
      return res.status(500).json({ error: 'Unable to update stock.' });
    }
  }
);

// Sales Reports
router.get('/reports', async (_req, res) => {
  try {
    const totals = await pgRow(`
      SELECT
        COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total_amount ELSE 0 END), 0) AS total_sales,
        COUNT(*) AS total_orders,
        COUNT(CASE WHEN status != 'Cancelled' THEN 1 END) AS active_orders,
        COUNT(CASE WHEN status = 'Delivered' THEN 1 END) AS delivered_orders,
        COUNT(CASE WHEN status = 'Cancelled' THEN 1 END) AS cancelled_orders,
        COALESCE(AVG(CASE WHEN status != 'Cancelled' THEN total_amount END), 0) AS avg_order_value
      FROM orders
    `, []);

    const dailySales = await pgRows(`
      SELECT
        created_at::date AS date,
        COUNT(*) AS orders,
        COALESCE(SUM(total_amount), 0) AS revenue
      FROM orders
      WHERE status != 'Cancelled' AND created_at >= CURRENT_DATE - INTERVAL '13 days'
      GROUP BY created_at::date
      ORDER BY date ASC
    `, []);

    const monthlySales = await pgRows(`
      SELECT
        TO_CHAR(created_at, 'YYYY-MM') AS month,
        COUNT(*) AS orders,
        COALESCE(SUM(total_amount), 0) AS revenue
      FROM orders
      WHERE status != 'Cancelled'
      GROUP BY TO_CHAR(created_at, 'YYYY-MM')
      ORDER BY month DESC
      LIMIT 12
    `, []);

    const statusBreakdown = await pgRows(`
      SELECT status, COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS amount
      FROM orders
      GROUP BY status
    `, []);

    const bestSellers = await pgRows(`
      SELECT
        oi.product_id,
        oi.product_name,
        p.sku,
        c.name AS category_name,
        SUM(oi.quantity) AS units_sold,
        SUM(oi.subtotal) AS revenue
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      LEFT JOIN products p ON oi.product_id = p.id
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE o.status != 'Cancelled'
      GROUP BY oi.product_id, oi.product_name, p.sku, c.name
      ORDER BY units_sold DESC, revenue DESC
      LIMIT 10
    `, []);

    const categorySales = await pgRows(`
      SELECT
        c.name AS category_name,
        COALESCE(SUM(oi.quantity), 0) AS units_sold,
        COALESCE(SUM(oi.subtotal), 0) AS revenue
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      LEFT JOIN order_items oi ON oi.product_id = p.id
      LEFT JOIN orders o ON oi.order_id = o.id AND o.status != 'Cancelled'
      GROUP BY c.id
      ORDER BY revenue DESC
    `, []);

    return res.json({
      totals,
      daily_sales: dailySales,
      monthly_sales: monthlySales.reverse(),
      status_breakdown: statusBreakdown,
      best_sellers: bestSellers,
      category_sales: categorySales,
    });
  } catch (err) {
    console.error('Admin reports error:', err);
    return res.status(500).json({ error: 'Unable to generate sales reports.' });
  }
});

// Payment Management & Refunds
router.get('/payments', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const method = (req.query.method || '').trim();
    const status = (req.query.status || '').trim();

    const conditions = [];
    const params = [];

    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        '(p.transaction_reference LIKE ? OR p.gateway_payment_id LIKE ? OR p.gateway_order_id LIKE ? OR o.order_number LIKE ? OR o.customer_name LIKE ?)'
      );
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (method && ALL_PAYMENT_METHODS.includes(method)) {
      conditions.push('p.payment_method = ?');
      params.push(method);
    }
    if (status && PAYMENT_STATUSES.includes(status)) {
      conditions.push('p.payment_status = ?');
      params.push(status);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await pgRows(`
      SELECT
        p.*,
        o.order_number,
        o.customer_name,
        o.customer_email,
        o.status AS order_status,
        o.payment_status AS order_payment_status
      FROM payments p
      JOIN orders o ON p.order_id = o.id
      ${where}
      ORDER BY p.created_at DESC, p.id DESC
    `, params);

    const payments = rows.map((row) => ({
      ...row,
      payment_method_label: PAYMENT_METHOD_LABELS[row.payment_method] || row.payment_method,
    }));

    const summary = await pgRow(`
      SELECT
        0::numeric AS online_collected,
        COALESCE(SUM(CASE WHEN payment_gateway = 'OFFLINE' AND payment_status = 'SUCCESS' THEN amount ELSE 0 END), 0) AS cod_collected,
        COALESCE(SUM(CASE WHEN payment_gateway = 'OFFLINE' AND payment_status IN ('COD_PENDING', 'UNPAID') THEN amount ELSE 0 END), 0) AS cod_pending,
        COUNT(CASE WHEN payment_status = 'FAILED' THEN 1 END) AS failed_count,
        COUNT(CASE WHEN payment_status IN ('CREATED', 'PENDING') THEN 1 END) AS pending_count,
        COALESCE(SUM(CASE WHEN payment_status = 'REFUNDED' THEN refund_amount ELSE 0 END), 0) AS refunded_total
      FROM payments
    `, []);

    return res.json({ payments, summary });
  } catch (err) {
    console.error('Admin list payments error:', err);
    return res.status(500).json({ error: 'Unable to load payment transactions.' });
  }
});

router.post('/payments/:id/collect-cod', async (req, res) => {
  try {
    const paymentId = Number(req.params.id);
    const updated = await transaction(async (tx) => {
      const payment = await tx.row('SELECT * FROM payments WHERE id = ?', [paymentId]);
      if (!payment) {
        const err = new Error('Payment record not found.');
        err.statusCode = 404;
        throw err;
      }
      if (payment.payment_gateway !== 'OFFLINE') {
        const err = new Error('Only Cash on Delivery / Pay on Delivery transactions can be marked collected manually.');
        err.statusCode = 400;
        throw err;
      }
      if (payment.payment_status === 'SUCCESS') {
        return payment;
      }
      if (!['COD_PENDING', 'UNPAID'].includes(payment.payment_status)) {
        const err = new Error(`Cannot collect payment in status "${payment.payment_status}".`);
        err.statusCode = 400;
        throw err;
      }

      await tx.execute(`
        UPDATE payments SET
          payment_status = 'SUCCESS',
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `, [payment.id]);

      await tx.execute(`
        UPDATE orders SET
          payment_status = 'PAID',
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `, [payment.order_id]);

      return await tx.row('SELECT * FROM payments WHERE id = ?', [payment.id]);
    });
    return res.json({
      message: 'Offline payment marked as collected.',
      payment: updated,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('Admin COD collect error:', err);
    return res.status(500).json({ error: 'Unable to mark COD payment as collected.' });
  }
});


// Admin Profile
router.get('/profile', async (req, res) => {
  return res.json({ user: req.user });
});

router.put('/profile', profileValidation, handleValidationErrors, async (req, res) => {
  try {
    const { full_name, email, phone } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const dup = await pgRow('SELECT id FROM users WHERE email = ? AND id != ?', [normalizedEmail, req.user.id]);
    if (dup) {
      return res.status(409).json({ error: 'Email is already in use by another account.' });
    }

    await pgExecute('UPDATE users SET full_name = ?, email = ?, phone = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [full_name.trim(), normalizedEmail, phone.trim(), req.user.id]);

    const updated = await pgRow('SELECT id, full_name, email, phone, role, created_at FROM users WHERE id = ?', [req.user.id]);

    return res.json({ message: 'Admin profile updated.', user: updated });
  } catch (err) {
    console.error('Admin profile update error:', err);
    return res.status(500).json({ error: 'Unable to update admin profile.' });
  }
});

router.put('/profile/password', passwordChangeValidation, handleValidationErrors, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    const record = await pgRow('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const valid = await bcrypt.compare(current_password, record.password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    const newHash = await bcrypt.hash(new_password, 12);
    await pgExecute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newHash, req.user.id]);
    return res.json({ message: 'Administrator password updated.' });
  } catch (err) {
    console.error('Admin password error:', err);
    return res.status(500).json({ error: 'Unable to update password.' });
  }
});

export default router;
