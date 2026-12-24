/* Checks the rule: nothing exists for the super admin that the organiser does not also have.
     npm run test:permissions
   1. every permission of the super admin is also a permission of the organiser
   2. no screen hard-codes the super admin role as a way to reach something (a role check on 'admin' must only show a label)
   Prints the table of who has what. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PERMISSIONS, ROLE_PERMISSIONS, type Permission } from '../src/lib/permissions';

let bad = 0;
const ok = (c: boolean, m: string, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? `  [${x}]` : '')); if (!c) bad++; };

const org = new Set(ROLE_PERMISSIONS.organiser), adm = ROLE_PERMISSIONS.admin;
const onlyAdmin = adm.filter(p => !org.has(p));
ok(onlyAdmin.length === 0, 'every super admin permission is also an organiser permission', onlyAdmin.join(', '));
ok(Object.keys(PERMISSIONS).every(p => org.has(p as Permission)), 'the organiser has every permission that exists (today)');

// A role check on 'admin' is only allowed where it picks a label ("Super admin"), never to open a screen or an action
const walk = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : []; });
const hits: string[] = [];
for (const f of walk('src')) {
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (/role\s*[!=]==\s*'admin'|includes\('admin'\)/.test(line) && !/Super admin/.test(line) && !/roleLabel|ROLE_TITLE/.test(line)) hits.push(`${f}:${i + 1}  ${line.trim().slice(0, 100)}`);
  });
}
// the colleges page lets the super admin in as well as the organiser: allowed, because the organiser is in the same list
const real = hits.filter(h => !/colleges[\\/]page\.tsx/.test(h) || !/'organiser'/.test(h));
ok(real.length === 0, 'no screen opens only for the super admin', real.join(' | '));

console.log('\nPermission'.padEnd(20) + 'organiser'.padEnd(12) + 'super admin');
for (const p of Object.keys(PERMISSIONS) as Permission[]) console.log(p.padEnd(19) + (org.has(p) ? 'yes' : '-').padEnd(12) + (adm.includes(p) ? 'yes' : '-'));
console.log(bad ? `\n${bad} FAILED` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
