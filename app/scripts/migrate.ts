/* Applies the SQL files in ./drizzle to the database, in order. Safe to run repeatedly:
   applied migrations are recorded in cms.__drizzle_migrations and skipped next time. */
import { config } from 'dotenv';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { migrate } from 'drizzle-orm/neon-http/migrator';

config({ path: '.env.local' });

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const db = drizzle({ client: neon(url) });
  await migrate(db, { migrationsFolder: './drizzle', migrationsSchema: 'cms', migrationsTable: '__drizzle_migrations' });
  console.log('Migrations applied');
}

main().catch(e => { console.error(e); process.exit(1); });
