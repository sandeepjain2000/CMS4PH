'use client';
import { useActionState, useRef, useState } from 'react';
import { Field, Submit, useFocusFirstError } from './forms';
import {
  createCollege, replaceEmail, saveCcEmail, saveCollegeDetails, saveLinkTemplate, sendAllLinks, uploadColleges, type CollegeState,
} from '@/app/(app)/admin/college-actions';
import { useFormStatus } from 'react-dom';

type Act = (prev: CollegeState, f: FormData) => Promise<CollegeState>;

const Msg = ({ s }: { s: CollegeState }) => (
  <div role="status" aria-live="polite">
    {s.error && <div className="alert red xs mt1" role="alert"><span className="ico">!</span><div>{s.error}</div></div>}
    {s.ok && <div className="alert ok xs mt1"><span className="ico">✓</span><div>{s.ok}</div></div>}
  </div>
);

// One button for one college (a form with a hidden id). The result shows under the button; an icon button shows it in a small
// box under the icon that can be closed. confirmText asks "are you sure" first.
export function RowAction({ action, collegeId, label, busy, className = 'btn o sm', confirmText, icon }: { action: Act; collegeId: string; label: string; busy: string; className?: string; confirmText?: string; icon?: React.ReactNode }) {
  const [state, run] = useActionState<CollegeState, FormData>(action, {});
  const [closed, setClosed] = useState<CollegeState | null>(null);
  const show = (state.ok || state.error) && state !== closed;
  const ask = (e: React.FormEvent) => { if (confirmText && !window.confirm(confirmText)) e.preventDefault(); };
  if (!icon) {
    return (
      <form action={run} className="inline" onSubmit={ask}>
        <input type="hidden" name="collegeId" value={collegeId} />
        <Submit busy={busy} className={className}>{label}</Submit>
        <Msg s={state} />
      </form>
    );
  }
  return (
    <form action={run} onSubmit={ask} style={{ position: 'relative' }}>
      <input type="hidden" name="collegeId" value={collegeId} />
      <IconSubmit label={label}>{icon}</IconSubmit>
      {show && (
        <div className="card" role="status" style={{ position: 'absolute', right: 0, top: 36, zIndex: 30, width: 260, padding: 10, textAlign: 'left', boxShadow: '0 8px 24px rgb(15 23 42/.14)' }}>
          <div className={'xs ' + (state.error ? 'b' : '')} style={{ color: state.error ? 'var(--fail-text)' : undefined }}>{state.error ?? state.ok}</div>
          <button type="button" className="ulink xs mt1" onClick={() => setClosed(state)}>Close</button>
        </div>
      )}
    </form>
  );
}

function IconSubmit({ label, children }: { label: string; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="icon-btn" aria-label={label} title={label} disabled={pending} aria-disabled={pending} style={pending ? { opacity: 0.6 } : undefined}>{children}</button>;
}

export function CopyLink({ url, label, compact }: { url: string; label: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the field is selectable */ } };
  if (compact) return <button type="button" className="btn o sm" onClick={copy}>{copied ? 'Copied' : 'Copy link'}<span className="sr-only"> for {label}</span></button>;
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <input className="in" readOnly value={url} aria-label={label} style={{ minWidth: 0, width: 260, fontSize: 12 }} onFocus={e => e.currentTarget.select()} />
      <button type="button" className="btn o sm" onClick={copy}>{copied ? 'Copied' : 'Copy'}<span className="sr-only"> link for {label}</span></button>
    </div>
  );
}
/* ---------- Add and edit a college ---------- */
type Initial = { id: string; name: string; shortName: string | null; contactName: string | null; contactEmail: string | null; address: string | null; city: string | null; state: string | null; pin: string | null; maps: string | null; guides: string | null };

export function CollegeForm({ initial }: { initial?: Initial }) {
  const [state, run] = useActionState<CollegeState, FormData>(initial ? saveCollegeDetails : createCollege, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  const fe = state.fieldErrors ?? {};
  const emailFixed = !!initial?.contactEmail;
  const text = (name: string, p: { id: string; invalid: boolean; describedBy?: string }, value: string | null | undefined, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name={name} defaultValue={state.values?.[name] ?? value ?? ''} aria-invalid={p.invalid || undefined} aria-describedby={p.describedBy} {...extra} />;
  return (
    <form ref={ref} action={run} noValidate>
      {initial && <input type="hidden" name="collegeId" value={initial.id} />}
      <div className="split">
        <div style={{ minWidth: 0 }}>
          <Field label="College name" name="name" error={fe.name} required help={initial ? 'Renaming moves its students and faculty to the new name.' : undefined}>{p => text('name', p, initial?.name, { required: true, maxLength: 160, autoFocus: !initial })}</Field>
          <Field label="Contact person" name="contactName" error={fe.contactName} help="Who at the college receives the emails.">{p => text('contactName', p, initial?.contactName, { maxLength: 120, autoComplete: 'off' })}</Field>
          {emailFixed ? (
            <div className="fld">
              <div className="lbl">Contact email</div>
              <div><b>{initial!.contactEmail}</b> <span className="badge s-pend">Cannot be changed</span></div>
              <div className="help">The email identifies the record. If it is wrong, use "Replace the email" on this page: a new record is made and this one is disabled.</div>
            </div>
          ) : (
            <Field label="Contact email" name="email" error={fe.email} required help="Cannot be changed after saving. If it turns out wrong, the record is replaced by a new one.">{p => text('email', p, '', { type: 'email', autoComplete: 'off', autoCapitalize: 'none', spellCheck: false })}</Field>
          )}
          <Field label="Short name" name="shortName" error={fe.shortName}>{p => text('shortName', p, initial?.shortName, { maxLength: 20 })}</Field>
        </div>
        <div style={{ minWidth: 0 }}>
          <Field label="Address" name="address" error={fe.address}>{p => text('address', p, initial?.address, { maxLength: 300 })}</Field>
          <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
            <div style={{ flex: 2, minWidth: 0 }}><Field label="City" name="city" error={fe.city}>{p => text('city', p, initial?.city, { maxLength: 80 })}</Field></div>
            <div style={{ flex: 2, minWidth: 0 }}><Field label="State" name="state" error={fe.state}>{p => text('state', p, initial?.state, { maxLength: 80 })}</Field></div>
            <div style={{ flex: 1, minWidth: 0 }}><Field label="PIN" name="pin" error={fe.pin}>{p => text('pin', p, initial?.pin, { maxLength: 12 })}</Field></div>
          </div>
          <Field label="Google Maps link" name="maps" error={fe.maps}>{p => text('maps', p, initial?.maps, { maxLength: 400, placeholder: 'https://maps.google.com/…' })}</Field>
          <Field label="Notes" name="guides" error={fe.guides}>{p => <textarea className="in" id={p.id} name="guides" rows={3} defaultValue={state.values?.guides ?? initial?.guides ?? ''} maxLength={2000} />}</Field>
        </div>
      </div>
      <Msg s={state} />
      <div className="row mt3" style={{ gap: 8 }}>
        <Submit busy="Saving…">{initial ? 'Save changes' : 'Add college'}</Submit>
        <a className="btn o" href={initial ? `/admin/colleges/${initial.id}` : '/admin/colleges'}>Cancel</a>
      </div>
    </form>
  );
}

// The email was wrong: make a new record with the right one and disable this one
export function ReplaceEmailForm({ collegeId, current }: { collegeId: string; current: string }) {
  const [state, run] = useActionState<CollegeState, FormData>(replaceEmail, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  const fe = state.fieldErrors ?? {};
  return (
    <form ref={ref} action={run} noValidate>
      <input type="hidden" name="collegeId" value={collegeId} />
      <p className="xs">Current email: <b>{current}</b></p>
      <Field label="Correct email" name="newEmail" error={fe.newEmail} required>
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="newEmail" type="email" defaultValue={state.values?.newEmail ?? ''} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={p.invalid || undefined} aria-describedby={p.describedBy} />}
      </Field>
      <div className="fld">
        <label className="row xs" style={{ gap: 8, alignItems: 'flex-start' }}>
          <input type="checkbox" name="confirm" />
          <span>I understand that a new record is made with this email, and this record is disabled: its link stops working and it gets no more emails. Nothing is deleted.</span>
        </label>
        {fe.confirm && <div className="errt">{fe.confirm}</div>}
      </div>
      <Msg s={state} />
      <Submit busy="Replacing…" className="btn dg">Replace the email</Submit>
    </form>
  );
}

/* ---------- Upload, send all, settings ---------- */
export function UploadColleges() {
  const [state, run] = useActionState<CollegeState, FormData>(uploadColleges, {});
  return (
    <form action={run} noValidate>
      <div className="fld"><label className="lbl" htmlFor="col-file">CSV file</label><input className="in" id="col-file" name="file" type="file" accept=".csv,text/csv" /></div>
      <div className="fld"><label className="lbl" htmlFor="col-text">Or paste the rows here</label>
        <textarea className="in" id="col-text" name="csv" rows={4} spellCheck={false} placeholder={'college name,email,contact person\nWestbridge Institute of Technology,office@westbridge.edu,Dr. A. Rao'} /></div>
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
        <input className="in" type="email" name="email" defaultValue={state.values?.email ?? email} aria-label="Copy address for college emails" style={{ maxWidth: 320 }} autoComplete="off" />
        <Submit busy="Saving…">Save</Submit>
      </div>
      <Msg s={state} />
    </form>
  );
}

export function LinkTemplateForm({ subject, body }: { subject: string; body: string }) {
  const [state, run] = useActionState<CollegeState, FormData>(saveLinkTemplate, {});
  return (
    <form action={run} noValidate>
      <div className="fld"><label className="lbl" htmlFor="tpl-subject">Subject</label>
        <input className="in" id="tpl-subject" name="subject" defaultValue={state.values?.subject ?? subject} maxLength={200} autoComplete="off" /></div>
      <div className="fld"><label className="lbl" htmlFor="tpl-body">Message</label>
        <textarea className="in" id="tpl-body" name="body" rows={16} defaultValue={state.values?.body ?? body} maxLength={4000} spellCheck style={{ fontFamily: 'inherit' }} />
        <div className="help">Leave a blank line between paragraphs. The email also carries a button labelled "This is your unique link".</div></div>
      <Msg s={state} />
      <div className="row mt3" style={{ gap: 8 }}>
        <Submit busy="Saving…">Save text</Submit>
        <button type="submit" name="intent" value="reset" className="btn o">Restore the default text</button>
      </div>
    </form>
  );
}
