// Async database boundary shared by local SQLite development and hosted Supabase PostgreSQL.
let poolPromise;
let sqliteExecutorPromise;

async function getPool() {
  if (!poolPromise) poolPromise = import('../config/postgres.js').then((module) => module.postgresPool);
  return poolPromise;
}

async function getSqliteExecutor() {
  if (!sqliteExecutorPromise) {
    sqliteExecutorPromise = import('./db.js').then((module) => createExecutor(module.default, false));
  }
  return sqliteExecutorPromise;
}

function postgresPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function createExecutor(client, postgres) {
  return {
    async rows(sql, params = []) {
      if (!postgres) return client.prepare(sql).all(...params);
      return (await client.query(postgresPlaceholders(sql), params)).rows;
    },
    async row(sql, params = []) {
      if (!postgres) return client.prepare(sql).get(...params);
      return (await client.query(postgresPlaceholders(sql), params)).rows[0];
    },
    async execute(sql, params = []) {
      if (!postgres) return client.prepare(sql).run(...params);
      const result = await client.query(postgresPlaceholders(sql), params);
      return { changes: result.rowCount, rowCount: result.rowCount };
    },
    async insert(sql, params = []) {
      if (!postgres) return client.prepare(sql).run(...params);
      const statement = `${sql.trim().replace(/;$/, '')} RETURNING id`;
      const result = await client.query(postgresPlaceholders(statement), params);
      return { lastInsertRowid: result.rows[0]?.id, changes: result.rowCount };
    },
  };
}

export const rows = (...args) => process.env.DATABASE_URL
  ? getPool().then((pool) => createExecutor(pool, true).rows(...args))
  : getSqliteExecutor().then((executor) => executor.rows(...args));
export const row = (...args) => process.env.DATABASE_URL
  ? getPool().then((pool) => createExecutor(pool, true).row(...args))
  : getSqliteExecutor().then((executor) => executor.row(...args));
export const execute = (...args) => process.env.DATABASE_URL
  ? getPool().then((pool) => createExecutor(pool, true).execute(...args))
  : getSqliteExecutor().then((executor) => executor.execute(...args));
export const insert = (...args) => process.env.DATABASE_URL
  ? getPool().then((pool) => createExecutor(pool, true).insert(...args))
  : getSqliteExecutor().then((executor) => executor.insert(...args));

// Explicit transaction API: callbacks are async-safe for both drivers.
export async function transaction(callback) {
  if (process.env.DATABASE_URL) {
    const pool = await getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(createExecutor(client, true));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const { default: sqlite } = await import('./db.js');
  const executor = await getSqliteExecutor();
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = await callback(executor);
    sqlite.exec('COMMIT');
    return result;
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}
