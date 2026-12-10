import fs from 'fs';
import path from 'path';
import { getDb } from './client';

export async function runMigrations(): Promise<string[]> {
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const explicitInitSql = path.join(__dirname, 'migrations', '001_init.sql');
  const candidateDirs = [
    path.resolve(__dirname, 'migrations'),
    path.resolve(__dirname, '../../src/db/migrations'),
    path.resolve(process.cwd(), 'src/db/migrations'),
    path.resolve(process.cwd(), 'backend/src/db/migrations'),
  ];
  const migrationsDir = candidateDirs.find((dir) => fs.existsSync(dir));
  const files = migrationsDir
    ? fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
    : fs.existsSync(explicitInitSql)
      ? ['001_init.sql']
      : [];
  if (!files.length) {
    throw new Error(`Migrations directory not found in: ${candidateDirs.join(', ')}`);
  }

  const applied: string[] = [];
  for (const file of files) {
    const existing = await db.query<{ version: string }>(
      'SELECT version FROM schema_migrations WHERE version = $1',
      [file]
    );
    if (existing.rows.length > 0) continue;

    const sqlPath = migrationsDir ? path.join(migrationsDir, file) : explicitInitSql;
    const sql = fs.readFileSync(sqlPath, 'utf8');
    await db.exec(sql);
    await db.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
    applied.push(file);
  }
  return applied;
}

if (require.main === module) {
  runMigrations()
    .then((applied) => {
      console.log('Migrations complete:', applied.length ? applied : 'up to date');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
