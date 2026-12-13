// Temporary: email audit rows from the last 10 minutes
import { config } from 'dotenv';
import { neon } from '@neondatabase/serverless';
config({ path: '.env.local', quiet: true });
const sql = neon(process.env.DATABASE_URL);
const rows = await sql`select action, object, note from cms.audit_log where action like 'Email%' and created_at > now() - interval '10 minutes' order by created_at`;
console.log(`email audit rows: ${rows.length}`);
for (const r of rows) console.log(' ', r.action.padEnd(15), '|', r.object, '|', r.note);
