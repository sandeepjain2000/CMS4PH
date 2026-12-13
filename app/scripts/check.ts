/* Quick health check: which database, which cms tables, and row counts. Prints no secrets. */
import { config } from 'dotenv';
import { neon } from '@neondatabase/serverless';

config({ path: '.env.local' });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const sql = neon(url);
  const [info] = await sql`select current_database() as db, current_user as "user", split_part(version(), ' ', 2) as pg`;
  console.log(`Database ${info.db} as ${info.user}, Postgres ${info.pg}, host ${new URL(url).hostname.split('.')[0]}`);
  const tables = await sql`select table_name from information_schema.tables where table_schema = 'cms' order by table_name`;
  for (const t of tables) {
    const [c] = await sql.query(`select count(*)::int as n from cms."${t.table_name}"`);
    console.log(`  cms.${t.table_name}: ${c.n} rows`);
  }
  if (!tables.length) console.log('  No cms tables yet. Run npm run db:migrate');
}

main().catch(e => { console.error(e); process.exit(1); });
