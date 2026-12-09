import { env } from './config/env';
import { createApp } from './app';
import { getDb } from './db/client';
import { runMigrations } from './db/migrate';
import { getCache } from './db/redis';
import { seedDatabase } from './db/seed';

async function main() {
  await runMigrations();
  // Seed initial organization & 5 PDF role accounts idempotently if database is empty
  const db = await getDb();
  const countRes = await db.query<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM tenants');
  if (Number(countRes.rows[0]?.cnt || 0) === 0) {
    await seedDatabase();
    console.log('Initialized database with AgentSphere seed data.');
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`AgentSphere Core API listening on http://localhost:${env.PORT} (db=${db.mode})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await db.close();
      await getCache().close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
