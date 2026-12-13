// Removes everything the smoke test created (all of it is tagged "[smoke]")
import { config } from 'dotenv';
import { neon } from '@neondatabase/serverless';
config({ path: '.env.local', quiet: true });
const sql = neon(process.env.DATABASE_URL);
const q = await sql`delete from cms.forum_questions where title like '[smoke]%' returning id`; // replies cascade
const r = await sql`delete from cms.forum_replies where body like '[smoke]%' returning id`;
const e = await sql`delete from cms.events where name like '[smoke]%' returning id`; // stages, members and status history cascade
const a = await sql`delete from cms.audit_log where object like '%[smoke]%' or note like '%[smoke]%' returning id`;
console.log(`Removed ${q.length} test questions, ${r.length} leftover replies, ${e.length} test events, ${a.length} audit rows`);
