/* Microsoft Graph: client-credentials token and Teams calendar meetings.
   Reads MS_* env vars first (Vercel), then app/ms-teams.config.json (local, gitignored). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type TeamsFile = {
  tenant?: { id?: string };
  organiser?: { upn?: string };
  entraApp?: { clientId?: string; clientSecret?: string; tokenEndpoint?: string; scope?: string; graphBaseUrl?: string };
};

export type GraphCfg = {
  tenantId: string; clientId: string; clientSecret: string; organizer: string;
  tokenUrl: string; scope: string; graph: string;
};

const env = (k: string) => String(process.env[k] ?? '').trim();

function fromFile(): TeamsFile | null {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), 'ms-teams.config.json'), 'utf8')) as TeamsFile;
  } catch { return null; }
}

export function graphConfig(): GraphCfg | null {
  const f = fromFile();
  const tenantId = env('MS_TENANT_ID') || f?.tenant?.id || '';
  const clientId = env('MS_CLIENT_ID') || f?.entraApp?.clientId || '';
  const clientSecret = env('MS_CLIENT_SECRET') || f?.entraApp?.clientSecret || '';
  const organizer = env('MS_ORGANIZER_USER') || f?.organiser?.upn || '';
  if (!tenantId || !clientId || !clientSecret || !organizer) return null;
  return {
    tenantId, clientId, clientSecret, organizer,
    tokenUrl: env('MS_TOKEN_URL') || f?.entraApp?.tokenEndpoint || `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
    scope: env('MS_GRAPH_SCOPE') || f?.entraApp?.scope || 'https://graph.microsoft.com/.default',
    graph: (env('MS_GRAPH_BASE') || f?.entraApp?.graphBaseUrl || 'https://graph.microsoft.com/v1.0').replace(/\/+$/, ''),
  };
}

export const isTeamsConfigured = () => !!graphConfig();

let cached: { token: string; exp: number } | null = null;

async function token(cfg: GraphCfg): Promise<string | null> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const body = new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: 'client_credentials', scope: cfg.scope });
  try {
    const res = await fetch(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(20_000) });
    const data = await res.json().catch(() => null) as { access_token?: string; expires_in?: number; error_description?: string } | null;
    if (!res.ok || !data?.access_token) { console.warn('[graph] token failed:', data?.error_description || res.status); return null; }
    cached = { token: data.access_token, exp: Date.now() + (data.expires_in ?? 3600) * 1000 };
    return cached.token;
  } catch (e) {
    console.warn('[graph] token error:', e instanceof Error ? e.message : e);
    return null;
  }
}

export type MeetingInput = { subject: string; start: Date; end: Date; attendees: string[]; body?: string };
export type MeetingResult = { ok: true; joinUrl: string; eventId: string | null } | { ok: false; skipped?: boolean; error: string };

/** Create a Teams online meeting on the organiser calendar and invite attendees. Never throws. */
export async function createTeamsMeeting(m: MeetingInput): Promise<MeetingResult> {
  const cfg = graphConfig();
  if (!cfg) return { ok: false, skipped: true, error: 'Microsoft Teams is not configured (MS_CLIENT_SECRET or ms-teams.config.json)' };
  const to = [...new Set(m.attendees.map(a => a.trim().toLowerCase()).filter(a => a.includes('@')))];
  const tok = await token(cfg);
  if (!tok) return { ok: false, error: 'Could not get a Microsoft Graph token. Check the client secret.' };
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, '');
  const payload = {
    subject: m.subject.slice(0, 250),
    body: { contentType: 'HTML', content: m.body || '<p>PlacementHub Competitions session with a judge. Join with Microsoft Teams.</p>' },
    start: { dateTime: iso(m.start), timeZone: 'UTC' },
    end: { dateTime: iso(m.end), timeZone: 'UTC' },
    attendees: to.map(address => ({ emailAddress: { address }, type: 'required' })),
    isOnlineMeeting: true,
    onlineMeetingProvider: 'teamsForBusiness',
  };
  try {
    const res = await fetch(`${cfg.graph}/users/${encodeURIComponent(cfg.organizer)}/calendar/events`, {
      method: 'POST', signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null) as { id?: string; onlineMeeting?: { joinUrl?: string }; error?: { message?: string } } | null;
    if (!res.ok) return { ok: false, error: data?.error?.message || `Graph ${res.status}` };
    const joinUrl = data?.onlineMeeting?.joinUrl || '';
    if (!joinUrl) return { ok: false, error: 'Graph created the event but returned no Teams join URL.' };
    return { ok: true, joinUrl, eventId: data?.id ?? null };
  } catch (e) {
    return { ok: false, error: 'Microsoft Graph not reachable: ' + (e instanceof Error ? e.message : String(e)) };
  }
}
