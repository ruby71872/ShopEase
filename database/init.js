import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import db from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SEED_CATEGORIES = [
  {
    name: 'Electronics',
    slug: 'electronics',
    description: 'Wireless audio, wearables, smart workspaces, and precision tech essentials.',
    image_url: '/images/products/wireless-headphones.webp',
  },
  {
    name: 'Fashion',
    slug: 'fashion',
    description: 'Curated everyday outerwear, seasonal staples, and tailored silhouettes.',
    image_url: '/images/products/denim-jacket.webp',
  },
  {
    name: "Men's Clothing",
    slug: 'mens-clothing',
    description: 'Breathable cotton shirting, raw denim, and structured menswear.',
    image_url: '/images/products/oxford-shirt.webp',
  },
  {
    name: "Women's Clothing",
    slug: 'womens-clothing',
    description: 'Draped linen dresses, knitwear, and effortless contemporary tailoring.',
    image_url: '/images/products/linen-trench.webp',
  },
  {
    name: 'Accessories',
    slug: 'accessories',
    description: 'Minimalist leather goods, titanium timepieces, and everyday carry.',
    image_url: '/images/products/leather-tote.webp',
  },
  {
    name: 'Home & Kitchen',
    slug: 'home-kitchen',
    description: 'Pour-over coffee ware, ceramic tableware, and warm ambient lighting.',
    image_url: '/images/products/ceramic-kettle.webp',
  },
  {
    name: 'Beauty & Personal Care',
    slug: 'beauty-personal-care',
    description: 'Botanical skincare serums, mineral sunscreens, and clean grooming rituals.',
    image_url: '/images/products/botanical-serum.webp',
  },
];

const SEED_PRODUCTS = [
  {
    name: 'Aether ANC Wireless Headphones',
    slug: 'aether-anc-wireless-headphones',
    description: 'Precision-tuned 40mm dynamic drivers paired with hybrid active noise cancellation, memory-foam ear cushions, and 45-hour USB-C battery life in an anodized aluminum frame.',
    price: 7499,
    discount_price: 5999,
    category_slug: 'electronics',
    image_url: '/images/products/wireless-headphones.webp',
    gallery_images: ['/images/products/wireless-headphones.webp', '/images/hero-lifestyle.webp'],
    stock_quantity: 28,
    rating: 4.8,
    brand: 'Aether Audio',
    sku: 'SE-ELEC-101',
    specifications: {
      Driver: '40mm Neodymium Dynamic',
      Battery: '45 Hours (ANC On)',
      Connectivity: 'Bluetooth 5.3 + USB-C Audio',
      Weight: '254g',
      Warranty: '2 Years Manufacturer',
    },
    is_featured: 1,
    is_trending: 1,
    is_bestseller: 1,
  },
  {
    name: 'Chrono Ti-200 Smartwatch',
    slug: 'chrono-ti-200-smartwatch',
    description: 'Grade-5 brushed titanium case with sapphire crystal AMOLED display, dual-band GPS, continuous heart-rate telemetry, and a breathable woven nylon loop.',
    price: 12999,
    discount_price: 10499,
    category_slug: 'electronics',
    image_url: '/images/products/smartwatch-pro.webp',
    gallery_images: ['/images/products/smartwatch-pro.webp'],
    stock_quantity: 19,
    rating: 4.9,
    brand: 'ChronoLab',
    sku: 'SE-ELEC-102',
    specifications: {
      Display: '1.43-inch AMOLED Sapphire',
      Case: '44mm Brushed Titanium',
      WaterResistance: '5 ATM / 50m',
      BatteryLife: '14 Days Typical Use',
      Strap: '22mm Woven Charcoal Nylon',
    },
    is_featured: 1,
    is_trending: 1,
    is_bestseller: 0,
  },
  {
    name: 'Keycraft Tactile Mechanical Keyboard',
    slug: 'keycraft-tactile-mechanical-keyboard',
    description: 'Compact 75% gasket-mounted wireless mechanical keyboard machined from solid CNC aluminum with hot-swappable tactile switches and double-shot PBT keycaps.',
    price: 6499,
    discount_price: 5499,
    category_slug: 'electronics',
    image_url: '/images/products/mechanical-keyboard.webp',
    gallery_images: ['/images/products/mechanical-keyboard.webp'],
    stock_quantity: 8,
    rating: 4.7,
    brand: 'Keycraft',
    sku: 'SE-ELEC-103',
    specifications: {
      Layout: '75% Compact (84 Keys)',
      Switches: 'Hot-Swappable Tactile Brown',
      Chassis: 'CNC Anodized Aluminum',
      Connection: '2.4GHz / Bluetooth / USB-C',
    },
    is_featured: 0,
    is_trending: 1,
    is_bestseller: 0,
  },
  {
    name: 'Kuro Selvedge Indigo Denim Jacket',
    slug: 'kuro-selvedge-indigo-denim-jacket',
    description: 'Cut from 13.5oz Japanese rope-dyed indigo selvedge denim with copper tack buttons, double-pleated front placket, and reinforced felled seams.',
    price: 4999,
    discount_price: 3999,
    category_slug: 'fashion',
    image_url: '/images/products/denim-jacket.webp',
    gallery_images: ['/images/products/denim-jacket.webp', '/images/hero-lifestyle.webp'],
    stock_quantity: 34,
    rating: 4.8,
    brand: 'Atelier Kuro',
    sku: 'SE-FASH-201',
    specifications: {
      Fabric: '100% Cotton 13.5oz Selvedge Denim',
      Fit: 'Structured Boxy Fit',
      Hardware: 'Antique Copper Shank Buttons',
      Care: 'Cold Wash Inside Out',
    },
    is_featured: 1,
    is_trending: 0,
    is_bestseller: 1,
  },
  {
    name: 'Merino Ribbed Crewneck Knit',
    slug: 'merino-ribbed-crewneck-knit',
    description: 'Fine-gauge extra-long-staple Australian merino wool sweater featuring saddle shoulders, dense Fisherman ribbing, and breathable year-round warmth.',
    price: 3799,
    discount_price: null,
    category_slug: 'fashion',
    image_url: '/images/products/merino-knit.svg',
    gallery_images: ['/images/products/merino-knit.svg'],
    stock_quantity: 22,
    rating: 4.6,
    brand: 'Nordic Loom',
    sku: 'SE-FASH-202',
    specifications: {
      Material: '100% Extra-Fine Merino Wool',
      Weight: '7-Gauge Midweight Knit',
      Origin: 'Ethically Sourced Wool',
    },
    is_featured: 0,
    is_trending: 1,
    is_bestseller: 0,
  },
  {
    name: 'Tailored Organic Oxford Shirt',
    slug: 'tailored-organic-oxford-shirt',
    description: 'Crisp garment-washed organic cotton Oxford cloth button-down with mother-of-pearl buttons, softly rolled collar, and split back yoke.',
    price: 2499,
    discount_price: 1999,
    category_slug: 'mens-clothing',
    image_url: '/images/products/oxford-shirt.webp',
    gallery_images: ['/images/products/oxford-shirt.webp'],
    stock_quantity: 45,
    rating: 4.7,
    brand: 'Savile & Co.',
    sku: 'SE-MENS-301',
    specifications: {
      Fabric: '100% Organic Cotton Oxford',
      Collar: 'Button-Down Soft Roll',
      Fit: 'Modern Tailored',
    },
    is_featured: 1,
    is_trending: 0,
    is_bestseller: 1,
  },
  {
    name: 'Relaxed Pleated Chino Trousers',
    slug: 'relaxed-pleated-chino-trousers',
    description: 'High-twist cotton twill trousers crafted with single front pleats, horn-style buttons, and a clean tapered leg for studio-to-evening versatility.',
    price: 2899,
    discount_price: 2399,
    category_slug: 'mens-clothing',
    image_url: '/images/products/chino-trousers.svg',
    gallery_images: ['/images/products/chino-trousers.svg'],
    stock_quantity: 9,
    rating: 4.5,
    brand: 'Savile & Co.',
    sku: 'SE-MENS-302',
    specifications: {
      Fabric: '98% Cotton Twill, 2% Elastane',
      Rise: 'Mid-High Rise',
      Pockets: '2 Slant Front, 2 Welt Back',
    },
    is_featured: 0,
    is_trending: 0,
    is_bestseller: 1,
  },
  {
    name: 'Belted European Linen Trench Coat',
    slug: 'belted-european-linen-trench-coat',
    description: 'Fluid double-breasted trench tailored in heavyweight Belgian linen-cotton blend with storm flap, horn buttons, and removable waist tie.',
    price: 5899,
    discount_price: 4699,
    category_slug: 'womens-clothing',
    image_url: '/images/products/linen-trench.webp',
    gallery_images: ['/images/products/linen-trench.webp'],
    stock_quantity: 16,
    rating: 4.9,
    brand: 'Maison Clara',
    sku: 'SE-WMNS-401',
    specifications: {
      Fabric: '65% Belgian Linen, 35% Combed Cotton',
      Lining: 'Half-Lined Cupro',
      Length: 'Below-Knee Midi',
    },
    is_featured: 1,
    is_trending: 1,
    is_bestseller: 1,
  },
  {
    name: 'Silk-Modal Draped Wrap Blouse',
    slug: 'silk-modal-draped-wrap-blouse',
    description: 'Lustrous mulberry silk and modal blend wrap blouse featuring French cuffs, delicate tonal stitching, and an adjustable interior waist tie.',
    price: 3299,
    discount_price: 2699,
    category_slug: 'womens-clothing',
    image_url: '/images/products/wrap-blouse.svg',
    gallery_images: ['/images/products/wrap-blouse.svg'],
    stock_quantity: 25,
    rating: 4.7,
    brand: 'Maison Clara',
    sku: 'SE-WMNS-402',
    specifications: {
      Material: '55% Mulberry Silk, 45% Tencel Modal',
      Fit: 'Relaxed Wrap Silhouette',
      Care: 'Dry Clean or Gentle Hand Wash',
    },
    is_featured: 0,
    is_trending: 1,
    is_bestseller: 0,
  },
  {
    name: 'Full-Grain Vegetable-Tanned Tote',
    slug: 'full-grain-vegetable-tanned-tote',
    description: 'Structured everyday carryall handcrafted from full-grain vegetable-tanned saddle leather with a padded 15-inch laptop sleeve and brass rivets.',
    price: 5499,
    discount_price: 4499,
    category_slug: 'accessories',
    image_url: '/images/products/leather-tote.webp',
    gallery_images: ['/images/products/leather-tote.webp'],
    stock_quantity: 14,
    rating: 4.8,
    brand: 'Kanso Goods',
    sku: 'SE-ACCS-501',
    specifications: {
      Leather: 'Full-Grain Vegetable-Tanned Hide',
      Capacity: 'Fits up to 15-inch Laptop',
      Dimensions: '38cm × 30cm × 13cm',
    },
    is_featured: 1,
    is_trending: 0,
    is_bestseller: 1,
  },
  {
    name: 'Polarized Acetate Frame Sunglasses',
    slug: 'polarized-acetate-frame-sunglasses',
    description: 'Hand-finished Italian cellulose acetate frames fitted with CR-39 polarized UV400 lenses and five-barrel stainless steel optical hinges.',
    price: 2699,
    discount_price: null,
    category_slug: 'accessories',
    image_url: '/images/products/acetate-sunglasses.webp',
    gallery_images: ['/images/products/acetate-sunglasses.webp'],
    stock_quantity: 7,
    rating: 4.6,
    brand: 'Optik Studio',
    sku: 'SE-ACCS-502',
    specifications: {
      Frame: 'Plant-Based Cellulose Acetate',
      Lens: 'Polarized UV400 Anti-Reflective',
      Included: 'Hard Case & Microfiber Cloth',
    },
    is_featured: 0,
    is_trending: 1,
    is_bestseller: 0,
  },
  {
    name: 'Alabaster Gooseneck Pour-Over Kettle',
    slug: 'alabaster-gooseneck-pour-over-kettle',
    description: 'Precision temperature-control electric gooseneck kettle in matte alabaster ceramic finish with sculpted walnut handle and counterbalanced pour spout.',
    price: 4299,
    discount_price: 3599,
    category_slug: 'home-kitchen',
    image_url: '/images/products/ceramic-kettle.webp',
    gallery_images: ['/images/products/ceramic-kettle.webp', '/images/hero-lifestyle.webp'],
    stock_quantity: 21,
    rating: 4.9,
    brand: 'Kinto & Hearth',
    sku: 'SE-HOME-601',
    specifications: {
      Capacity: '900ml Stainless Steel Core',
      Handle: 'Solid oiled American Walnut',
      Heating: '1200W Fast PID Boil',
      Control: '1°C Step Temperature Hold',
    },
    is_featured: 1,
    is_trending: 1,
    is_bestseller: 1,
  },
  {
    name: 'Stoneware 4-Piece Mug & Carafe Set',
    slug: 'stoneware-4-piece-mug-carafe-set',
    description: 'Wheel-thrown speckled stoneware pour-over carafe and matching cups finished in reactive satin glaze, dishwasher and microwave safe.',
    price: 2199,
    discount_price: 1799,
    category_slug: 'home-kitchen',
    image_url: '/images/products/stoneware-set.webp',
    gallery_images: ['/images/products/stoneware-set.webp'],
    stock_quantity: 31,
    rating: 4.7,
    brand: 'Kinto & Hearth',
    sku: 'SE-HOME-602',
    specifications: {
      Material: 'Kiln-Fired Speckled Stoneware',
      SetIncludes: '1 Carafe (600ml) + 3 Mugs',
      Care: 'Dishwasher Safe',
    },
    is_featured: 0,
    is_trending: 0,
    is_bestseller: 0,
  },
  {
    name: 'Botanical Rosehip & Jojoba Facial Serum',
    slug: 'botanical-rosehip-jojoba-facial-serum',
    description: 'Cold-pressed organic rosehip seed, golden jojoba, and sea buckthorn oil complex bottled in UV-protective frosted amber glass for deep barrier hydration.',
    price: 1899,
    discount_price: 1499,
    category_slug: 'beauty-personal-care',
    image_url: '/images/products/botanical-serum.webp',
    gallery_images: ['/images/products/botanical-serum.webp'],
    stock_quantity: 42,
    rating: 4.9,
    brand: 'Verdant Apothecary',
    sku: 'SE-BETY-701',
    specifications: {
      Volume: '30ml / 1.0 fl oz',
      KeyActives: 'Cold-Pressed Rosehip, Squalane, Vitamin E',
      Formulation: 'Fragrance-Free, Vegan, Cruelty-Free',
    },
    is_featured: 1,
    is_trending: 1,
    is_bestseller: 1,
  },
  {
    name: 'Mineral Sheer Daily SPF 50 Fluid',
    slug: 'mineral-sheer-daily-spf-50-fluid',
    description: 'Lightweight non-nano zinc oxide sunscreen enriched with niacinamide and centella asiatica that absorbs cleanly with zero white cast.',
    price: 1299,
    discount_price: 1099,
    category_slug: 'beauty-personal-care',
    image_url: '/images/products/mineral-spf.svg',
    gallery_images: ['/images/products/mineral-spf.svg'],
    stock_quantity: 6,
    rating: 4.8,
    brand: 'Verdant Apothecary',
    sku: 'SE-BETY-702',
    specifications: {
      Volume: '50ml / 1.7 fl oz',
      Protection: 'Broad Spectrum SPF 50 PA++++',
      Finish: 'Natural Satin',
    },
    is_featured: 0,
    is_trending: 1,
    is_bestseller: 1,
  },
];

async function initializePostgresDatabase() {
  const { postgresPool } = await import('../config/postgres.js');
  const schemaPath = path.resolve(__dirname, '..', 'supabase', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await postgresPool.query(schemaSql);

  const client = await postgresPool.connect();
  try {
    await client.query('BEGIN');

    const legacyOrders = (await client.query(`
      SELECT o.* FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      WHERE p.id IS NULL
    `)).rows;
    for (const ord of legacyOrders) {
      const payStatus = ord.status === 'Cancelled' ? 'CANCELLED' : ord.status === 'Delivered' ? 'SUCCESS' : 'COD_PENDING';
      await client.query(`
        INSERT INTO payments (
          order_id, user_id, payment_gateway, payment_method, payment_submethod,
          amount, currency, payment_status, transaction_reference
        ) VALUES ($1, $2, 'OFFLINE', $3, $4, $5, 'INR', $6, $7)
      `, [ord.id, ord.user_id, ord.payment_method || 'COD', ord.payment_submethod || '', ord.total_amount, payStatus, `COD-LEGACY-${ord.order_number}`]);
    }

    const categoryCount = Number((await client.query('SELECT COUNT(*) AS count FROM categories')).rows[0].count);
    if (categoryCount === 0) {
      for (const cat of SEED_CATEGORIES) {
        await client.query(`
          INSERT INTO categories (name, slug, description, image_url)
          VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING
        `, [cat.name, cat.slug, cat.description, cat.image_url]);
      }
    }

    const productCount = Number((await client.query('SELECT COUNT(*) AS count FROM products')).rows[0].count);
    if (productCount === 0) {
      for (const product of SEED_PRODUCTS) {
        const category = (await client.query('SELECT id FROM categories WHERE slug = $1', [product.category_slug])).rows[0];
        if (!category) continue;
        await client.query(`
          INSERT INTO products (
            name, slug, description, price, discount_price, category_id,
            image_url, gallery_images, stock_quantity, rating, brand, sku,
            specifications, is_featured, is_trending, is_bestseller, is_active
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13::jsonb, $14, $15, $16, 1)
          ON CONFLICT (sku) DO NOTHING
        `, [product.name, product.slug, product.description, product.price, product.discount_price, category.id,
          product.image_url, JSON.stringify(product.gallery_images), product.stock_quantity, product.rating, product.brand,
          product.sku, JSON.stringify(product.specifications), product.is_featured, product.is_trending, product.is_bestseller]);
      }
    } else {
      for (const cat of SEED_CATEGORIES.filter((item) => item.image_url.endsWith('.webp'))) {
        await client.query("UPDATE categories SET image_url = $1 WHERE slug = $2 AND image_url LIKE '%.svg'", [cat.image_url, cat.slug]);
      }
      for (const product of SEED_PRODUCTS.filter((item) => item.image_url.endsWith('.webp'))) {
        await client.query("UPDATE products SET image_url = $1, gallery_images = $2::jsonb WHERE sku = $3 AND image_url LIKE '%.svg'", [product.image_url, JSON.stringify(product.gallery_images), product.sku]);
      }
    }

    const envAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const envAdminPassword = process.env.ADMIN_PASSWORD || '';
    const envAdminName = (process.env.ADMIN_NAME || 'ShopEase Administrator').trim();
    if (envAdminEmail && envAdminPassword) {
      const existingAdmin = (await client.query('SELECT id FROM users WHERE email = $1', [envAdminEmail])).rows[0];
      const hash = await bcrypt.hash(envAdminPassword, 12);
      if (!existingAdmin) {
        await client.query(`INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
          VALUES ($1, $2, $3, $4, 'admin', 1)`, [envAdminName, envAdminEmail, '9000000000', hash]);
      } else {
        await client.query(`UPDATE users SET role = 'admin', password_hash = $1, is_active = 1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`, [hash, existingAdmin.id]);
      }
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function initializeDatabase() {
  if (process.env.DATABASE_URL) {
    await initializePostgresDatabase();
    return;
  }

  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  // Safely migrate pre-existing orders table if it lacks the new payment tracking columns
  const ordersTableExists = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'orders'")
    .get();
  if (ordersTableExists) {
    const columns = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
    if (!columns.includes('payment_submethod')) {
      db.exec("ALTER TABLE orders ADD COLUMN payment_submethod TEXT DEFAULT ''");
    }
    if (!columns.includes('payment_status')) {
      db.exec("ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'COD_PENDING'");
    }
    if (!columns.includes('stock_deducted')) {
      db.exec('ALTER TABLE orders ADD COLUMN stock_deducted INTEGER NOT NULL DEFAULT 0');
      db.exec("UPDATE orders SET stock_deducted = 1 WHERE status != 'Cancelled'");
    }
  }

  db.exec(schemaSql);

  const seedTransaction = db.transaction(() => {
    // Backfill payment rows for any pre-existing orders that have no payments row
    const legacyOrders = db.prepare(`
      SELECT o.*
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      WHERE p.id IS NULL
    `).all();
    if (legacyOrders.length > 0) {
      const insertLegacyPayment = db.prepare(`
        INSERT INTO payments (
          order_id, user_id, payment_gateway, payment_method, payment_submethod,
          amount, currency, payment_status, transaction_reference
        ) VALUES (?, ?, 'OFFLINE', ?, ?, ?, 'INR', ?, ?)
      `);
      for (const ord of legacyOrders) {
        const payStatus = ord.status === 'Cancelled' ? 'CANCELLED' : ord.status === 'Delivered' ? 'SUCCESS' : 'COD_PENDING';
        insertLegacyPayment.run(
          ord.id,
          ord.user_id,
          ord.payment_method || 'COD',
          ord.payment_submethod || '',
          ord.total_amount,
          payStatus,
          `COD-LEGACY-${ord.order_number}`
        );
      }
    }
    const categoryCount = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
    if (categoryCount === 0) {
      const insertCat = db.prepare(`
        INSERT INTO categories (name, slug, description, image_url)
        VALUES (@name, @slug, @description, @image_url)
      `);
      for (const cat of SEED_CATEGORIES) {
        insertCat.run(cat);
      }
    }

    const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
    if (productCount === 0) {
      const findCat = db.prepare('SELECT id FROM categories WHERE slug = ?');
      const insertProd = db.prepare(`
        INSERT INTO products (
          name, slug, description, price, discount_price, category_id,
          image_url, gallery_images, stock_quantity, rating, brand, sku,
          specifications, is_featured, is_trending, is_bestseller, is_active
        ) VALUES (
          @name, @slug, @description, @price, @discount_price, @category_id,
          @image_url, @gallery_images, @stock_quantity, @rating, @brand, @sku,
          @specifications, @is_featured, @is_trending, @is_bestseller, 1
        )
      `);

      for (const p of SEED_PRODUCTS) {
        const cat = findCat.get(p.category_slug);
        if (!cat) continue;
        insertProd.run({
          name: p.name,
          slug: p.slug,
          description: p.description,
          price: p.price,
          discount_price: p.discount_price,
          category_id: cat.id,
          image_url: p.image_url,
          gallery_images: JSON.stringify(p.gallery_images),
          stock_quantity: p.stock_quantity,
          rating: p.rating,
          brand: p.brand,
          sku: p.sku,
          specifications: JSON.stringify(p.specifications),
          is_featured: p.is_featured,
          is_trending: p.is_trending,
          is_bestseller: p.is_bestseller,
        });
      }
    } else {
      // Ensure existing seeded categories & products upgrade cleanly from legacy .svg paths to generated .webp photos
      const updateCatImg = db.prepare("UPDATE categories SET image_url = ? WHERE slug = ? AND image_url LIKE '%.svg'");
      for (const cat of SEED_CATEGORIES) {
        if (cat.image_url.endsWith('.webp')) {
          updateCatImg.run(cat.image_url, cat.slug);
        }
      }
      const updateProdImg = db.prepare("UPDATE products SET image_url = ?, gallery_images = ? WHERE sku = ? AND image_url LIKE '%.svg'");
      for (const p of SEED_PRODUCTS) {
        if (p.image_url.endsWith('.webp')) {
          updateProdImg.run(p.image_url, JSON.stringify(p.gallery_images), p.sku);
        }
      }
    }

    // Optional env-configured initial admin bootstrap (only if ADMIN_EMAIL & ADMIN_PASSWORD are provided)
    const envAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const envAdminPassword = process.env.ADMIN_PASSWORD || '';
    const envAdminName = (process.env.ADMIN_NAME || 'ShopEase Administrator').trim();

    if (envAdminEmail && envAdminPassword) {
      const existingAdmin = db.prepare('SELECT id, role FROM users WHERE email = ?').get(envAdminEmail);
      const hash = bcrypt.hashSync(envAdminPassword, 12);
      if (!existingAdmin) {
        db.prepare(`
          INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
          VALUES (?, ?, ?, ?, 'admin', 1)
        `).run(envAdminName, envAdminEmail, '9000000000', hash);
      } else {
        db.prepare(`
          UPDATE users SET role = 'admin', password_hash = ?, is_active = 1, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(hash, existingAdmin.id);
      }
    }
  });

  seedTransaction();
}

export default initializeDatabase;
