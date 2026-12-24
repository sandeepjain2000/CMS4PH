/* Build "?a=1&b=2" from the current filters, changing some of them. Empty values are left out. */
export type Params = Record<string, string | number | undefined | null>;
export function qs(params: Params, patch: Params = {}) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...patch })) if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
}
/** The part of the page's search params that a link should carry, as plain strings */
export const pick = (sp: Record<string, string | string[] | undefined>, keys: string[]): Record<string, string> =>
  Object.fromEntries(keys.map(k => [k, Array.isArray(sp[k]) ? sp[k]![0] : sp[k]]).filter(([, v]) => typeof v === 'string' && v !== '')) as Record<string, string>;
