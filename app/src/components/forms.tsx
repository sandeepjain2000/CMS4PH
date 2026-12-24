'use client';
import { useActionState, useEffect, useId, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import Link from 'next/link';
import { requestReset, setPasswordFromLink, signIn, type ForgotState, type LoginState, type ResetState } from '@/app/auth-actions';
import type { Captcha } from '@/lib/captcha';
import { createQuestion, createReply, rejectPost, type FormState } from '@/app/(app)/forum/actions';

export function Submit({ children, busy, className = 'btn p' }: { children: React.ReactNode; busy: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending} aria-disabled={pending}>{pending ? busy : children}</button>;
}

type FieldProps = { label: string; name: string; error?: string; required?: boolean; help?: string; children: (p: { id: string; describedBy?: string; invalid: boolean }) => React.ReactNode };
export function Field({ label, name, error, required, help, children }: FieldProps) {
  const id = useId() + name, eid = id + '-e', hid = id + '-h';
  const describedBy = [error ? eid : '', help ? hid : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="fld">
      <label className="lbl" htmlFor={id}>{label}{required && <> <span className="req" aria-hidden="true">*</span></>}</label>
      {children({ id, describedBy, invalid: !!error })}
      {help && <div className="help" id={hid}>{help}</div>}
      {error && <div className="errt" id={eid}>{error}</div>}
    </div>
  );
}

// Focus the first invalid field after a failed submit
export function useFocusFirstError(state: unknown, ref: React.RefObject<HTMLFormElement | null>) {
  useEffect(() => { const el = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]'); el?.focus(); }, [state, ref]);
}

// The small sum on the sign-in and forgot-password forms. A new sum comes with every answer from the server.
function CaptchaField({ captcha, error }: { captcha: Captcha; error?: string }) {
  return (
    <Field label={`Security check: what is ${captcha.question}?`} name="captchaAnswer" error={error} required>
      {p => <>
        <input type="hidden" name="captchaToken" value={captcha.token} />
        <input key={captcha.token} className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="captchaAnswer" inputMode="numeric" autoComplete="off" maxLength={3} style={{ maxWidth: 120 }} aria-invalid={p.invalid || undefined} aria-required="true" aria-describedby={p.describedBy} />
      </>}
    </Field>
  );
}

export function LoginForm({ captcha }: { captcha: Captcha }) {
  const [state, action] = useActionState<LoginState, FormData>(signIn, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  const fe = state.fieldErrors ?? {};
  const sum = state.captcha ?? captcha;
  return (
    <form ref={ref} action={action} className="mt4" noValidate>
      <Field label="Username" name="username" error={fe.username} required>
        {p => <input className={'in' + (fe.username || state.error ? ' err' : '')} id={p.id} name="username" defaultValue={state.username} autoComplete="username" autoCapitalize="none" spellCheck={false} aria-invalid={fe.username || state.error ? true : undefined} aria-required="true" aria-describedby={[fe.username ? p.id + '-e' : '', state.error ? 'login-err' : ''].filter(Boolean).join(' ') || undefined} autoFocus />}
      </Field>
      <Field label="Password" name="password" error={fe.password} required>
        {p => <input className={'in' + (fe.password ? ' err' : '')} id={p.id} name="password" type="password" autoComplete="current-password" aria-invalid={fe.password ? true : undefined} aria-required="true" aria-describedby={fe.password ? p.id + '-e' : undefined} />}
      </Field>
      <CaptchaField captcha={sum} error={fe.captchaAnswer} />
      {state.error && <div id="login-err" className="alert red xs" role="alert" style={{ marginBottom: 12 }}><span className="ico">!</span><div>{state.error}</div></div>}
      <Submit busy="Signing in…" className="btn p wide">Sign in</Submit>
      <p className="xs mt3"><Link href="/forgot-password" className="ulink">Forgot password?</Link></p>
    </form>
  );
}

export function ForgotForm({ captcha }: { captcha: Captcha }) {
  const [state, action] = useActionState<ForgotState, FormData>(requestReset, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  const fe = state.fieldErrors ?? {};
  if (state.ok) return <div className="alert ok xs mt4" role="status"><span className="ico">✓</span><div>{state.ok}</div></div>;
  return (
    <form ref={ref} action={action} className="mt4" noValidate>
      <Field label="Username or email" name="who" error={fe.who} required>
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="who" defaultValue={state.who} autoComplete="username" autoCapitalize="none" spellCheck={false} aria-invalid={p.invalid || undefined} aria-required="true" aria-describedby={p.describedBy} autoFocus />}
      </Field>
      <CaptchaField captcha={state.captcha ?? captcha} error={fe.captchaAnswer} />
      <Submit busy="Sending…" className="btn p wide">Email me a link</Submit>
    </form>
  );
}

export function ResetForm({ token, invite }: { token: string; invite: boolean }) {
  const [state, action] = useActionState<ResetState, FormData>(setPasswordFromLink, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  const fe = state.fieldErrors ?? {};
  return (
    <form ref={ref} action={action} className="mt4" noValidate>
      <input type="hidden" name="token" value={token} />
      <Field label="New password" name="password" error={fe.password} required help="At least 8 characters, with a letter and a number.">
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="password" type="password" autoComplete="new-password" aria-invalid={p.invalid || undefined} aria-required="true" aria-describedby={p.describedBy} autoFocus />}
      </Field>
      <Field label="Type it again" name="again" error={fe.again} required>
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="again" type="password" autoComplete="new-password" aria-invalid={p.invalid || undefined} aria-required="true" aria-describedby={p.describedBy} />}
      </Field>
      {state.error && <div className="alert red xs" role="alert" style={{ marginBottom: 12 }}><span className="ico">!</span><div>{state.error}</div></div>}
      <Submit busy="Saving…" className="btn p wide">{invite ? 'Save password and continue' : 'Save new password'}</Submit>
    </form>
  );
}

export function QuestionForm({ events, moderator }: { events: { id: string; name: string }[]; moderator: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(createQuestion, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  const fe = state.fieldErrors ?? {}, v = state.values ?? {};
  return (
    <form ref={ref} action={action} className="card" noValidate>
      <Field label="Event" name="ev" error={fe.ev}>
        {p => <select className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="ev" defaultValue={v.ev ?? ''} aria-invalid={p.invalid} aria-describedby={p.describedBy}>
          <option value="">General (not about one event)</option>
          {events.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>}
      </Field>
      <Field label="Title" name="title" error={fe.title} required help="A short summary of your question.">
        {p => <input className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="title" maxLength={120} defaultValue={v.title} aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
      </Field>
      <Field label="Details" name="body" error={fe.body} required>
        {p => <textarea className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="body" rows={6} maxLength={1500} defaultValue={v.body} aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
      </Field>
      <p className="note">Everything here is visible to students, faculty and organisers. Do not share personal details or contact numbers. Use Messages for private matters.</p>
      {state.error && <div className="alert red xs mt3" role="alert"><span className="ico">!</span><div>{state.error}</div></div>}
      <div className="row mt3" style={{ justifyContent: 'flex-end' }}>
        <a className="btn o" href="/forum">Cancel</a>
        <Submit busy="Sending…">{moderator ? 'Publish' : 'Send for approval'}</Submit>
      </div>
    </form>
  );
}

export function ReplyForm({ questionId, moderator }: { questionId: string; moderator: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(createReply, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  // Clear the text after a successful send
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  const fe = state.fieldErrors ?? {};
  return (
    <form ref={ref} action={action} className="card mt4" noValidate>
      <input type="hidden" name="questionId" value={questionId} />
      <Field label="Your reply" name="body" error={fe.body} help={moderator ? undefined : 'The organiser checks your reply before it is published.'}>
        {p => <textarea className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="body" rows={3} maxLength={1500} defaultValue={state.values?.body} aria-invalid={p.invalid} aria-describedby={p.describedBy} />}
      </Field>
      {state.error && <div className="alert red xs" role="alert"><span className="ico">!</span><div>{state.error}</div></div>}
      <div role="status" aria-live="polite">{state.ok && <div className="alert ok xs"><span className="ico">✓</span><div>{state.ok}</div></div>}</div>
      <div className="row mt2" style={{ justifyContent: 'flex-end' }}><Submit busy="Sending…">{moderator ? 'Post reply' : 'Send for approval'}</Submit></div>
    </form>
  );
}

// Reject needs a reason, so it opens as a small inline form under the post
export function RejectForm({ kind, id }: { kind: 'question' | 'reply'; id: string }) {
  const [state, action] = useActionState<FormState, FormData>(rejectPost, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  if (state.ok) return <div className="alert ok xs" role="status"><span className="ico">✓</span><div>{state.ok}</div></div>;
  return (
    <details className="reject">
      <summary className="btn o sm">Reject…</summary>
      <form ref={ref} action={action} className="mt2" noValidate>
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="id" value={id} />
        <Field label="Reason for the author" name="reason" error={state.fieldErrors?.reason} required>
          {p => <textarea className={'in' + (p.invalid ? ' err' : '')} id={p.id} name="reason" rows={2} maxLength={500} placeholder="For example: already answered in the event rules, or please use Messages for this." aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
        </Field>
        {state.error && <div className="alert red xs" role="alert"><span className="ico">!</span><div>{state.error}</div></div>}
        <Submit busy="Rejecting…" className="btn dg sm">Reject and tell the author</Submit>
      </form>
    </details>
  );
}
