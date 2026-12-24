/* CSV for downloads. A cell that starts with = + - or @ is made harmless so Excel does not run it as a formula. */
const cell = (v: unknown) => {
  let t = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
/** Rows to a CSV text with a byte-order mark (Excel opens it as UTF-8) */
export const toCsv = (rows: unknown[][]) => '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
export const csvResponse = (name: string, body: string) => new Response(body, {
  headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' },
});
