/* Microsoft Graph: client-credentials token and Teams calendar meetings.
   Reads MS_* env vars first (Vercel), then app/ms-teams.config.json (local, gitignored). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type TeamsFile = {
  tenant?: { id?: string };
  organiser?: { upn?: string; objectId?: string };
  entraApp?: { clientId?: string; clientSecret?: string; tokenEndpoint?: string; scope?: string; graphBaseUrl?: string };
};

/* Meetings use the Online Meetings API (POST /users/{organiser object id}/onlineMeetings), which matches the
   tenant set-up: application permissions OnlineMeetings.ReadWrite.All + OnlineMeetingRecording.Read.All, a Teams
   application access policy for the organiser, and auto-recording on the organiser's meeting policy.
   That API needs the organiser's Entra object ID (a GUID): MS_ORGANIZER_ID, or organiser.objectId in the file.
   It sends no calendar invite, so the CMS emails the join link with an .ics file (lib/notify.ts). */
export type GraphCfg = {
  tenantId: string; clientId: string; clientSecret: string; organizer: string; organizerId: string;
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
  const organizerId = env('MS_ORGANIZER_ID') || f?.organiser?.objectId || '';
  if (!tenantId || !clientId || !clientSecret || !organizer) return null;
  return {
    tenantId, clientId, clientSecret, organizer, organizerId,
    tokenUrl: env('MS_TOKEN_URL') || f?.entraApp?.tokenEndpoint || `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
    scope: env('MS_GRAPH_SCOPE') || f?.entraApp?.scope || 'https://graph.microsoft.com/.default',
    graph: (env('MS_GRAPH_BASE') || f?.entraApp?.graphBaseUrl || 'https://graph.microsoft.com/v1.0').replace(/\/+$/, ''),
  };
}

export const isTeamsConfigured = () => !!graphConfig();

/** The mailbox meetings are created in, for display (no secrets) */
export const teamsOrganizer = () => graphConfig()?.organizer ?? null;

let cached: { token: string; exp: number; key: string } | null = null;

/* Plain-language explanation of the usual Entra ID / Graph failures, so an organiser knows what to fix */
const AADSTS: [RegExp, string][] = [
  [/AADSTS7000215|AADSTS7000222/, 'The client secret is wrong or has expired. Create a new secret in Entra ID and paste its Value (not the Secret ID) into MS_CLIENT_SECRET.'],
  [/AADSTS700016/, 'The application (client) ID was not found in this tenant. Check MS_CLIENT_ID and MS_TENANT_ID.'],
  [/AADSTS90002|AADSTS900023/, 'The tenant was not found. Check MS_TENANT_ID.'],
  [/AADSTS7000112|AADSTS700024/, 'The Entra app is disabled or the client assertion is not valid.'],
];
export function explainGraphError(raw: string, status?: number): string {
  for (const [re, msg] of AADSTS) if (re.test(raw)) return msg;
  if (status === 401) return 'Microsoft Graph refused the token. Check that admin consent was granted for the app permissions.';
  if (/9037|InternalServerError/i.test(raw) || (status && status >= 500))
    return 'Microsoft Teams could not create the meeting (an internal error on Microsoft’s side). Sign-in and permissions are fine. Usually the organiser’s Teams licence or access policy is still being set up, or Microsoft is having a fault. Try again in a few minutes. An admin can run “npm run test:meeting” in app/ for a step-by-step diagnosis.';
  if (/not a valid GUID/i.test(raw)) return 'MS_ORGANIZER_ID must be the organiser’s Entra object ID (a GUID), not the email address.';
  if (status === 403 || /Authorization_RequestDenied|ErrorAccessDenied|Access is denied|Forbidden/i.test(raw))
    return 'Microsoft refused the request. Check that the Entra app has OnlineMeetings.ReadWrite.All with admin consent, and that the Teams application access policy is granted to the organiser (Grant-CsApplicationAccessPolicy).';
  if (status === 404 || /ResourceNotFound|ErrorInvalidUser|Request_ResourceNotFound/i.test(raw))
    return 'The organiser account (MS_ORGANIZER_ID) was not found in this tenant.';
  return raw;
}
const graphError = async (res: Response) => {
  const d = await res.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  const raw = `${d?.error?.code ?? ''} ${d?.error?.message ?? ''}`.trim() || `Graph ${res.status}`;
  return `${explainGraphError(raw, res.status)} (Graph ${res.status}${d?.error?.code ? `, ${d.error.code}` : ''})`;
};

type TokenResult = { ok: true; token: string } | { ok: false; error: string };
async function token(cfg: GraphCfg): Promise<TokenResult> {
  const key = `${cfg.tenantId}:${cfg.clientId}:${cfg.clientSecret.length}`;
  if (cached && cached.key === key && cached.exp > Date.now() + 60_000) return { ok: true, token: cached.token };
  const body = new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: 'client_credentials', scope: cfg.scope });
  try {
    const res = await fetch(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(20_000) });
    const data = await res.json().catch(() => null) as { access_token?: string; expires_in?: number; error?: string; error_description?: string } | null;
    if (!res.ok || !data?.access_token) {
      const raw = data?.error_description || data?.error || `HTTP ${res.status}`;
      console.warn('[graph] token failed:', raw);
      return { ok: false, error: explainGraphError(raw.split('\r\n')[0], res.status === 401 ? undefined : res.status) };
    }
    cached = { token: data.access_token, exp: Date.now() + (data.expires_in ?? 3600) * 1000, key };
    return { ok: true, token: cached.token };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[graph] token error:', msg);
    return { ok: false, error: 'Microsoft sign-in (login.microsoftonline.com) not reachable: ' + msg };
  }
}


type Ready = { ok: true; cfg: GraphCfg; tok: string } | { ok: false; skipped?: boolean; step: 'config' | 'token'; error: string };
async function ready(): Promise<Ready> {
  const cfg = graphConfig();
  if (!cfg) return { ok: false, skipped: true, step: 'config', error: 'MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET and MS_ORGANIZER_USER must all be set.' };
  if (!/^[0-9a-f-]{36}$/i.test(cfg.organizerId)) return { ok: false, step: 'config', error: 'Set MS_ORGANIZER_ID to the organiser’s Entra object ID (a GUID). The Online Meetings API does not accept the email address.' };
  const t = await token(cfg);
  return t.ok ? { ok: true, cfg, tok: t.token } : { ok: false, step: 'token', error: t.error };
}
const meetingsUrl = (cfg: GraphCfg, rest = '') => `${cfg.graph}/users/${encodeURIComponent(cfg.organizerId)}/onlineMeetings${rest}`;
const fail = (e: unknown) => 'Microsoft Graph not reachable: ' + (e instanceof Error ? e.message : String(e));

export type TeamsCheck = { ok: true; organizer: string } | { ok: false; step: 'config' | 'token' | 'meeting'; error: string };

/** Live check for Admin → Integrations: settings, sign-in, then create and delete a test meeting. Never throws. */
export async function checkTeamsConnection(): Promise<TeamsCheck> {
  const r = await ready();
  if (!r.ok) return { ok: false, step: r.step, error: r.error };
  const { cfg, tok } = r, H = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
  try {
    const start = new Date(Date.now() + 30 * 86400_000);
    const res = await fetch(meetingsUrl(cfg), { method: 'POST', headers: H, signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ subject: 'PlacementHub Competitions connection test (deleted at once)', startDateTime: start.toISOString(), endDateTime: new Date(start.getTime() + 900_000).toISOString() }) });
    if (!res.ok) return { ok: false, step: 'meeting', error: await graphError(res) };
    const d = await res.json() as { id?: string };
    if (d.id) await fetch(meetingsUrl(cfg, `/${d.id}`), { method: 'DELETE', headers: H, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    return { ok: true, organizer: cfg.organizer };
  } catch (e) {
    return { ok: false, step: 'meeting', error: fail(e) };
  }
}

export type MeetingInput = { subject: string; start: Date; end: Date };
// eventId holds the online meeting id (stored in session_slots.graph_event_id), used later to find the recording
export type MeetingResult = { ok: true; joinUrl: string; eventId: string | null } | { ok: false; skipped?: boolean; error: string };

/** Create a Teams online meeting owned by the organiser. Guests skip the lobby, because no organiser is in the
    meeting to admit them; everyone can present, so teams can share their screen. Never throws. */
export async function createTeamsMeeting(m: MeetingInput): Promise<MeetingResult> {
  const r = await ready();
  if (!r.ok) return { ok: false, skipped: r.skipped, error: r.error };
  try {
    const init = {
      method: 'POST', signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${r.tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: m.subject.slice(0, 250), startDateTime: m.start.toISOString(), endDateTime: m.end.toISOString(),
        lobbyBypassSettings: { scope: 'everyone', isDialInBypassEnabled: true }, allowedPresenters: 'everyone', recordAutomatically: true,
      }),
    };
    // A 5xx from Microsoft is sometimes a blip: try up to three times, a second or two apart
    let res = await fetch(meetingsUrl(r.cfg), init);
    for (let i = 1; i < 3 && res.status >= 500; i++) {
      await new Promise(done => setTimeout(done, i * 1500));
      res = await fetch(meetingsUrl(r.cfg), { ...init, signal: AbortSignal.timeout(20_000) });
    }
    if (!res.ok) return { ok: false, error: await graphError(res) };
    const d = await res.json() as { id?: string; joinWebUrl?: string };
    if (!d.joinWebUrl) return { ok: false, error: 'Graph created the meeting but returned no join link.' };
    return { ok: true, joinUrl: d.joinWebUrl, eventId: d.id ?? null };
  } catch (e) {
    return { ok: false, error: fail(e) };
  }
}

export type Recording = { id: string; contentUrl: string; createdAt: string };
export type RecordingResult = { ok: true; recording: Recording | null } | { ok: false; error: string };

/** The newest recording of an online meeting, or null while there is none yet. Never throws. */
export async function findRecording(meetingId: string): Promise<RecordingResult> {
  const r = await ready();
  if (!r.ok) return { ok: false, error: r.error };
  try {
    const res = await fetch(meetingsUrl(r.cfg, `/${encodeURIComponent(meetingId)}/recordings`), { headers: { Authorization: `Bearer ${r.tok}` }, signal: AbortSignal.timeout(20_000) });
    if (res.status === 404) return { ok: true, recording: null };
    if (!res.ok) return { ok: false, error: await graphError(res) };
    const d = await res.json() as { value?: { id: string; recordingContentUrl?: string; createdDateTime?: string }[] };
    const list = (d.value ?? []).filter(x => x.recordingContentUrl).sort((a, b) => String(b.createdDateTime).localeCompare(String(a.createdDateTime)));
    const x = list[0];
    return { ok: true, recording: x ? { id: x.id, contentUrl: x.recordingContentUrl!, createdAt: x.createdDateTime ?? '' } : null };
  } catch (e) {
    return { ok: false, error: fail(e) };
  }
}

/** Open the recording file (MP4) as a stream. The caller copies it to S3. */
export async function openRecording(contentUrl: string): Promise<{ ok: true; res: Response } | { ok: false; error: string }> {
  const r = await ready();
  if (!r.ok) return { ok: false, error: r.error };
  if (!contentUrl.startsWith(r.cfg.graph)) return { ok: false, error: 'Unexpected recording address.' };
  try {
    const res = await fetch(contentUrl, { headers: { Authorization: `Bearer ${r.tok}` }, redirect: 'follow' });
    return res.ok && res.body ? { ok: true, res } : { ok: false, error: await graphError(res) };
  } catch (e) {
    return { ok: false, error: fail(e) };
  }
}

/** Delete an online meeting, so its link stops working. Best effort: never throws; a meeting that is already gone counts as deleted. */
export async function deleteTeamsMeeting(meetingId: string): Promise<boolean> {
  const r = await ready();
  if (!r.ok) return false;
  try {
    const res = await fetch(meetingsUrl(r.cfg, `/${encodeURIComponent(meetingId)}`), { method: 'DELETE', headers: { Authorization: `Bearer ${r.tok}` }, signal: AbortSignal.timeout(15_000) });
    return res.ok || res.status === 404;
  } catch { return false; }
}
