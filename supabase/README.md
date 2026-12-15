# ShopEase — Supabase setup

## 1. Create the Supabase project

1. Create a Supabase project.
2. Open **SQL Editor** and run `supabase/schema.sql` once. The server also runs this idempotent schema during startup when `DATABASE_URL` is set.
3. In **Project Settings → API**, copy the Project URL and the `service_role` key. Keep the service-role key server-side only.
4. In **Connect**, copy the PostgreSQL connection string. Use the Session Pooler connection string for Render when direct IPv6 connectivity is unavailable.
5. The schema creates the `shopease-products` public Storage bucket. Product uploads from the Admin Panel are stored there when the Supabase URL and service-role key are configured.

## 2. Render environment variables

Set these in the Render service's Environment page:

- `NODE_ENV=production`
- `APP_URL=https://YOUR-RENDER-SERVICE.onrender.com`
- `SESSION_SECRET` — a long random secret (keep it stable across deploys)
- `DATABASE_URL` — Supabase PostgreSQL connection string
- `SUPABASE_URL` — Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` — server-side service-role key
- `SUPABASE_STORAGE_BUCKET=shopease-products`
- `ADMIN_EMAIL` — optional first admin email
- `ADMIN_PASSWORD` — optional first admin password
- `ADMIN_NAME=ShopEase Admin` — optional admin display name

Do not add database passwords or service-role keys to frontend files or commit them to GitHub.

## 3. Deploy

1. Push this project to GitHub.
2. Create a Render **Web Service** from the repository.
3. Use build command `npm install` and start command `npm start`.
4. Add the environment variables above and deploy.
5. Open `/admin/login.html`. If `ADMIN_EMAIL` and `ADMIN_PASSWORD` were set, sign in with those credentials. Otherwise use the one-time initial-admin setup screen.

## Database and storage behavior

When `DATABASE_URL` is set, startup uses the PostgreSQL initialization/seeding path, all customer/admin route and authentication middleware database access goes through the async PostgreSQL driver, and sessions use the PostgreSQL `session` table. Product images use Supabase Storage. Without `DATABASE_URL`, local development uses the retained SQLite fallback and local uploads.

The SQLite data is not migrated. A new Supabase database is seeded with the starter categories and products if those tables are empty. Existing Supabase data is left in place.

## Verification and limitations

Run:

```bash
npm run lint
npm run build
npm run audit:supabase
```

The migration audit checks schema parity and ensures no synchronous SQLite query call sites remain in production routes, services, or middleware. The SQLite initialization code remains only as the local-development fallback and is bypassed when `DATABASE_URL` is set.

A successful static audit is not a live Supabase connection test. Before public launch, verify registration/login, cart, COD checkout, stock updates, order cancellation, admin CRUD, image uploads, and session persistence against your own Supabase project. Render Free can sleep and has an ephemeral filesystem; Supabase Free also has usage limits and inactivity policies.
