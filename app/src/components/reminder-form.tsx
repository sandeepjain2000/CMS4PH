'use client';
import { useActionState } from 'react';
import { Submit } from './forms';
import { saveReminders, type ReminderState } from '@/app/(app)/account/reminder-actions';

type Row = { value: string; unit: string };

export function ReminderForm({ rows }: { rows: Row[] }) {
  const [state, action] = useActionState<ReminderState, FormData>(saveReminders, {});
  return (
    <form action={action} noValidate>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="lbl">Remind before the session</legend>
        {rows.map((r, i) => (
          <div key={i} className="row" style={{ gap: 8, marginBottom: 8 }}>
            <label className="sr-only" htmlFor={`rv${i}`}>Reminder {i + 1}: how many</label>
            <input className="in" id={`rv${i}`} name={`v${i}`} inputMode="numeric" defaultValue={state.values?.[`v${i}`] ?? r.value} placeholder={i === 0 ? 'for example 1' : 'empty'} style={{ width: 110 }} autoComplete="off" />
            <label className="sr-only" htmlFor={`ru${i}`}>Reminder {i + 1}: unit</label>
            <select className="in" id={`ru${i}`} name={`u${i}`} defaultValue={state.values?.[`u${i}`] ?? r.unit} style={{ width: 130 }}>
              <option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option>
            </select>
            <span className="xs muted">before</span>
          </div>
        ))}
      </fieldset>
      <p className="xs muted">Leave a row empty to skip it. Clear every row to switch reminders off.</p>
      {state.error && <div className="alert red xs mt2" role="alert"><span className="ico">!</span><div>{state.error}</div></div>}
      <div role="status" aria-live="polite">{state.ok && <div className="alert ok xs mt2"><span className="ico">✓</span><div>{state.ok}</div></div>}</div>
      <div className="mt3"><Submit busy="Saving…">Save reminders</Submit></div>
    </form>
  );
}
