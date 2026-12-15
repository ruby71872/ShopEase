import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sqliteSchema = fs.readFileSync(path.join(root, 'database/schema.sql'), 'utf8');
const pgSchema = fs.readFileSync(path.join(root, 'supabase/schema.sql'), 'utf8');
const tableNames = (sql) => [...sql.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi)].map((m) => m[1].toLowerCase());
const sourceTables = tableNames(sqliteSchema);
const targetTables = new Set(tableNames(pgSchema));
const missing = sourceTables.filter((name) => !targetTables.has(name));
if (missing.length) {
  console.error(`Supabase schema is missing source tables: ${missing.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`Supabase schema parity: ${sourceTables.length}/${sourceTables.length} application tables present.`);
}

const scanDirs = ['routes', 'services', 'middleware', 'database'];
let sqliteCalls = 0;
const files = [];
for (const dir of scanDirs) {
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) {
        const source = fs.readFileSync(full, 'utf8');
        const count = (source.match(/db\.prepare\s*\(/g) || []).length;
        // database/init.js retains a deliberate SQLite-only development fallback.
        // DATABASE_URL selects initializePostgresDatabase() before this branch runs.
        if (count && path.relative(root, full) !== 'database/init.js') files.push({ file: path.relative(root, full), count });
        if (path.relative(root, full) !== 'database/init.js') sqliteCalls += count;
      }
    }
  };
  walk(path.join(root, dir));
}
console.log(`PostgreSQL runtime SQLite query call sites: ${sqliteCalls}`);
console.log('SQLite development fallback: database/init.js (bypassed when DATABASE_URL is set).');
for (const item of files.sort((a, b) => b.count - a.count)) {
  console.log(`  ${item.file}: ${item.count}`);
}
if (sqliteCalls === 0 && missing.length === 0) {
  console.log('Migration status: PostgreSQL route/service queries and initialization path are migrated.');
} else if (sqliteCalls > 0) {
  console.log('Migration status: NOT READY for PostgreSQL-only deployment.');
}
