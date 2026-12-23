/* Certificate file names and matching. Pure functions: no database, no network.

   The rule for a certificate file name:
     First_Last.pdf                      the participant's first name and last name only, middle names left out
     First_Last_PH00042.pdf              the same plus the participant ID, to tell namesakes apart
   Words are separated by an underscore (spaces are accepted too). Case, accents, dots and apostrophes do not matter.
   PDF, PNG and JPG are accepted. A participant with no last name cannot be matched by file name: the organiser
   uploads that certificate from the participant's own row instead. */

export const CERT_EXT = ['pdf', 'png', 'jpg', 'jpeg'] as const;
export const CERT_MIME: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
// One request through Vercel is limited to 4.5 MB, so a certificate can be at most 4 MB
export const CERT_MAX_BYTES = 4_000_000;
export const THUMB_MAX_BYTES = 300_000;
export const CODE_RE = /^PH\d{4,}$/i;

const strip = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
/** Letters and digits only, lower case, no accents: "D'Souza" and "dsouza" are the same */
export const norm = (s: string) => strip(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const fileSafe = (s: string) => strip(s).replace(/[^A-Za-z0-9-]/g, '');

/** First word and last word of a name. A name with one word has no last name. */
export function nameParts(full: string): { first: string; last: string | null } {
  const t = full.trim().split(/\s+/).filter(Boolean);
  return { first: t[0] ?? '', last: t.length > 1 ? t[t.length - 1] : null };
}

/** The file name a participant's certificate should have, without the extension. Null when there is no last name. */
export function baseName(full: string, code?: string | null, withCode = false): string | null {
  const { first, last } = nameParts(full);
  if (!first || !last) return null;
  const b = `${fileSafe(first)}_${fileSafe(last)}`;
  return withCode && code ? `${b}_${code.toUpperCase()}` : b;
}

/** Name for the downloaded file. Includes the ID only when the participant has a namesake. */
export function downloadName(full: string, code: string | null | undefined, namesake: boolean, ext: string): string {
  const b = baseName(full, code, namesake) ?? `${fileSafe(nameParts(full).first) || 'Certificate'}${code ? '_' + code.toUpperCase() : ''}`;
  return `${b}.${ext.toLowerCase()}`;
}

export type ParsedName = { ok: true; first: string; last: string; code: string | null; ext: string } | { ok: false; reason: string };

/** Read a file name such as "Neha_Iyer.pdf" or "Neha_Kumari_Iyer_PH00042.png" (a path in front is ignored) */
export function parseFileName(file: string): ParsedName {
  const base = file.split(/[\\/]/).pop() ?? file;
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
  if (!(CERT_EXT as readonly string[]).includes(ext)) return { ok: false, reason: ext ? `.${ext} is not accepted. Use PDF, PNG or JPG.` : 'The file has no extension. Use PDF, PNG or JPG.' };
  const tokens = base.slice(0, dot).split(/[_\s]+/).filter(Boolean);
  let code: string | null = null;
  if (tokens.length && CODE_RE.test(tokens[tokens.length - 1])) code = tokens.pop()!.toUpperCase();
  if (tokens.length < 2) return { ok: false, reason: 'The name needs a first and a last name, for example Neha_Iyer.pdf.' };
  return { ok: true, first: tokens[0], last: tokens[tokens.length - 1], code, ext };
}

export type Candidate = { id: string; name: string; code: string };
export type Match = { file: string } & ({ ok: true; userId: string; name: string; code: string; ext: string } | { ok: false; reason: string });

/** Which participant (among the candidates, normally one college of one event) does this file belong to? */
export function matchFile(file: string, pool: Candidate[]): Match {
  const p = parseFileName(file);
  if (!p.ok) return { file, ok: false, reason: p.reason };
  const f = norm(p.first), l = norm(p.last);
  const sameName = (c: Candidate) => { const n = nameParts(c.name); return !!n.last && norm(n.first) === f && norm(n.last) === l; };
  if (p.code) {
    const c = pool.find(x => x.code.toUpperCase() === p.code);
    if (!c) return { file, ok: false, reason: `No participant with ID ${p.code} in this college for this event.` };
    if (!nameParts(c.name).last) return { file, ok: false, reason: `${c.name} (${c.code}) has no last name. Upload from the participant's row instead.` };
    if (!sameName(c)) return { file, ok: false, reason: `The name does not match ID ${p.code}, which belongs to ${c.name}.` };
    return { file, ok: true, userId: c.id, name: c.name, code: c.code, ext: p.ext };
  }
  const hits = pool.filter(sameName);
  if (hits.length === 1) return { file, ok: true, userId: hits[0].id, name: hits[0].name, code: hits[0].code, ext: p.ext };
  if (hits.length > 1) return { file, ok: false, reason: `${hits.length} participants are called ${p.first} ${p.last}. Add the ID to the file name: ${hits.map(h => `${baseName(h.name, h.code, true)}.${p.ext}`).join(' or ')}.` };
  return { file, ok: false, reason: `No participant called ${p.first} ${p.last} in this college for this event.` };
}

/** Match a whole batch. Two files for one participant are a conflict: the first is kept, the others are refused. */
export function matchBatch(files: string[], pool: Candidate[]): Match[] {
  const first = new Map<string, string>();
  return files.map(file => {
    const m = matchFile(file, pool);
    if (!m.ok) return m;
    const seen = first.get(m.userId);
    if (seen) return { file, ok: false, reason: `Another file in this upload (${seen}) is already for ${m.name}. Keep one.` };
    first.set(m.userId, file);
    return m;
  });
}

/** The real type of the file from its first bytes, or null. A renamed .exe is not a PDF. */
export function sniff(bytes: Uint8Array): 'pdf' | 'png' | 'jpg' | null {
  const b = (...v: number[]) => v.every((x, i) => bytes[i] === x);
  if (bytes.length > 5 && b(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'pdf';
  if (bytes.length > 8 && b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (bytes.length > 3 && b(0xff, 0xd8, 0xff)) return 'jpg';
  return null;
}
