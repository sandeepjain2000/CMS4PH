import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { can } from '@/lib/permissions';
import { getSetting } from '@/lib/settings';
import { isMailConfigured } from '@/lib/mail';
import { isTeamsConfigured, teamsOrganizer } from '@/lib/graph';
import { isS3Configured } from '@/lib/s3';
import { saveIntegrations } from '@/app/(app)/events/compete-actions';
import { TeamsTestButton } from '@/components/compete-forms';

export const metadata = { title: 'Integrations' };

export default async function IntegrationsPage() {
  const u = await currentUser();
  if (!u) redirect('/login');
  if (!can(u, 'system.settings')) redirect('/');
  const flags = {
    ph_sso: await getSetting('ph_sso'), ph_profile: await getSetting('ph_profile'),
    ph_deeplink: await getSetting('ph_deeplink'), ph_results: await getSetting('ph_results'),
    ai_assist: await getSetting('ai_assist'),
  };
  const mail = isMailConfigured(), teams = isTeamsConfigured(), s3 = isS3Configured();
  const chk = (k: keyof typeof flags, label: string, help: string) => (
    <label className="chk" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 10 }}>
      <input type="checkbox" name={k} defaultChecked={flags[k] === 'true'} />
      <span><b>{label}</b><div className="sub">{help}</div></span>
    </label>
  );
  return (
    <>
      <div className="ph"><div><h1>Integrations</h1><p>PlacementHub, email, Microsoft Teams and a placeholder for AI assistance.</p></div></div>
      <section className="card">
        <h2 className="h3">Live connections</h2>
        <p className="xs mt2">Email (ZeptoMail): <b>{mail ? 'Set up' : 'Not set up'}</b></p>
        <p className="xs mt1">Microsoft Teams meetings: <b>{teams ? `Settings present (organiser ${teamsOrganizer()})` : 'Waiting for MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET and MS_ORGANIZER_USER'}</b></p>
        <p className="xs muted mt1">Settings present does not prove the secret works. Test the connection: it signs in to Microsoft, creates a test meeting for the organiser and deletes it, and tells you what to fix if a step fails. MS_ORGANIZER_ID (the organiser’s Entra object ID) is also needed. Failed meeting creates are in the Audit log.</p>
        <TeamsTestButton />
        <p className="xs mt3">Session reminder emails (daily at 08:00 IST): <b>{process.env.CRON_SECRET ? 'Set up' : 'Waiting for CRON_SECRET'}</b></p>
        <p className="xs mt1">File uploads (AWS S3, same names as PlacementHub): <b>{s3 ? 'Set up' : 'Not set up'}</b></p>
        <p className="xs muted mt2">S3 uses AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and S3_BUCKET_NAME. Objects are stored under competitions/.</p>
      </section>
      <form action={saveIntegrations} className="card mt4">
        <h2 className="h3">PlacementHub</h2>
        {chk('ph_sso', 'Single sign-on', 'Students use the same PlacementHub account. Simulated flag until SSO is wired.')}
        {chk('ph_profile', 'Student profile', 'Pull profile fields from PlacementHub.')}
        {chk('ph_deeplink', 'Deep links', 'Open a competition from PlacementHub.')}
        {chk('ph_results', 'Push results', 'Send disclosed results back to PlacementHub. Off until that API exists.')}
        <h2 className="h3 mt4">AI</h2>
        {chk('ai_assist', 'AI assistance (placeholder)', 'Off. No model is called. Turn on later when an AI provider is chosen.')}
        <div className="mt3"><button className="btn p" type="submit">Save flags</button></div>
      </form>
    </>
  );
}
