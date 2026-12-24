import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { EVENT_STATUS } from '@/db/schema';
import { currentUser } from '@/lib/session';
import { canManageEvents, deletedStagesOf, getEventFor, isEditable, membersOf, NEXT_STEP, STAGE_BADGE, stagesOf, stageState, STATUS_BADGE, STATUS_LABEL, statusHistory, statusIndex } from '@/lib/events';
import { archiveEvent, restoreEvent, restoreStage } from '@/app/(app)/events/actions';
import { dateRange, fmt, plural, roleLabel } from '@/lib/format';
import { AdvanceForm, DeleteStageForm } from '@/components/event-forms';

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { id } = await params;
  const found = await getEventFor(u, id);
  if (!found) notFound();
  const { event: e, roles } = found, org = canManageEvents(u), editable = org && isEditable(e);
  const [stages, people, history, removed] = await Promise.all([stagesOf(id), membersOf(id, ['faculty', 'judge', 'sponsor']), org ? statusHistory(id) : Promise.resolve([]), editable ? deletedStagesOf(id) : Promise.resolve([])]);
  const canArchive = org && !e.archivedAt && (['draft', 'evaluation_closed', 'disclosed'] as string[]).includes(e.status);
  const now = new Date(), step = org ? NEXT_STEP[e.status] : undefined, at = statusIndex(e.status);
  const when = (k: number) => history.filter(h => h.to === EVENT_STATUS[k]).at(-1)?.at;
  const accepts = (x: (typeof stages)[number]) => [x.acceptsFiles && 'Files', x.acceptsLinks && 'Links', x.acceptsText && 'Text'].filter(Boolean).join(', ');
  const group = (r: string) => people.filter(p => p.role === r);

  return (
    <>
      <nav className="crumb xs page-crumb" aria-label="Breadcrumb"><Link href="/events">{org ? 'Events' : 'My events'}</Link> › <b>{e.name}</b></nav>
      <div className="ph">
        <div>
          <h1>{e.name}</h1>
          <p>{e.mode === 'team' ? `Team entry, ${e.teamMin} to ${e.teamMax} members` : 'Individual entry'} · {dateRange(e.startsOn, e.endsOn)}
            {!org && roles.length > 0 && <> · You are {roles.map(roleLabel).join(', ').toLowerCase()}</>}</p>
        </div>
        <div className="row"><span className={'badge ' + STATUS_BADGE[e.status]}>{STATUS_LABEL[e.status]}</span>{editable && <Link className="btn o" href={`/events/${id}/edit`}>Edit details</Link>}</div>
      </div>

      {e.archivedAt && (
        <div className="alert info xs" role="status" style={{ marginBottom: 12 }}><span className="ico">i</span>
          <div className="row between wrap" style={{ width: '100%' }}>
            <span>This event is archived since {fmt(e.archivedAt)}. It is hidden from every list, and participants cannot open it.</span>
            <form action={restoreEvent}><input type="hidden" name="eventId" value={id} /><button type="submit" className="btn o sm">Restore event</button></form>
          </div></div>
      )}

      {/* Lifecycle: the five steps in order */}
      <ol className="lc" aria-label="Event lifecycle" style={{ listStyle: 'none', margin: '0 0 16px', padding: 0 }}>
        {EVENT_STATUS.map((st, k) => (
          <li key={st} className={k < at ? 'done' : k === at ? 'on' : ''} aria-current={k === at ? 'step' : undefined}>
            <b>{k + 1}. {STATUS_LABEL[st]}</b>{k <= at && when(k) ? fmt(when(k)!) : k < at ? 'Done' : k === at ? 'Current step' : 'Not yet'}
          </li>))}
      </ol>

      <div className="split">
        <div style={{ minWidth: 0 }}>
          <section aria-labelledby="h-stages">
            <div className="row between wrap" style={{ marginBottom: 8 }}>
              <h2 className="h3" id="h-stages">Stages</h2>
              {editable && <Link className="btn o sm" href={`/events/${id}/stages/new`}>Add stage</Link>}
            </div>
            {stages.length ? (
              <div className="tbl"><table className="t">
                <thead><tr><th scope="col">#</th><th scope="col">Stage</th><th scope="col">Opens</th><th scope="col">Deadline (IST)</th><th scope="col">Status</th>{editable && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
                <tbody>{stages.map(x => {
                  const state = stageState(x, now), [bc, bl] = STAGE_BADGE[state];
                  return (
                    <tr key={x.id}>
                      <td className="tnum xs">{x.seq}</td>
                      <td><b>{x.name}</b>
                        <div className="sub">{x.teamSubmits ? `Teams submit: ${accepts(x)}` : 'No team submissions'}{x.qa ? ' · Q&A' : ''}{x.goNoGo ? ' · Go / No-Go' : ''}{x.sessions === 'live' ? ' · Live Teams sessions' : x.sessions === 'recorded' ? ' · Recorded video' : ''}</div>
                        {x.instructions && <div className="xs mt1 post-body" style={{ maxWidth: 520 }}>{x.instructions}</div>}
                      </td>
                      <td className="xs">{fmt(x.opensAt)}</td>
                      <td className="xs">{fmt(x.deadlineAt)}</td>
                      <td><span className={'badge ' + bc}>{bl}</span></td>
                      {editable && <td className="right"><div className="acts">
                        <Link className="btn o sm" href={`/events/${id}/stages/${x.id}`}>Edit<span className="sr-only"> {x.name}</span></Link>
                        {(e.status === 'draft' || state === 'upcoming') && <DeleteStageForm stageId={x.id} name={x.name} />}
                      </div></td>}
                    </tr>);
                })}</tbody>
              </table></div>
            ) : (
              <div className="card"><p className="xs">No stages yet.{editable && ' Add at least one stage before you publish the event.'}</p>
                {editable && <Link className="btn p sm mt2" href={`/events/${id}/stages/new`}>Add the first stage</Link>}</div>
            )}
          </section>

          {removed.length > 0 && (
            <section className="card mt4" aria-labelledby="h-removed">
              <h2 className="h3" id="h-removed">Deleted stages</h2>
              <p className="xs muted mt1">Restore a stage to put it back in its old place. The stages after it move down one.</p>
              <ul className="xs mt2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>{removed.map(x => (
                <li key={x.id} className="row between wrap" style={{ padding: '6px 0', borderTop: '1px solid var(--line, #e4e4e7)' }}>
                  <span><b>{x.name}</b> <span className="muted">was stage {x.deletedSeq}, deleted {x.deletedAt ? fmt(x.deletedAt) : ''}</span></span>
                  <form action={restoreStage}><input type="hidden" name="stageId" value={x.id} /><button type="submit" className="btn o sm">Restore<span className="sr-only"> {x.name}</span></button></form>
                </li>))}
              </ul>
            </section>
          )}

          {e.description && <section className="card mt4" aria-labelledby="h-about"><h2 className="h3" id="h-about">About</h2><p className="xs mt1 post-body">{e.description}</p></section>}
          {e.rules && <section className="card mt4" aria-labelledby="h-rules"><h2 className="h3" id="h-rules">Rules</h2>
            <ul className="xs mt1" style={{ margin: '4px 0 0', paddingLeft: 18 }}>{e.rules.split('\n').map(r => r.trim()).filter(Boolean).map((r, i) => <li key={i}>{r}</li>)}</ul></section>}
        </div>

        <aside className="col g4" aria-label="Event details" style={{ minWidth: 0 }}>
          {step && (
            <section className="card" aria-labelledby="h-next">
              <h2 className="h3" id="h-next">Next step: {step.action.toLowerCase()}</h2>
              <div className="mt2"><AdvanceForm eventId={id} from={e.status} action={step.action} explain={step.explain} danger={step.danger} /></div>
            </section>
          )}
          {org && e.status === 'disclosed' && <div className="alert ok xs"><span className="ico">✓</span><div>Results are disclosed. The event is complete and read-only.</div></div>}
          {org && !editable && e.status !== 'disclosed' && <div className="alert info xs"><span className="ico">i</span><div>Evaluation is closed, so details and stages are read-only.</div></div>}
          <section className="card" aria-labelledby="h-facts">
            <h2 className="h3" id="h-facts">Details</h2>
            <dl className="xs mt2 facts">
              <dt>Capacity</dt><dd>{plural(e.capacity, 'entry', 'entries')}</dd>
              <dt>Judges</dt><dd>{group('judge').length} of {e.judgesNeeded} needed</dd>
              <dt>Self-registration</dt><dd>{e.selfRegistration ? 'Students can register themselves' : 'College list only'}</dd>
              <dt>Sponsor</dt><dd>{e.sponsor || group('sponsor').map(p => p.name).join(', ') || 'None'}
                {e.sponsor && group('sponsor').length > 0 && <div className="sub">{group('sponsor').map(p => p.name).join(', ')}</div>}</dd>
              <dt>Faculty</dt><dd>{group('faculty').map(p => p.name).join(', ') || 'None yet'}</dd>
              {org && <><dt>Judges assigned</dt><dd>{group('judge').map(p => p.name).join(', ') || 'None yet'}</dd></>}
            </dl>
          </section>
          {(e.contactName || e.contactEmail || e.contactPhone) && (
            <section className="card" aria-labelledby="h-contact">
              <h2 className="h3" id="h-contact">Contact</h2>
              <div className="xs mt2">{e.contactName}{e.contactEmail && <div><a className="ulink" href={`mailto:${e.contactEmail}`}>{e.contactEmail}</a></div>}{e.contactPhone && <div>{e.contactPhone}</div>}{e.contactHours && <div className="muted">{e.contactHours}</div>}</div>
            </section>
          )}
          {canArchive && (
            <section className="card" aria-labelledby="h-archive">
              <h2 className="h3" id="h-archive">Archive</h2>
              <p className="xs muted mt1">Put a finished event away. It disappears from every list and nobody but you can open it. You can restore it at any time.</p>
              <form action={archiveEvent} className="mt2"><input type="hidden" name="eventId" value={id} /><button type="submit" className="btn o sm">Archive this event</button></form>
            </section>
          )}
          {org && history.length > 0 && (
            <section className="card" aria-labelledby="h-hist">
              <h2 className="h3" id="h-hist">History</h2>
              <ol className="xs mt2" style={{ margin: 0, paddingLeft: 18 }}>{history.map(h => <li key={h.id} style={{ marginBottom: 6 }}><b>{STATUS_LABEL[h.to]}</b> · {fmt(h.at)}{h.by ? ` by ${h.by}` : ''}{h.note && <div className="muted">{h.note}</div>}</li>)}</ol>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
