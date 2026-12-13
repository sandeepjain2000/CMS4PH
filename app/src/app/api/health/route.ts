import { sql } from 'drizzle-orm';
import { db } from '@/db';

export const dynamic = 'force-dynamic';

// Confirms the deployment reaches the database. Returns no secrets.
export async function GET() {
  try {
    const res = await db().execute<{ db: string; tables: number }>(sql`select current_database() as db,
      (select count(*)::int from information_schema.tables where table_schema = 'cms') as tables`);
    return Response.json({ ok: true, database: res.rows[0]?.db, cmsTables: Number(res.rows[0]?.tables ?? 0) });
  } catch {
    return Response.json({ ok: false, error: 'Database not reachable' }, { status: 503 });
  }
}
