import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { ROLES } from '@/db/schema';
import { currentUser } from '@/lib/session';
import { can, PERMISSIONS, ROLE_PERMISSIONS, type Permission } from '@/lib/permissions';
import { getSetting, getSettingInfo } from '@/lib/settings';
import { CcForm, LinkTemplateForm } from '@/components/college-admin';
import { fillTemplate } from '@/lib/college-mail';
import { fmt, ROLE_TITLE } from '@/lib/format';
import { RestoreDemoForm, TestEmailForm } from '@/components/admin-forms';
import { appUrl, isMailConfigured, mailFrom, qaCopyAddress } from '@/lib/mail';
import { setShowDemoCredentials } from '../actions';

export const metadata = { title: 'System settings' };

const ROLE_COL = ROLES.map(r => [r, r === 'participant' ? 'Student' : r === 'admin' ? 'Super admin' : ROLE_TITLE[r]] as const);

export default async function SettingsPage() {
  const me = await currentUser();
  if (!me) redirect('/login');
  if (!can(me, 'system.settings')) redirect('/');
  const demo = await getSettingInfo('show_demo_credentials'), on = demo.value === 'true';
  const [tplSubject, tplBody] = await Promise.all([getSettingInfo('college_link_subject'), getSettingInfo('college_link_body')]);
  const tpl = { updatedAt: tplBody.updatedAt ?? tplSubject.updatedAt };
  const [by] = demo.updatedBy ? await db().select({ name: s.users.name }).from(s.users).where(eq(s.users.id, demo.updatedBy)).limit(1) : [];

  return (
    <>
      <div className="ph"><div><h1>System settings</h1><p>Settings that apply to the whole system, not to one event.</p></div></div>

      <section className="card" aria-labelledby="h-signin">
        <h2 className="h3" id="h-signin">Demo accounts on the sign-in page</h2>
        <p className="xs mt1">{on ? 'Shown.' : 'Hidden.'} The sign-in page {on ? 'lists' : 'does not list'} every demo account with its password, in an expandable section.
          {demo.updatedAt && <> Last changed {fmt(demo.updatedAt)}{by ? ` by ${by.name}` : ''}.</>}</p>
        <form action={setShowDemoCredentials} className="mt3">
          <input type="hidden" name="value" value={on ? 'false' : 'true'} />
          <button type="submit" className="btn o">{on ? 'Hide the demo accounts' : 'Show the demo accounts'}</button>
        </form>
      </section>

      <section className="card mt4" aria-labelledby="h-mail">
        {(() => { const ok = isMailConfigured(), from = mailFrom(), copy = qaCopyAddress(), site = appUrl(); return (<>
          <div className="row between wrap"><h2 className="h3" id="h-mail">Email (ZeptoMail)</h2><span className={'badge ' + (ok ? 's-ok' : 's-warn')}>{ok ? 'Set up' : 'Not set up'}</span></div>
          <p className="xs mt1">{ok ? <>Emails are sent from <b>{from.name} &lt;{from.address}&gt;</b>.</> : <>No email is sent until <code>ZEPTOMAIL_API_KEY</code> and <code>ZEPTOMAIL_FROM_EMAIL</code> are set in the environment (Vercel or AWS), followed by a redeploy.</>}
            {' '}The system sends only a few emails: to the organiser when an event is created, a stage is added or the event status changes; to organisers when a forum post waits for approval; and to a person whose password is changed or reset.</p>
          <p className="xs mt1 muted">QA copy: {copy ? <>on, every email is also sent to {copy}.</> : 'off.'} Links in emails: {site || 'not set (add APP_URL)'}.</p>
          {ok && <div className="mt3"><TestEmailForm to={me.email} /></div>}
        </>); })()}
      </section>

      <section className="card mt4" aria-labelledby="h-cc">
        <h2 className="h3" id="h-cc">Copy address for college emails</h2>
        <p className="xs mt1">Every email to a college (the registration link and the student list) is also copied to this address, so you can see it went out. Each college has one contact email on the Colleges page.</p>
        <div className="mt3"><CcForm email={await getSetting('cc_email')} /></div>
      </section>

      <section className="card mt4" aria-labelledby="h-tpl">
        {(() => {
          const sample = { college: 'Sample Institute of Technology', link: `${appUrl() || 'https://your-site'}/join/…`, valid_until: 'Fri 29 Jan, 18:00' };
          return (<>
            <h2 className="h3" id="h-tpl">Email to colleges: registration link</h2>
            <p className="xs mt1">The text of the email sent by <b>Email link</b> on the Colleges screen. A ready-made draft is already here; change it as you like. These words are filled in for each college: <code>{'{college}'}</code> (the college name), <code>{'{link}'}</code> (its unique link, required) and <code>{'{valid_until}'}</code> (the date the link stops working). {tpl.updatedAt ? <>Last changed {fmt(tpl.updatedAt)}.</> : <>Not changed yet, so the default draft is used.</>}</p>
            <div className="split mt3">
              <div style={{ minWidth: 0 }}><LinkTemplateForm subject={tplSubject.value} body={tplBody.value} /></div>
              <div style={{ minWidth: 0 }}>
                <div className="lbl">Preview (sample college)</div>
                <div className="card" style={{ background: '#fafafa' }}>
                  <div className="b">{fillTemplate(tplSubject.value, sample)}</div>
                  <div className="xs mt2" style={{ whiteSpace: 'pre-line' }}>{fillTemplate(tplBody.value, sample)}</div>
                  <div className="mt3"><span className="btn p sm" aria-hidden="true">This is your unique link</span></div>
                </div>
              </div>
            </div>
          </>);
        })()}
      </section>

      <section className="card mt4" aria-labelledby="h-restore">
        <h2 className="h3" id="h-restore">Restore demo passwords</h2>
        <p className="xs mt1">Puts every demo account back to the password in the list (username followed by 123) and enables any that were disabled. Use it after testing password changes. Everyone using a demo account is signed out, except you.</p>
        <div className="mt3"><RestoreDemoForm /></div>
      </section>

      <section className="card mt4" aria-labelledby="h-perm">
        <h2 className="h3" id="h-perm">Who can do what</h2>
        <p className="xs mt1">For now the organiser and the platform owner are the same organisation, so the organiser has every permission, including these system settings. The super admin has only the system permissions. This can be split later.</p>
        <div className="tbl mt3"><div className="tscroll"><table className="t">
          <thead><tr><th scope="col">Permission</th>{ROLE_COL.map(([r, l]) => <th scope="col" key={r}>{l}</th>)}</tr></thead>
          <tbody>{(Object.keys(PERMISSIONS) as Permission[]).map(p => (
            <tr key={p}><th scope="row" className="xs" style={{ fontWeight: 500, textAlign: 'left' }}>{PERMISSIONS[p]}</th>
              {ROLE_COL.map(([r, l]) => <td key={r} className="xs">{ROLE_PERMISSIONS[r].includes(p) ? <span className="badge s-ok">Yes<span className="sr-only">, {l}</span></span> : <span className="muted">No<span className="sr-only">, {l}</span></span>}</td>)}
            </tr>))}
          </tbody>
        </table></div></div>
      </section>
    </>
  );
}
