/* Email through ZeptoMail (Zoho), the same provider and settings names as PlacementHub and the Internship Portal.
   Server only. Docs: https://www.zoho.com/zeptomail/help/api/email-sending.html

   Settings (Vercel / AWS environment variables, or .env.local):
     ZEPTOMAIL_API_KEY        Send Mail token from ZeptoMail (with or without the "Zoho-enczapikey " prefix)
     ZEPTOMAIL_FROM_EMAIL     sender address on a verified domain, for example noreply@placementhub.online
     ZEPTOMAIL_FROM_NAME      sender name (default "PlacementHub Competitions")
     ZEPTOMAIL_API_URL        optional, default https://api.zeptomail.in/v1.1/email (India data centre)
     APP_URL                  optional, the site address used for links in emails
   QA copy (as in the other projects): when OUTBOUND_EMAIL_OVERRIDE_ENABLED is true, every email is also sent to
   OUTBOUND_EMAIL_OVERRIDE. The real recipient still gets it; the address alone does nothing.
   Without ZEPTOMAIL_API_KEY and ZEPTOMAIL_FROM_EMAIL no email is sent and the app works as before.
   Import only from server code (server actions, route handlers, scripts): it reads the API key. */

const DEFAULT_API_URL = 'https://api.zeptomail.in/v1.1/email';
const env = (k: string) => String(process.env[k] ?? '').trim();
const isOn = (v: string) => ['true', '1', 'yes', 'on'].includes(v.toLowerCase());
const isEmail = (v: string) => /^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/.test(v);

export const isMailConfigured = () => !!env('ZEPTOMAIL_API_KEY') && !!env('ZEPTOMAIL_FROM_EMAIL');
export const mailFrom = () => ({ address: env('ZEPTOMAIL_FROM_EMAIL'), name: (env('ZEPTOMAIL_FROM_NAME') || 'PlacementHub Competitions').replace(/["\r\n]/g, '') });

/** QA copy address, only while the gate is explicitly on */
export function qaCopyAddress(): string | null {
  if (!isOn(env('OUTBOUND_EMAIL_OVERRIDE_ENABLED') || env('ISM_TEST_ENVIRONMENT'))) return null;
  const a = env('OUTBOUND_EMAIL_OVERRIDE').toLowerCase();
  return isEmail(a) ? a : null;
}

/** Address of the site, for links in emails */
export function appUrl(): string {
  const u = env('APP_URL') || env('NEXT_PUBLIC_APP_URL') || (env('VERCEL_PROJECT_PRODUCTION_URL') ? 'https://' + env('VERCEL_PROJECT_PRODUCTION_URL') : '');
  return u.replace(/\/+$/, '');
}

// attachments: content is the file as base64 (e.g. an .ics calendar invite)
export type Attachment = { name: string; mimeType: string; content: string };
export type Mail = { to: string | string[]; cc?: string | string[]; subject: string; html: string; text: string; replyTo?: string; attachments?: Attachment[] };
export type MailResult = { ok: true; to: string[]; cc: string[]; copiedTo: string | null; requestId: string | null } | { ok: false; skipped?: boolean; error: string };

// Addresses ending in .invalid can never receive mail (the reserved test domain), so they are dropped instead of bouncing
const recipients = (to: string | string[]) => [...new Set((Array.isArray(to) ? to : String(to).split(',')).map(x => x.trim().toLowerCase()).filter(x => isEmail(x) && !x.endsWith('.invalid')))];

/** Send one email. Never throws: returns ok false with the reason. */
export async function sendMail(m: Mail): Promise<MailResult> {
  const to = recipients(m.to), cc = recipients(m.cc ?? []).filter(x => !to.includes(x));
  if (!to.length) return { ok: false, skipped: true, error: 'No valid recipient' };
  if (!isMailConfigured()) return { ok: false, skipped: true, error: 'ZeptoMail is not configured (ZEPTOMAIL_API_KEY, ZEPTOMAIL_FROM_EMAIL)' };
  const copy = qaCopyAddress(), all = copy && !to.includes(copy) ? [...to, copy] : to;
  const note = copy && all.length > to.length ? `<p style="color:#92400e;background:#fffbeb;border:1px solid #fcd34d;padding:8px;font-size:13px"><b>QA copy:</b> sent to ${esc(to.join(', '))} and also to ${esc(copy)}.</p>` : '';
  const key = env('ZEPTOMAIL_API_KEY');
  const body = {
    from: mailFrom(), to: all.map(address => ({ email_address: { address } })), subject: m.subject,
    ...(cc.length ? { cc: cc.map(address => ({ email_address: { address } })) } : {}),
    htmlbody: note + m.html, textbody: m.text + (note ? `\n\n[QA copy] Sent to ${to.join(', ')} and also to ${copy}.` : ''),
    ...(m.replyTo && isEmail(m.replyTo) ? { reply_to: [{ address: m.replyTo }] } : {}),
    ...(m.attachments?.length ? { attachments: m.attachments.map(a => ({ name: a.name, mime_type: a.mimeType, content: a.content })) } : {}),
  };
  try {
    const res = await fetch(env('ZEPTOMAIL_API_URL') || DEFAULT_API_URL, {
      method: 'POST', signal: AbortSignal.timeout(20_000),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: /^Zoho-enczapikey\s+/i.test(key) ? key : `Zoho-enczapikey ${key}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null) as { request_id?: string; error?: { message?: string; code?: string } } | null;
    if (!res.ok) return { ok: false, error: `ZeptoMail ${res.status}: ${data?.error?.message || data?.error?.code || 'request failed'}` };
    return { ok: true, to, cc, copiedTo: all.length > to.length ? copy : null, requestId: data?.request_id ?? null };
  } catch (e) {
    return { ok: false, error: 'ZeptoMail not reachable: ' + (e instanceof Error ? e.message : String(e)) };
  }
}

/* ---------- a plain, branded layout (inline styles, works in every mail client) ---------- */
export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** rows: label and value pairs shown as a small table; link: path inside the app, e.g. /events/ev-1 */
/* Escaped text with web addresses turned into links */
const linkify = (text: string) => esc(text).replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" style="color:#6d28d9">${u}</a>`);

/* more: extra paragraphs after the intro (line breaks are kept, web addresses become links) */
export function layout(o: { title: string; intro: string; more?: string[]; rows?: [string, string][]; link?: { label: string; path: string }; footer?: string }) {
  const base = appUrl(), href = o.link && base ? base + o.link.path : '';
  const rows = (o.rows ?? []).filter(r => r[1]);
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Segoe UI,Arial,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px">
<tr><td style="padding:18px 24px;border-bottom:1px solid #e4e4e7;font-weight:700;font-size:15px">PlacementHub <span style="color:#6d28d9">Competitions</span></td></tr>
<tr><td style="padding:22px 24px">
<h1 style="margin:0 0 8px;font-size:19px;line-height:1.3">${esc(o.title)}</h1>
${o.intro ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#3f3f46">${esc(o.intro)}</p>` : ''}
${(o.more ?? []).map(m => `<p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#3f3f46;white-space:pre-line">${linkify(m)}</p>`).join('')}
${rows.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14px;margin:0 0 16px">${rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#71717a;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;vertical-align:top">${esc(v)}</td></tr>`).join('')}</table>` : ''}
${href ? `<a href="${esc(href)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 16px;border-radius:6px">${esc(o.link!.label)}</a>` : ''}
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a">${esc(o.footer || 'You receive this because of your role in the PlacementHub Competition Management System.')}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [o.title, '', ...(o.intro ? [o.intro] : []), ...(o.more ?? []).flatMap(m => ['', m]), ...(rows.length ? ['', ...rows.map(([k, v]) => `${k}: ${v}`)] : []), ...(href ? ['', `${o.link!.label}: ${href}`] : []), '', '— PlacementHub Competitions'].join('\n');
  return { html, text };
}
