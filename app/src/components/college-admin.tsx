'use client';
import { useActionState, useState } from 'react';
import { Submit } from './forms';
import { saveCcEmail, saveContactEmail, sendAllLinks, uploadColleges, type CollegeState } from '@/app/(app)/admin/college-actions';

type Act = (prev: CollegeState, f: FormData) => Promise<CollegeState>;

const Msg = ({ s }: { s: CollegeState }) => (
  <div role="status" aria-live="polite">
    {s.error && <div className="alert red xs mt1" role="alert"><span className="ico">!</span><div>{s.error}</div></div>}
    {s.ok && <div className="alert ok xs mt1"><span className="ico">✓</span><div>{s.ok}</div></div>}
  </div>
);

// A small button that runs one action for one college and shows the result under it
export function RowAction({ action, collegeId, label, busy, className = 'btn o sm' }: { action: Act; collegeId: string; label: string; busy: string; className?: string }) {
  const [state, run] = useActionState<CollegeState, FormData>(action, {});
  return (
    <form action={run} className="inline">
      <input type="hidden" name="collegeId" value={collegeId} />
      <Submit busy={busy} className={className}>{label}</Submit>
      <Msg s={state} />
    </form>
  );
}

export function CopyLink({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <input className="in" readOnly value={url} aria-label={label} style={{ minWidth: 0, width: 220, fontSize: 12 }} onFocus={e => e.currentTarget.select()} />
      <button type="button" className="btn o sm" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the field is selectable */ } }}>{copied ? 'Copied' : 'Copy'}<span className="sr-only"> link for {label}</span></button>
    </div>
  );
}

export function EmailEditor({ collegeId, email, name }: { collegeId: string; email: string | null; name: string }) {
  const [state, run] = useActionState<CollegeState, FormData>(saveContactEmail, {});
  return (
    <form action={run}>
      <input type="hidden" name="collegeId" value={collegeId} />
      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <input className="in" type="email" name="email" defaultValue={email ?? ''} aria-label={`Contact email of ${name}`} placeholder="contact@college.edu" style={{ minWidth: 0, width: 210, fontSize: 13 }} autoComplete="off" />
        <Submit busy="…" className="btn o sm">Save</Submit>
      </div>
      <Msg s={state} />
    </form>
  );
}

export function UploadColleges() {
  const [state, run] = useActionState<CollegeState, FormData>(uploadColleges, {});
  return (
    <form action={run} noValidate>
      <div className="fld"><label className="lbl" htmlFor="col-file">CSV file</label><input className="in" id="col-file" name="file" type="file" accept=".csv,text/csv" /></div>
      <div className="fld"><label className="lbl" htmlFor="col-text">Or paste the rows here</label>
        <textarea className="in" id="col-text" name="csv" rows={4} spellCheck={false} placeholder={'college name,email\nWestbridge Institute of Technology,office@westbridge.edu'} /></div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Submit busy="Uploading…">Upload</Submit></div>
      <Msg s={state} />
      {state.skipped && state.skipped.length > 0 && (
        <div className="alert red xs mt2"><span className="ico">!</span><div><b>{state.skipped.length} row{state.skipped.length === 1 ? '' : 's'} skipped:</b>
          <ul style={{ paddingLeft: 20 }}>{state.skipped.slice(0, 30).map(x => <li key={x.row}>Row {x.row}, {x.who}: {x.why}</li>)}</ul>
          {state.skipped.length > 30 && <div>…and {state.skipped.length - 30} more.</div>}</div></div>
      )}
    </form>
  );
}

export function SendAllForm() {
  const [state, run] = useActionState<CollegeState, FormData>(sendAllLinks, {});
  return (
    <form action={run}>
      <label className="row xs" style={{ gap: 8 }}><input type="checkbox" name="confirm" /> Yes, email the link to every college that has a contact email and an active link</label>
      <div className="mt2"><Submit busy="Sending…" className="btn o">Send to all colleges</Submit></div>
      <Msg s={state} />
    </form>
  );
}

export function CcForm({ email }: { email: string }) {
  const [state, run] = useActionState<CollegeState, FormData>(saveCcEmail, {});
  return (
    <form action={run} noValidate>
      <div className="row" style={{ gap: 8 }}>
        <input className="in" type="email" name="email" defaultValue={email} aria-label="Copy address for college emails" style={{ maxWidth: 320 }} autoComplete="off" />
        <Submit busy="Saving…">Save</Submit>
      </div>
      <Msg s={state} />
    </form>
  );
}
