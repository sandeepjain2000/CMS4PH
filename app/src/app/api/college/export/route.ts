/* Faculty: download their college's participation as CSV (one line per student and event). */
import { currentUser } from '@/lib/session';
import { collegeCsv } from '@/lib/college';

export const dynamic = 'force-dynamic';

export async function GET() {
  const u = await currentUser();
  if (!u) return new Response('Sign in first.', { status: 401 });
  if (u.role !== 'faculty' || !u.college) return new Response('Only faculty with a college can export.', { status: 403 });
  // Student emails leave the system in this file, so the faculty member's college must be verified first
  if (!u.affiliationVerifiedAt) return new Response('Your college affiliation is not verified yet. Ask the organiser to verify it.', { status: 403 });
  const name = u.college.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'college';
  return new Response(await collegeCsv(u.college), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}-participation.csv"`, 'Cache-Control': 'no-store' },
  });
}
