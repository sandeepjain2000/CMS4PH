/* The email that sends a college its registration link: reading the saved text, filling the placeholders, and checking an edit. */
import { getSetting } from '@/lib/settings';
import { LINK_PLACEHOLDERS } from '@/lib/college-mail-defaults';

export { DEFAULT_LINK_BODY, DEFAULT_LINK_SUBJECT, LINK_PLACEHOLDERS } from '@/lib/college-mail-defaults';

export const getLinkTemplate = async () => ({ subject: await getSetting('college_link_subject'), body: await getSetting('college_link_body') });

/** {college}, {link} and {valid_until} are replaced. Anything else in brackets is left as it is. */
export const fillTemplate = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));

/** Why an edited template cannot be saved, or null when it is fine */
export function templateProblem(subject: string, body: string): string | null {
  if (subject.trim().length < 3) return 'Write a subject of at least 3 characters.';
  if (subject.length > 200) return 'The subject can have at most 200 characters.';
  if (body.trim().length < 20) return 'Write the message text.';
  if (body.length > 4000) return 'The message can have at most 4000 characters.';
  if (!body.includes('{link}')) return 'The message must contain {link}, otherwise the college never receives its link.';
  const allowed = Object.keys(LINK_PLACEHOLDERS), unknown = [...new Set([...(subject + body).matchAll(/\{(\w+)\}/g)].map(m => m[1]).filter(k => !allowed.includes(k)))];
  if (unknown.length) return `Unknown placeholder${unknown.length === 1 ? '' : 's'}: ${unknown.map(k => `{${k}}`).join(', ')}. You can use ${allowed.map(k => `{${k}}`).join(', ')}.`;
  return null;
}
