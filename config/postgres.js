import pg from 'pg';

const { Pool, types } = pg;

// All ShopEase IDs are ordinary integer-sized values; normalize PostgreSQL
// BIGINT results to JS numbers so existing API responses remain consistent.
types.setTypeParser(20, (value) => Number(value));
const connectionString = process.env.DATABASE_URL?.trim();

if (!connectionString) {
  throw new Error('DATABASE_URL must be configured before enabling PostgreSQL services.');
}

export const postgresPool = new Pool({
  connectionString,
  // Supabase connection strings should use SSL. `rejectUnauthorized: false`
  // is compatible with hosted pooler certificates; keep credentials server-side.
  ssl: { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX || 5),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

postgresPool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error);
});
