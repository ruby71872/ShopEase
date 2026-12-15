import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import connectSqlite3 from 'connect-sqlite3';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import initializeDatabase from './database/init.js';
import { attachCurrentUser } from './middleware/auth.js';
import { ensureCsrfToken, verifyCsrf } from './middleware/csrf.js';
import {
  SESSION_COOKIE_NAME,
  applySessionCookiePolicy,
  sanitizeDuplicateSessionCookies,
} from './middleware/sessionPolicy.js';
import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import cartRoutes from './routes/cart.js';
import wishlistRoutes from './routes/wishlist.js';
import orderRoutes from './routes/orders.js';
import profileRoutes from './routes/profile.js';
import adminRoutes from './routes/admin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

await initializeDatabase();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);

app.use(
  helmet({
    frameguard: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
        connectSrc: ["'self'"],
        frameSrc: ["'self'"],
        frameAncestors: ["'self'", 'https://*.google.com', 'https://*.aistudio.google.com', 'https://*.run.app'],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// Serve admin-uploaded product images from persistent storage when UPLOAD_DIR is configured.
// Keep the default local path unchanged for development.
const publicDir = path.resolve(__dirname, 'public');
const uploadDir = process.env.UPLOAD_DIR
  ? path.resolve(process.cwd(), process.env.UPLOAD_DIR)
  : path.resolve(publicDir, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
app.use('/uploads', express.static(uploadDir, { fallthrough: true, maxAge: '1d' }));

// Serve static frontend files early without unnecessary session cookie writes on images/assets
app.use(express.static(publicDir, { extensions: ['html'] }));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

const SQLiteStore = connectSqlite3(session);
const PgSessionStore = connectPgSimple(session);
const usePostgresSessions = Boolean(process.env.DATABASE_URL);
const sessionsDbPath = process.env.SESSIONS_DB_PATH
  ? path.resolve(process.cwd(), process.env.SESSIONS_DB_PATH)
  : path.resolve(__dirname, 'database/sessions.db');

const sessionsDir = path.dirname(sessionsDbPath);
if (!fs.existsSync(sessionsDir)) {
  fs.mkdirSync(sessionsDir, { recursive: true });
}

function resolveSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) {
    return process.env.SESSION_SECRET.trim();
  }
  const secretFile = path.join(sessionsDir, '.session-secret');
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const sessionSecret = resolveSessionSecret();

let sessionStore;
if (usePostgresSessions) {
  const { Pool } = await import('pg');
  const pgPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: Number(process.env.PG_POOL_MAX || 5),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  const PgStore = PgSessionStore(session);
  sessionStore = new PgStore({ pool: pgPool, tableName: 'session', createTableIfMissing: false });
} else {
  sessionStore = new SQLiteStore({ db: path.basename(sessionsDbPath), dir: path.dirname(sessionsDbPath) });
}

const sessionMiddleware = session({
  store: sessionStore,
  name: SESSION_COOKIE_NAME,
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  proxy: true,
  cookie: {
    httpOnly: true,
    secure: 'auto',
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000,
  },
});

app.use((req, res, next) => {
  sanitizeDuplicateSessionCookies(req, res, sessionSecret);
  sessionMiddleware(req, res, (err) => {
    if (err) return next(err);
    applySessionCookiePolicy(req);
    next();
  });
});

app.use(ensureCsrfToken);
app.use(attachCurrentUser);

// Protect all mutating API requests with CSRF verification.
app.use('/api', verifyCsrf);

// API Routes
app.get('/api/csrf-token', (req, res) => {
  return res.json({ csrfToken: req.session?.csrfToken || null });
});

app.use('/api/auth', authRoutes);
app.use('/api', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (_req, res) => {
  return res.status(404).json({ error: 'API endpoint not found.' });
});

// Dedicated clean route aliases
app.get('/admin', (_req, res) => {
  res.redirect('/admin/dashboard.html');
});

// 404 handler for unknown web pages
app.use((_req, res) => {
  res.status(404).sendFile(path.join(publicDir, '404.html'));
});

// Global error handler (no stack traces leaked)
app.use((err, _req, res, _next) => {
  console.error('Unhandled server error:', err);
  res.status(err.status || 500).json({
    error: 'An unexpected server error occurred. Please try again.',
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ShopEase server running on http://0.0.0.0:${PORT}`);
});

export default app;
