'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { Field, Submit, useFocusFirstError } from './forms';
import { resetPassword, restoreDemoPasswords, sendTestEmail, type AdminState } from '@/app/(app)/admin/actions';
import { changePassword, type PasswordState } from '@/app/(app)/account/actions';

const Err = ({ msg }: { msg?: string }) => msg ? <div className="alert red xs" role="alert" style={{ marginBottom: 8 }}><span className="ico">!</span><div>{msg}</div></div> : null;

/* One row of the Users table. "Reset password" opens a full-width panel in an extra row underneath,
   so the action buttons keep the same position on every row. The panel stays in the HTML (hidden),
   so the form also works without JavaScript. */
export function UserRow({ userId, name, cells, disable, colSpan }: { userId: string; name: string; cells: React.ReactNode; disable: React.ReactNode; colSpan: number }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null), pid = 'reset-' + userId;
  const close = () => { setOpen(false); btn.current?.focus(); };
  return (
    <>
      <tr className={open ? 'sel' : undefined}>
        {cells}
        <td className="right">
          <div className="acts">
            <button ref={btn} type="button" className="btn o sm" aria-expanded={open} aria-controls={pid} onClick={() => setOpen(o => !o)}>Reset password<span className="sr-only"> for {name}</span></button>
            {disable}
          </div>
        </td>
      </tr>
      <tr id={pid} className="row-panel" hidden={!open}>
        <td colSpan={colSpan}><ResetPasswordForm userId={userId} name={name} open={open} onCancel={close} /></td>
      </tr>
    </>
  );
}

// The new password is shown once, after saving
function ResetPasswordForm({ userId, name, open, onCancel }: { userId: string; name: string; open: boolean; onCancel: () => void }) {
  const [state, action] = useActionState<AdminState, FormData>(resetPassword, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  useEffect(() => { if (open) ref.current?.querySelector<HTMLInputElement>('input[name=password]')?.focus(); }, [open]);
  if (state.ok && state.password) return (
    <div className="alert ok xs" role="status" style={{ maxWidth: 560 }}>
      <span className="ico">✓</span>
      <div>{state.ok}<div className="mt1">New password: <code className="b" style={{ userSelect: 'all' }}>{state.password}</code></div>
        <div className="xxs mt1">Share it privately. It is not shown again.</div></div>
    </div>
  );
  return (
    <form ref={ref} action={action} noValidate aria-label={`Reset password for ${name}`} style={{ maxWidth: 560 }}>
      <input type="hidden" name="userId" value={userId} />
      <Field label={`New password for ${name}`} name="password" error={state.fieldErrors?.password} help="Leave empty to generate one. At least 8 characters with a letter and a number.">
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="password" type="text" autoComplete="off" spellCheck={false} aria-invalid={p.invalid} aria-describedby={p.describedBy} />}
      </Field>
      <Err msg={state.error} />
      <div className="row">
        <Submit busy="Saving…" className="btn p sm">Save new password</Submit>
        <button type="button" className="btn o sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function RestoreDemoForm() {
  const [state, action] = useActionState<AdminState, FormData>(restoreDemoPasswords, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  if (state.ok) return <div className="alert ok xs" role="status"><span className="ico">✓</span><div>{state.ok}</div></div>;
  return (
    <form ref={ref} action={action} noValidate>
      <div className="fld">
        <label className="chk"><input type="checkbox" name="confirm" value="yes" aria-invalid={!!state.fieldErrors?.confirm} aria-describedby={state.fieldErrors?.confirm ? 'restore-e' : undefined} /> I understand that everyone using a demo account is signed out</label>
        {state.fieldErrors?.confirm && <div className="errt" id="restore-e">{state.fieldErrors.confirm}</div>}
      </div>
      <Err msg={state.error} />
      <Submit busy="Restoring…" className="btn dg">Restore demo passwords</Submit>
    </form>
  );
}

export function TestEmailForm({ to }: { to: string }) {
  const [state, action] = useActionState<AdminState, FormData>(sendTestEmail, {});
  return (
    <form action={action} noValidate>
      <Err msg={state.error} />
      <div role="status" aria-live="polite">{state.ok && <div className="alert ok xs" style={{ marginBottom: 8 }}><span className="ico">✓</span><div>{state.ok}</div></div>}</div>
      <Submit busy="Sending…" className="btn o">Send a test email to {to}</Submit>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action] = useActionState<PasswordState, FormData>(changePassword, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  const fe = state.fieldErrors ?? {};
  return (
    <form ref={ref} action={action} className="card" noValidate>
      <Field label="Current password" name="current" error={fe.current} required>
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="current" type="password" autoComplete="current-password" aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
      </Field>
      <Field label="New password" name="next" error={fe.next} required help="At least 8 characters with a letter and a number.">
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="next" type="password" autoComplete="new-password" aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
      </Field>
      <Field label="Type the new password again" name="again" error={fe.again} required>
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="again" type="password" autoComplete="new-password" aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
      </Field>
      <Err msg={state.error} />
      <div role="status" aria-live="polite">{state.ok && <div className="alert ok xs" style={{ marginBottom: 8 }}><span className="ico">✓</span><div>{state.ok}</div></div>}</div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Submit busy="Saving…">Change password</Submit></div>
    </form>
  );
}
