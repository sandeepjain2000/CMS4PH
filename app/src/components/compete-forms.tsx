'use client';
import { useActionState } from 'react';
import { Field, Submit } from './forms';
import {
  assignSlotTeam, createMeetForSlot, fetchRecording, openTicket, postAnnouncement, replyThread, replyTicket,
  respondSurvey, saveCollege, saveEval, savePayout, savePrizes, saveSessionWindow, saveSubmission,
  saveSurvey, saveTeam, saveVenue, startThread, testTeamsConnection, type State,
} from '@/app/(app)/events/compete-actions';
import { FileUpload, type UploadedFile } from './file-upload';

const Err = ({ s }: { s: State }) => s.error ? <div className="alert red xs" role="alert"><span className="ico">!</span><div>{s.error}</div></div> : s.ok ? <div className="alert ok xs"><span className="ico">✓</span><div>{s.ok}</div></div> : null;

export function TeamForm({ eventId, people }: { eventId: string; people: { id: string; name: string }[] }) {
  const [state, action] = useActionState(saveTeam, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} />
      <h2 className="h3">Add a team</h2>
      <Field label="Team name" name="name" required>{p => <input className="in" id={p.id} name="name" required />}</Field>
      <Field label="Topic" name="topic">{p => <input className="in" id={p.id} name="topic" />}</Field>
      <Field label="Team lead" name="leadId" required>{p => <select className="in" id={p.id} name="leadId" required><option value="">Choose</option>{people.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
      <Field label="Members" name="members" help="User ids, separated by commas, spaces or new lines. The lead is included automatically.">{p => <textarea className="in" id={p.id} name="members" rows={2} />}</Field>
      <Err s={state} />
      <div className="mt3"><Submit busy="Saving…">Add team</Submit></div>
    </form>
  );
}

export function SubmitForm({ eventId, stageId, s3ok, draft }: { eventId: string; stageId: string; s3ok: boolean; draft?: { summary: string | null; files: string | null; links: string | null } }) {
  const [state, action] = useActionState(saveSubmission, {});
  const initialFiles: UploadedFile[] = draft?.files ? (JSON.parse(draft.files) as UploadedFile[]).filter(x => x.key) : [];
  const links = draft?.links ? JSON.parse(draft.links).map((x: { url: string }) => x.url).join('\n') : '';
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="stageId" value={stageId} />
      <Field label="Summary" name="summary">{p => <textarea className="in" id={p.id} name="summary" rows={4} defaultValue={draft?.summary ?? ''} />}</Field>
      <FileUpload eventId={eventId} initial={initialFiles} s3ok={s3ok} />
      <Field label="Links" name="links" help="One URL per line.">{p => <textarea className="in" id={p.id} name="links" rows={3} defaultValue={links} />}</Field>
      <Err s={state} />
      <div className="row mt3">
        <button type="submit" name="intent" value="draft" className="btn o">Save draft</button>
        <button type="submit" name="intent" value="submit" className="btn p">Submit</button>
      </div>
    </form>
  );
}

export function TicketForm({ eventId, teams, stages }: { eventId: string; teams: { id: string; name: string }[]; stages: { id: string; name: string }[] }) {
  const [state, action] = useActionState(openTicket, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} />
      <h2 className="h3">Open a ticket</h2>
      <Field label="Team" name="teamId">{p => <select className="in" id={p.id} name="teamId">{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}</Field>
      <Field label="Stage" name="stageId">{p => <select className="in" id={p.id} name="stageId">{stages.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}</Field>
      <Field label="Subject" name="subject" required>{p => <input className="in" id={p.id} name="subject" required />}</Field>
      <Field label="Question" name="body" required>{p => <textarea className="in" id={p.id} name="body" rows={4} required />}</Field>
      <Err s={state} /><div className="mt3"><Submit busy="Opening…">Open ticket</Submit></div>
    </form>
  );
}

export function TicketReply({ eventId, ticketId }: { eventId: string; ticketId: string }) {
  const [state, action] = useActionState(replyTicket, {});
  return (
    <form action={action} className="mt3">
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="ticketId" value={ticketId} />
      <textarea className="in" name="body" rows={3} required placeholder="Reply" />
      <Err s={state} /><div className="mt2"><Submit busy="Sending…">Reply</Submit></div>
    </form>
  );
}

export function EvalForm({ eventId, stageId, teamId, criteria, existing }: {
  eventId: string; stageId: string; teamId: string; criteria: { key: string; label: string }[];
  existing?: { scores: string | null; rec: string | null; internal: string | null; external: string | null };
}) {
  const [state, action] = useActionState(saveEval, {});
  const scores = existing?.scores ? JSON.parse(existing.scores) as Record<string, number> : {};
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="stageId" value={stageId} /><input type="hidden" name="teamId" value={teamId} />
      {criteria.map(c => (
        <Field key={c.key} label={c.label + ' (0–10)'} name={'score_' + c.key}>
          {p => <input className="in" id={p.id} name={'score_' + c.key} type="number" min={0} max={10} step={1} defaultValue={scores[c.key] ?? ''} />}
        </Field>
      ))}
      <Field label="Decision / recommendation" name="rec">{p => <input className="in" id={p.id} name="rec" defaultValue={existing?.rec ?? ''} placeholder="Go, No-Go, Winner…" />}</Field>
      <Field label="Internal note" name="internal">{p => <textarea className="in" id={p.id} name="internal" rows={2} defaultValue={existing?.internal ?? ''} />}</Field>
      <Field label="Feedback for the team" name="external">{p => <textarea className="in" id={p.id} name="external" rows={3} defaultValue={existing?.external ?? ''} />}</Field>
      <Err s={state} />
      <div className="row mt3">
        <button type="submit" name="intent" value="draft" className="btn o">Save draft</button>
        <button type="submit" name="intent" value="submit" className="btn p">Submit evaluation</button>
      </div>
    </form>
  );
}

export function SessionWindowForm({ eventId, stageId }: { eventId: string; stageId: string }) {
  const [state, action] = useActionState(saveSessionWindow, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="stageId" value={stageId} />
      <h2 className="h3">Booking window</h2>
      <Field label="From" name="fromDate" required>{p => <input className="in" id={p.id} name="fromDate" type="date" required />}</Field>
      <Field label="To" name="toDate" required>{p => <input className="in" id={p.id} name="toDate" type="date" required />}</Field>
      <Field label="Day starts" name="startTime">{p => <input className="in" id={p.id} name="startTime" type="time" defaultValue="11:00" />}</Field>
      <Field label="Day ends" name="endTime">{p => <input className="in" id={p.id} name="endTime" type="time" defaultValue="16:00" />}</Field>
      <Field label="Slot length (minutes)" name="lenMinutes">{p => <input className="in" id={p.id} name="lenMinutes" type="number" defaultValue={60} />}</Field>
      <label className="chk mt2"><input type="checkbox" name="skipWeekends" /> Skip weekends</label>
      <Err s={state} /><div className="mt3"><Submit busy="Saving…">Create slots</Submit></div>
    </form>
  );
}

export function AssignTeamForm({ eventId, slotId, teamId, teams }: { eventId: string; slotId: string; teamId?: string | null; teams: { id: string; name: string }[] }) {
  const [state, action] = useActionState(assignSlotTeam, {});
  return (
    <form action={action} className="row wrap" style={{ gap: 6 }}>
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="slotId" value={slotId} />
      <select className="in sm" name="teamId" defaultValue={teamId ?? ''}><option value="">No team</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      <Submit busy="…" className="btn o sm">Assign</Submit>
      {state.error && <span className="xs" style={{ color: 'var(--danger, #b91c1c)' }}>{state.error}</span>}
      {state.ok && <span className="xs muted">{state.ok}</span>}
    </form>
  );
}

export function MeetButton({ eventId, slotId }: { eventId: string; slotId: string }) {
  const [state, action] = useActionState(createMeetForSlot, {});
  return (
    <form action={action}>
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="slotId" value={slotId} />
      <Submit busy="Creating…" className="btn p sm">Create Teams meeting</Submit>
      {state.error && <div className="sub" role="alert" style={{ color: 'var(--red, #b91c1c)', maxWidth: 260 }}>{state.error}</div>}
      {state.ok && <div className="sub" role="status">{state.ok}</div>}
    </form>
  );
}

// Admin → Integrations: live check of the Microsoft Graph credentials
export function TeamsTestButton() {
  const [state, action] = useActionState(testTeamsConnection, {});
  return (
    <form action={action} className="mt2">
      <Submit busy="Checking…" className="btn o sm">Test Microsoft Teams connection</Submit>
      <div className="mt2" aria-live="polite"><Err s={state} /></div>
    </form>
  );
}

export function FetchRecordingButton({ eventId, slotId }: { eventId: string; slotId: string }) {
  const [state, action] = useActionState(fetchRecording, {});
  return (
    <form action={action}>
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="slotId" value={slotId} />
      <Submit busy="Fetching…" className="btn o sm">Fetch recording</Submit>
      {state.error && <div className="sub" role="alert" style={{ color: 'var(--red, #b91c1c)', maxWidth: 260 }}>{state.error}</div>}
      {state.ok && <div className="sub" role="status">{state.ok}</div>}
    </form>
  );
}

export function AnnounceForm({ eventId }: { eventId: string }) {
  const [state, action] = useActionState(postAnnouncement, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} />
      <Field label="Title" name="title" required>{p => <input className="in" id={p.id} name="title" required />}</Field>
      <Field label="Message" name="body" required>{p => <textarea className="in" id={p.id} name="body" rows={5} required />}</Field>
      <Err s={state} /><div className="mt3"><Submit busy="Posting…">Post announcement</Submit></div>
    </form>
  );
}

export function MessageForm({ eventId }: { eventId: string }) {
  const [state, action] = useActionState(startThread, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} />
      <Field label="Subject" name="subject" required>{p => <input className="in" id={p.id} name="subject" required />}</Field>
      <Field label="Message" name="body" required>{p => <textarea className="in" id={p.id} name="body" rows={4} required />}</Field>
      <Err s={state} /><div className="mt3"><Submit busy="Sending…">Send</Submit></div>
    </form>
  );
}

export function ThreadReply({ eventId, threadId }: { eventId: string; threadId: string }) {
  const [state, action] = useActionState(replyThread, {});
  return (
    <form action={action} className="mt2">
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="threadId" value={threadId} />
      <textarea className="in" name="body" rows={2} required placeholder="Reply" />
      <Err s={state} /><div className="mt2"><Submit busy="Sending…" className="btn o sm">Reply</Submit></div>
    </form>
  );
}

export function VenueForm({ eventId }: { eventId: string }) {
  const [state, action] = useActionState(saveVenue, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} />
      <Field label="Label" name="label" required>{p => <input className="in" id={p.id} name="label" required />}</Field>
      <Field label="Address" name="address" required>{p => <textarea className="in" id={p.id} name="address" rows={2} required />}</Field>
      <Field label="Google Maps link" name="maps">{p => <input className="in" id={p.id} name="maps" />}</Field>
      <Err s={state} /><div className="mt3"><Submit busy="Saving…">Add venue</Submit></div>
    </form>
  );
}

export function PrizeForm({ eventId, e }: { eventId: string; e: { prizeEnabled: boolean; prizeWinner: number; prizeRunnerUp: number; prizeFinalist: number } }) {
  const [state, action] = useActionState(savePrizes, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} />
      <label className="chk"><input type="checkbox" name="prizeEnabled" defaultChecked={e.prizeEnabled} /> Enable cash prizes</label>
      <Field label="Winner (INR)" name="prizeWinner">{p => <input className="in" id={p.id} name="prizeWinner" type="number" defaultValue={e.prizeWinner} />}</Field>
      <Field label="Runner-up (INR)" name="prizeRunnerUp">{p => <input className="in" id={p.id} name="prizeRunnerUp" type="number" defaultValue={e.prizeRunnerUp} />}</Field>
      <Field label="Finalist (INR)" name="prizeFinalist">{p => <input className="in" id={p.id} name="prizeFinalist" type="number" defaultValue={e.prizeFinalist} />}</Field>
      <Err s={state} /><div className="mt3"><Submit busy="Saving…">Save prizes</Submit></div>
    </form>
  );
}

export function PayoutForm({ eventId, teamId }: { eventId: string; teamId: string }) {
  const [state, action] = useActionState(savePayout, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="teamId" value={teamId} />
      <Field label="Account holder" name="holder">{p => <input className="in" id={p.id} name="holder" />}</Field>
      <Field label="Google Pay / UPI mobile" name="gpay" required>{p => <input className="in" id={p.id} name="gpay" inputMode="numeric" required />}</Field>
      <Err s={state} /><div className="mt3"><Submit busy="Saving…">Save number</Submit></div>
    </form>
  );
}

export function SurveyCreate({ eventId }: { eventId: string }) {
  const [state, action] = useActionState(saveSurvey, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="eventId" value={eventId} />
      <Field label="Title" name="title" required>{p => <input className="in" id={p.id} name="title" required />}</Field>
      <Field label="Prompt" name="body">{p => <textarea className="in" id={p.id} name="body" rows={3} />}</Field>
      <Err s={state} /><div className="mt3"><Submit busy="Opening…">Open survey</Submit></div>
    </form>
  );
}

export function SurveyRespond({ eventId, surveyId }: { eventId: string; surveyId: string }) {
  const [state, action] = useActionState(respondSurvey, {});
  return (
    <form action={action} className="mt2">
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="surveyId" value={surveyId} />
      <label className="lbl">Rating</label>
      <select className="in" name="rating" defaultValue="5">{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select>
      <textarea className="in mt2" name="comment" rows={2} placeholder="Optional comment" />
      <Err s={state} /><div className="mt2"><Submit busy="Sending…" className="btn p sm">Submit</Submit></div>
    </form>
  );
}

export function CollegeForm({ initial }: { initial?: { id: string; name: string; shortName: string | null; address: string | null; city: string | null; state: string | null; pin: string | null; maps: string | null; guides: string | null } }) {
  const [state, action] = useActionState(saveCollege, {});
  return (
    <form action={action} className="card">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <Field label="Name" name="name" required>{p => <input className="in" id={p.id} name="name" defaultValue={initial?.name} required />}</Field>
      <Field label="Short name" name="shortName">{p => <input className="in" id={p.id} name="shortName" defaultValue={initial?.shortName ?? ''} />}</Field>
      <Field label="Address" name="address">{p => <input className="in" id={p.id} name="address" defaultValue={initial?.address ?? ''} />}</Field>
      <Field label="City" name="city">{p => <input className="in" id={p.id} name="city" defaultValue={initial?.city ?? ''} />}</Field>
      <Field label="State" name="state">{p => <input className="in" id={p.id} name="state" defaultValue={initial?.state ?? ''} />}</Field>
      <Field label="PIN" name="pin">{p => <input className="in" id={p.id} name="pin" defaultValue={initial?.pin ?? ''} />}</Field>
      <Field label="Maps link" name="maps">{p => <input className="in" id={p.id} name="maps" defaultValue={initial?.maps ?? ''} />}</Field>
      <Field label="Guides (JSON or notes)" name="guides">{p => <textarea className="in" id={p.id} name="guides" rows={2} defaultValue={initial?.guides ?? ''} />}</Field>
      <Err s={state} /><div className="mt3"><Submit busy="Saving…">{initial ? 'Save' : 'Add college'}</Submit></div>
    </form>
  );
}
