'use client';
import { useActionState, useRef, useState } from 'react';
import { Field, Submit, useFocusFirstError } from './forms';
import { advanceStatus, deleteStage, saveEvent, saveStage, type EventFormState } from '@/app/(app)/events/actions';

const Err = ({ msg }: { msg?: string }) => msg ? <div className="alert red xs" role="alert" style={{ marginBottom: 12 }}><span className="ico">!</span><div>{msg}</div></div> : null;
const cls = (invalid: boolean) => 'in' + (invalid ? ' err' : '');
type Vals = Record<string, string | string[] | number | boolean | null | undefined>;
const val = (v: Vals, k: string) => { const x = v[k]; return x == null ? '' : Array.isArray(x) ? '' : String(x); };

function Check({ name, label, checked, help, onChange }: { name: string; label: string; checked: boolean; help?: string; onChange?: (b: boolean) => void }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <label className="chk"><input type="checkbox" name={name} defaultChecked={checked} onChange={onChange ? e => onChange(e.target.checked) : undefined} /> {label}</label>
      {help && <div className="help" style={{ marginLeft: 23 }}>{help}</div>}
    </div>
  );
}

/* ---------- Event details ---------- */
type Person = { id: string; name: string; college: string | null };
// Checkbox list of accounts for one event role (faculty guides, judges, sponsor accounts)
function PeoplePick({ name, legend, help, list, chosen, error }: { name: string; legend: string; help?: string; list: Person[]; chosen: string[]; error?: string }) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '0 0 14px' }} aria-describedby={error ? `${name}-e` : help ? `${name}-h` : undefined}>
      <legend className="lbl">{legend}</legend>
      {help && <div className="help" id={`${name}-h`} style={{ marginBottom: 6 }}>{help}</div>}
      <div className="row wrap" style={{ gap: 16 }}>
        {list.length ? list.map(x => <label key={x.id} className="chk"><input type="checkbox" name={name} value={x.id} defaultChecked={chosen.includes(x.id)} /> {x.name}{x.college && <span className="xs muted"> · {x.college}</span>}</label>)
          : <span className="xs muted">No accounts with this role yet.</span>}
      </div>
      {error && <div className="errt" id={`${name}-e`}>{error}</div>}
    </fieldset>
  );
}

export type EventInitial = Vals & { faculty?: string[]; judges?: string[]; sponsors?: string[] };
export function EventForm({ initial, facultyList, judgeList, sponsorList, modeLocked, cancelHref }: {
  initial: EventInitial; facultyList: Person[]; judgeList: Person[]; sponsorList: Person[]; modeLocked: boolean; cancelHref: string;
}) {
  const [state, action] = useActionState<EventFormState, FormData>(saveEvent, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  const fe = state.fieldErrors ?? {}, v: Vals = { ...initial, ...(state.values ?? {}) };
  const picked = (k: 'faculty' | 'judges' | 'sponsors') => (state.values?.[k] as string[] | undefined) ?? initial[k] ?? [];
  const [mode, setMode] = useState(val(v, 'mode') || 'team');
  const N = (name: string, label: string, help?: string, min = 1, max = 999999) => (
    <Field label={label} name={name} error={fe[name]} required help={help}>
      {p => <input className={cls(p.invalid)} id={p.id} name={name} type="number" inputMode="numeric" min={min} max={max} step={1} defaultValue={val(v, name)} aria-invalid={p.invalid ? true : undefined} aria-required="true" aria-describedby={p.describedBy} />}
    </Field>
  );
  return (
    <form ref={ref} action={action} noValidate>
      <input type="hidden" name="id" value={val(v, 'id')} />
      <section className="card" aria-labelledby="h-basics">
        <h2 className="h3" id="h-basics" style={{ marginBottom: 12 }}>Basics</h2>
        <Field label="Event name" name="name" error={fe.name} required>
          {p => <input className={cls(p.invalid)} id={p.id} name="name" maxLength={120} defaultValue={val(v, 'name')} placeholder="e.g. Fintech Ideathon 2027" aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
        </Field>
        <Field label="Description" name="description" help="What the event is about. Shown to everyone in the event.">
          {p => <textarea className="in" id={p.id} name="description" rows={3} defaultValue={val(v, 'description')} aria-describedby={p.describedBy} />}
        </Field>
        <div className="grid2">
          <Field label="Start date" name="startsOn" error={fe.startsOn} required>
            {p => <input className={cls(p.invalid)} id={p.id} name="startsOn" type="date" defaultValue={val(v, 'startsOn')} aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
          </Field>
          <Field label="End date" name="endsOn" error={fe.endsOn} required>
            {p => <input className={cls(p.invalid)} id={p.id} name="endsOn" type="date" defaultValue={val(v, 'endsOn')} aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
          </Field>
        </div>
      </section>

      <section className="card mt4" aria-labelledby="h-entry">
        <h2 className="h3" id="h-entry" style={{ marginBottom: 12 }}>Entries</h2>
        <div className="grid2">
          <Field label="Participation" name="mode" help={modeLocked ? 'Locked because students have already joined.' : 'Individual entries are one-person teams.'}>
            {p => <select className="in" id={p.id} name="mode" value={mode} disabled={modeLocked} onChange={e => setMode(e.target.value)} aria-describedby={p.describedBy}>
              <option value="team">Team</option><option value="individual">Individual</option>
            </select>}
          </Field>
          {N('capacity', 'Capacity (entries)')}
        </div>
        {modeLocked && <input type="hidden" name="mode" value={mode} />}
        {mode === 'team' && <div className="grid2">{N('teamMin', 'Minimum team size')}{N('teamMax', 'Maximum team size')}</div>}
        {N('judgesNeeded', 'Judges needed', 'Usually one judge is enough. Open places are shown to judges as vacancies.')}
        <Check name="selfRegistration" label="Students can register themselves for this event" checked={val(v, 'selfRegistration') === 'on' || v.selfRegistration === true} help="If off, students only join from a college list the organiser imports." />
      </section>

      <section className="card mt4" aria-labelledby="h-people">
        <h2 className="h3" id="h-people" style={{ marginBottom: 12 }}>People</h2>
        <Field label="Sponsor" name="sponsor" help="Company name, for example Northwind Capital. Optional.">
          {p => <input className="in" id={p.id} name="sponsor" maxLength={120} defaultValue={val(v, 'sponsor')} aria-describedby={p.describedBy} />}
        </Field>
        <PeoplePick name="sponsors" legend="Sponsor accounts" list={sponsorList} chosen={picked('sponsors')} error={fe.sponsors}
          help="People from the sponsor company. They see this event, its prizes and the disclosed results on their sponsor home." />
        <PeoplePick name="faculty" legend="Faculty guides" list={facultyList} chosen={picked('faculty')} error={fe.faculty} />
        <PeoplePick name="judges" legend="Judges" list={judgeList} chosen={picked('judges')} error={fe.judges}
          help="Judges of this event get the booking, finals and session reminder emails. Unticking a judge removes their access; slots they booked stay booked." />
      </section>

      <section className="card mt4" aria-labelledby="h-rules">
        <h2 className="h3" id="h-rules" style={{ marginBottom: 12 }}>Rules and contact</h2>
        <Field label="Rules" name="rules" help="One rule per line. Shown to participants.">
          {p => <textarea className="in" id={p.id} name="rules" rows={5} defaultValue={val(v, 'rules')} aria-describedby={p.describedBy} />}
        </Field>
        <div className="grid2">
          <Field label="Contact name" name="contactName">{p => <input className="in" id={p.id} name="contactName" maxLength={120} defaultValue={val(v, 'contactName')} />}</Field>
          <Field label="Contact email" name="contactEmail" error={fe.contactEmail}>
            {p => <input className={cls(p.invalid)} id={p.id} name="contactEmail" type="email" maxLength={160} defaultValue={val(v, 'contactEmail')} aria-invalid={p.invalid} aria-describedby={p.describedBy} />}
          </Field>
          <Field label="Contact phone" name="contactPhone">{p => <input className="in" id={p.id} name="contactPhone" type="tel" maxLength={40} defaultValue={val(v, 'contactPhone')} />}</Field>
          <Field label="Hours" name="contactHours">{p => <input className="in" id={p.id} name="contactHours" maxLength={120} defaultValue={val(v, 'contactHours')} placeholder="e.g. Mon to Fri, 10:00 to 17:00 IST" />}</Field>
        </div>
      </section>

      <div className="mt4"><Err msg={state.error} /></div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <a className="btn o" href={cancelHref}>Cancel</a>
        <Submit busy="Saving…">{val(v, 'id') ? 'Save changes' : 'Create event'}</Submit>
      </div>
    </form>
  );
}

/* ---------- Stage ---------- */
export function StageForm({ eventId, initial, openLocked, cancelHref }: { eventId: string; initial: Vals; openLocked: boolean; cancelHref: string }) {
  const [state, action] = useActionState<EventFormState, FormData>(saveStage, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  const fe = state.fieldErrors ?? {}, v: Vals = state.values ? { ...initial, ...state.values } : initial;
  const flag = (k: string) => (state.values ? state.values[k] === 'on' : !!initial[k]);
  const [submits, setSubmits] = useState(flag('teamSubmits'));
  return (
    <form ref={ref} action={action} noValidate>
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="stageId" value={val(v, 'id')} />
      <section className="card" aria-labelledby="h-stage">
        <h2 className="h3" id="h-stage" style={{ marginBottom: 12 }}>Stage</h2>
        <Field label="Name" name="name" error={fe.name} required>
          {p => <input className={cls(p.invalid)} id={p.id} name="name" maxLength={120} defaultValue={val(v, 'name')} placeholder="e.g. Prototype demo" aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
        </Field>
        <div className="grid2">
          <Field label="Opens (IST)" name="opens" error={fe.opens} required help={openLocked ? 'Locked because the stage has opened.' : undefined}>
            {p => <input className={cls(p.invalid)} id={p.id} name="opens" type="datetime-local" defaultValue={val(v, 'opens')} readOnly={openLocked} aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
          </Field>
          <Field label="Deadline (IST)" name="deadline" error={fe.deadline} required help="A 1 day grace period follows the deadline when teams submit.">
            {p => <input className={cls(p.invalid)} id={p.id} name="deadline" type="datetime-local" defaultValue={val(v, 'deadline')} aria-invalid={p.invalid} aria-required="true" aria-describedby={p.describedBy} />}
          </Field>
        </div>
        <Field label="Instructions for teams" name="instructions">
          {p => <textarea className="in" id={p.id} name="instructions" rows={4} defaultValue={val(v, 'instructions')} />}
        </Field>
      </section>

      <section className="card mt4" aria-labelledby="h-sub">
        <h2 className="h3" id="h-sub" style={{ marginBottom: 12 }}>Submissions</h2>
        <Check name="teamSubmits" label="Teams submit for this stage" checked={flag('teamSubmits')} onChange={setSubmits} help="Off for stages only judges and the organiser work on, such as a final evaluation." />
        {submits && <>
          <fieldset style={{ border: 0, padding: 0, margin: '8px 0 14px' }} aria-describedby={fe.accepts ? 'acc-e' : undefined}>
            <legend className="lbl">Teams can submit</legend>
            <div className="row wrap" style={{ gap: 16 }}>
              <label className="chk"><input type="checkbox" name="acceptsFiles" defaultChecked={flag('acceptsFiles')} /> Files</label>
              <label className="chk"><input type="checkbox" name="acceptsLinks" defaultChecked={flag('acceptsLinks')} /> Links</label>
              <label className="chk"><input type="checkbox" name="acceptsText" defaultChecked={flag('acceptsText')} /> Text response</label>
            </div>
            {fe.accepts && <div className="errt" id="acc-e">{fe.accepts}</div>}
          </fieldset>
          <Field label="What to upload" name="uploadNames" help="Optional. Name the items you expect, separated by commas, e.g. Pitch deck, Financial model.">
            {p => <input className="in" id={p.id} name="uploadNames" maxLength={300} defaultValue={val(v, 'uploadNames')} aria-describedby={p.describedBy} />}
          </Field>
        </>}
      </section>

      <section className="card mt4" aria-labelledby="h-rev">
        <h2 className="h3" id="h-rev" style={{ marginBottom: 12 }}>Review</h2>
        <Check name="qa" label="Questions and answers" checked={flag('qa')} help="The organiser can open Q&A tickets with teams during this stage." />
        <Check name="goNoGo" label="Go / No-Go elimination" checked={flag('goNoGo')} help="Teams marked No-Go do not continue to later stages." />
        <Field label="Sessions with judges" name="sessions">
          {p => <select className="in" id={p.id} name="sessions" defaultValue={val(v, 'sessions') || 'none'}>
            <option value="none">None (submission only)</option><option value="live">Live on Microsoft Teams (judges book time slots)</option><option value="recorded">Recorded video link</option>
          </select>}
        </Field>
      </section>

      <div className="mt4"><Err msg={state.error} /></div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <a className="btn o" href={cancelHref}>Cancel</a>
        <Submit busy="Saving…">{val(v, 'id') ? 'Save stage' : 'Add stage'}</Submit>
      </div>
    </form>
  );
}

/* ---------- Lifecycle step ---------- */
export function AdvanceForm({ eventId, from, action: label, explain, danger }: { eventId: string; from: string; action: string; explain: string; danger?: boolean }) {
  const [state, action] = useActionState<EventFormState, FormData>(advanceStatus, {});
  const ref = useRef<HTMLFormElement>(null);
  useFocusFirstError(state, ref);
  return (
    <form ref={ref} action={action} noValidate>
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="from" value={from} />
      <p className="xs">{explain}</p>
      <Field label="Note (optional)" name="note" help="Kept in the event history.">
        {p => <input className="in" id={p.id} name="note" maxLength={500} aria-describedby={p.describedBy} />}
      </Field>
      {danger && <div className="fld">
        <label className="chk"><input type="checkbox" name="confirm" value="yes" aria-invalid={!!state.fieldErrors?.confirm} aria-describedby={state.fieldErrors?.confirm ? 'adv-e' : undefined} /> I understand what this changes</label>
        {state.fieldErrors?.confirm && <div className="errt" id="adv-e">{state.fieldErrors.confirm}</div>}
      </div>}
      <Err msg={state.error} />
      <Submit busy="Saving…" className={danger ? 'btn d' : 'btn p'}>{label}</Submit>
    </form>
  );
}

/* ---------- Delete stage ---------- */
export function DeleteStageForm({ stageId, name }: { stageId: string; name: string }) {
  const [state, action] = useActionState<EventFormState, FormData>(deleteStage, {});
  return (
    <details className="reject">
      <summary className="btn g sm">Delete…<span className="sr-only"> {name}</span></summary>
      <form action={action} className="mt2">
        <input type="hidden" name="stageId" value={stageId} />
        <p className="xs" style={{ marginBottom: 8 }}>Delete “{name}”? Later stages move up one place. You can undo this on the event page.</p>
        <Err msg={state.error} />
        <Submit busy="Deleting…" className="btn dg sm">Delete stage</Submit>
      </form>
    </details>
  );
}
