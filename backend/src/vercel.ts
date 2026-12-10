import express from 'express';
import { createApp } from './app';
import { getDb } from './db/client';
import { runMigrations } from './db/migrate';
import { seedDatabase } from './db/seed';

const coreApp = createApp();
const app = express();
let initialized: Promise<void> | null = null;

async function ensureInitialized() {
  if (!initialized) {
    initialized = (async () => {
      await runMigrations();
      const db = await getDb();
      const countRes = await db.query<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM tenants');
      if (Number(countRes.rows[0]?.cnt || 0) === 0) {
        await seedDatabase();
      }
    })();
  }
  return initialized;
}

app.use(async (req, res, next) => {
  try {
    await ensureInitialized();
    return coreApp(req, res, next);
  } catch (err) {
    return next(err);
  }
});

export default app;
