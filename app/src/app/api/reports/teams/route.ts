/* The teams and members report as a CSV, for the filters on the screen (same query parameters). Needs reports.view. */
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { queryMembers, queryTeams, REPORT_EXPORT_MAX, type ReportFilter } from '@/lib/team-report';
import { STATUS_LABEL } from '@/lib/events';
import { TOPIC_LABEL } from '@/lib/compete';
import { csvResponse, toCsv } from '@/lib/csv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function GET(req: Request) {
  const u = await currentUser();
  if (!u) return new Response('Sign in first.', { status: 401 });
  if (!can(u, 'reports.view')) return new Response('Not allowed.', { status: 403 });
  const sp = new URL(req.url).searchParams, g = (k: string) => sp.get(k) ?? undefined;
  const f: ReportFilter = { q: g('q'), event: g('event'), eventStatus: g('eventStatus'), teamStatus: g('teamStatus'), topicStatus: g('topicStatus'), college: g('college'), role: g('role'), cert: g('cert'), sort: g('sort'), dir: g('dir') };
  const day = new Date().toISOString().slice(0, 10);
  if (sp.get('view') === 'members') {
    const { rows, total } = await queryMembers(f, { all: true });
    const head = ['Member', 'Participant ID', 'Email', 'College', 'Role in team', 'Team', 'Team status', 'Topic status', 'Event', 'Event status', 'Certificate', 'Account'];
    const body = rows.map(r => [r.name, r.code ?? '', r.email, r.college ?? '', r.isLead ? 'Lead' : 'Member', r.team, cap(r.teamStatus), TOPIC_LABEL[r.topicStatus], r.event, STATUS_LABEL[r.eventStatus], r.certificate ? 'Uploaded' : 'Not yet', cap(r.account)]);
    const note = total > REPORT_EXPORT_MAX ? [[`Only the first ${REPORT_EXPORT_MAX} of ${total} rows are included. Add a filter and download again.`]] : [];
    return csvResponse(`team-members-${day}.csv`, toCsv([head, ...body, ...note]));
  }
  const { rows, total } = await queryTeams(f, { all: true });
  const head = ['Event', 'Event status', 'Team', 'Team status', 'Topic', 'Topic status', 'Lead', 'Members', 'Member names', 'Stages submitted', 'Stages needing a submission', 'Award'];
  const body = rows.map(r => [r.event, STATUS_LABEL[r.eventStatus], r.team, cap(r.teamStatus), r.topic ?? '', TOPIC_LABEL[r.topicStatus], r.lead ?? '', r.members, r.memberNames, r.submitted, r.stages, r.award ?? '']);
  const note = total > REPORT_EXPORT_MAX ? [[`Only the first ${REPORT_EXPORT_MAX} of ${total} rows are included. Add a filter and download again.`]] : [];
  return csvResponse(`teams-${day}.csv`, toCsv([head, ...body, ...note]));
}
