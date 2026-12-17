import express from 'express';
import { body } from 'express-validator';
import { rows, row, execute } from '../database/driver.js';
import { handleValidationErrors } from '../middleware/validation.js';

const router = express.Router();

function formatProduct(row) {
  if (!row) return null;
  let gallery = [];
  let specs = {};
  try {
    gallery = JSON.parse(row.gallery_images || '[]');
  } catch {
    gallery = [];
  }
  try {
    specs = JSON.parse(row.specifications || '{}');
  } catch {
    specs = {};
  }
  const effectivePrice = row.discount_price !== null && row.discount_price !== undefined ? row.discount_price : row.price;
  const discountPercent =
    row.discount_price !== null && row.discount_price !== undefined && row.price > 0
      ? Math.round(((row.price - row.discount_price) / row.price) * 100)
      : 0;

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    price: Number(row.price),
    discount_price: row.discount_price !== null && row.discount_price !== undefined ? Number(row.discount_price) : null,
    effective_price: Number(effectivePrice),
    discount_percent: discountPercent,
    category_id: row.category_id,
    category_name: row.category_name,
    category_slug: row.category_slug,
    image_url: row.image_url,
    gallery_images: gallery.length > 0 ? gallery : [row.image_url],
    stock_quantity: Number(row.stock_quantity),
    rating: Number(row.rating),
    brand: row.brand,
    sku: row.sku,
    specifications: specs,
    is_featured: Boolean(row.is_featured),
    is_trending: Boolean(row.is_trending),
    is_bestseller: Boolean(row.is_bestseller),
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
  };
}

router.get('/categories', async (_req, res) => {
  try {
    const categories = await rows(`
      SELECT
        c.id, c.name, c.slug, c.description, c.image_url,
        COUNT(CASE WHEN p.is_active = 1 THEN 1 END) AS product_count
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id
      ORDER BY c.id ASC
    `);
 const brands = await rows(`
    SELECT MIN(TRIM(brand)) AS name, COUNT(*) AS product_count
    FROM products
    WHERE is_active = 1 AND TRIM(brand) != ''
    GROUP BY LOWER(TRIM(brand))
    ORDER BY LOWER(TRIM(brand)) ASC
`);
    return res.json({ categories, brands });
  } catch (err) {
    console.error('Categories fetch error:', err);
    return res.status(500).json({ error: 'Unable to load categories.' });
  }
});

router.get('/products/search', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const limit = Math.min(24, Math.max(1, parseInt(req.query.limit || '10', 10) || 10));
    if (!q) {
      return res.json({ products: [] });
    }
    const pattern = `%${q}%`;
    const resultRows = await rows(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p
      JOIN categories c ON p.category_id = c.id
      WHERE p.is_active = 1
        AND (p.name LIKE ? OR p.brand LIKE ? OR p.description LIKE ? OR p.sku LIKE ? OR c.name LIKE ?)
      ORDER BY p.is_featured DESC, p.rating DESC
      LIMIT ?
    `, [pattern, pattern, pattern, pattern, pattern, limit]);

    return res.json({ products: resultRows.map(formatProduct) });
  } catch (err) {
    console.error('Search error:', err);
    return res.status(500).json({ error: 'Search failed.' });
  }
});

router.get('/products', async (req, res) => {
  try {
    const {
      q = '',
      category = '',
      brand = '',
      minPrice = '',
      maxPrice = '',
      minDiscount = '',
      inStock = '',
      sort = 'newest',
      featured = '',
      trending = '',
      bestseller = '',
      offers = '',
      page = '1',
      limit = '12',
    } = req.query;

    const conditions = ['p.is_active = 1'];
    const params = [];

    if (q.trim()) {
      const pattern = `%${q.trim()}%`;
      conditions.push('(p.name LIKE ? OR p.brand LIKE ? OR p.description LIKE ? OR p.sku LIKE ?)');
      params.push(pattern, pattern, pattern, pattern);
    }

    if (category.trim()) {
      if (/^\d+$/.test(category.trim())) {
        conditions.push('p.category_id = ?');
        params.push(Number(category.trim()));
      } else {
        conditions.push('c.slug = ?');
        params.push(category.trim());
      }
    }

    if (brand.trim()) {
      const brands = brand
        .split(',')
        .map((b) => b.trim().toLowerCase())
        .filter(Boolean);
      if (brands.length === 1) {
        conditions.push('LOWER(p.brand) = ?');
        params.push(brands[0]);
      } else if (brands.length > 1) {
        conditions.push(`LOWER(p.brand) IN (${brands.map(() => '?').join(', ')})`);
        params.push(...brands);
      }
    }

    if (minPrice !== '' && !Number.isNaN(Number(minPrice))) {
      conditions.push('COALESCE(p.discount_price, p.price) >= ?');
      params.push(Number(minPrice));
    }

    if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
      conditions.push('COALESCE(p.discount_price, p.price) <= ?');
      params.push(Number(maxPrice));
    }

    if (minDiscount !== '' && !Number.isNaN(Number(minDiscount)) && Number(minDiscount) > 0) {
      conditions.push(
        'p.discount_price IS NOT NULL AND p.price > 0 AND ((p.price - p.discount_price) * 100.0 / p.price) >= ?'
      );
      params.push(Number(minDiscount));
    }

    if (inStock === 'true' || inStock === '1') {
      conditions.push('p.stock_quantity > 0');
    }

    if (featured === 'true' || featured === '1') conditions.push('p.is_featured = 1');
    if (trending === 'true' || trending === '1') conditions.push('p.is_trending = 1');
    if (bestseller === 'true' || bestseller === '1') conditions.push('p.is_bestseller = 1');
    if (offers === 'true' || offers === '1') conditions.push('p.discount_price IS NOT NULL');

    const sortMap = {
      newest: 'p.created_at DESC, p.id DESC',
      price_asc: 'COALESCE(p.discount_price, p.price) ASC',
      price_desc: 'COALESCE(p.discount_price, p.price) DESC',
      rating: 'p.rating DESC, p.id DESC',
      popular: 'p.is_bestseller DESC, p.rating DESC',
      discount_desc:
        'CASE WHEN p.discount_price IS NOT NULL AND p.price > 0 THEN ((p.price - p.discount_price) * 100.0 / p.price) ELSE 0 END DESC, p.id DESC',
    };
    const orderBy = sortMap[sort] || sortMap.newest;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(48, Math.max(1, parseInt(limit, 10) || 12));
    const offset = (pageNum - 1) * limitNum;

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const total = (await row(`
      SELECT COUNT(*) AS count
      FROM products p
      JOIN categories c ON p.category_id = c.id
      ${whereClause}
    `, params)).count;

    const resultRows = await rows(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p
      JOIN categories c ON p.category_id = c.id
      ${whereClause}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `, [...params, limitNum, offset]);

    return res.json({
      products: resultRows.map(formatProduct),
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    });
  } catch (err) {
    console.error('Products fetch error:', err);
    return res.status(500).json({ error: 'Unable to load products.' });
  }
});

router.get('/products/:id', async (req, res) => {
  try {
    const idParam = req.params.id;
    const isNumeric = /^\d+$/.test(idParam);
    const productRow = await row(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p
      JOIN categories c ON p.category_id = c.id
      WHERE ${isNumeric ? 'p.id = ?' : 'p.slug = ?'} AND p.is_active = 1
    `, [isNumeric ? Number(idParam) : idParam]);

    if (!productRow) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const relatedRows = await rows(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p
      JOIN categories c ON p.category_id = c.id
      WHERE p.category_id = ? AND p.id != ? AND p.is_active = 1
      ORDER BY p.is_featured DESC, p.rating DESC
      LIMIT 4
    `, [productRow.category_id, productRow.id]);

    return res.json({
      product: formatProduct(productRow),
      related: relatedRows.map(formatProduct),
    });
  } catch (err) {
    console.error('Product detail error:', err);
    return res.status(500).json({ error: 'Unable to load product details.' });
  }
});

router.post(
  '/newsletter',
  [body('email').trim().isEmail().withMessage('Please enter a valid email address.').normalizeEmail()],
  handleValidationErrors,
  async (req, res) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      const exists = await row('SELECT id FROM newsletter_subscribers WHERE email = ?', [email]);
      if (exists) {
        return res.json({ message: 'You are already subscribed to ShopEase updates.' });
      }
      await execute('INSERT INTO newsletter_subscribers (email) VALUES (?)', [email]);
      return res.status(201).json({ message: 'Subscribed successfully. Welcome to ShopEase.' });
    } catch (err) {
      console.error('Newsletter error:', err);
      return res.status(500).json({ error: 'Unable to subscribe right now.' });
    }
  }
);

router.post(
  '/contact',
  [
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Name is required (2–80 characters).'),
    body('email').trim().isEmail().withMessage('Valid email is required.').normalizeEmail(),
    body('subject').trim().isLength({ min: 3, max: 140 }).withMessage('Subject is required.'),
    body('message').trim().isLength({ min: 10, max: 2000 }).withMessage('Message must be at least 10 characters.'),
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const { name, email, subject, message } = req.body;
      await execute(`
        INSERT INTO contact_messages (name, email, subject, message)
        VALUES (?, ?, ?, ?)
      `, [name.trim(), email.trim().toLowerCase(), subject.trim(), message.trim()]);
      return res.status(201).json({ message: 'Thank you for contacting ShopEase. Our team will respond shortly.' });
    } catch (err) {
      console.error('Contact form error:', err);
      return res.status(500).json({ error: 'Unable to send message right now.' });
    }
  }
);

export default router;
export { formatProduct };
