/* Session recordings: Teams records the meeting automatically (organiser meeting policy). After the session the
   recording is copied from Microsoft Graph into the PlacementHub S3 bucket under competitions/<event>/recordings/,
   and session_slots.recording_url points at /api/files, which checks event access and redirects to a short S3 link.
   Runs from the daily cron and from the organiser's "Fetch recording" button. */
import { randomUUID } from 'node:crypto';
import { and, eq, gt, isNotNull, isNull, lt } from 'drizzle-orm';
import { db, schema as s } from '@/db';
import { findRecording, openRecording } from '@/lib/graph';
import { isS3Configured, recordingKey, uploadStreamToCms } from '@/lib/s3';

export type FetchResult = { ok: true; status: 'saved' | 'not_ready' | 'already'; url?: string } | { ok: false; error: string };

export async function fetchRecordingForSlot(slotId: string): Promise<FetchResult> {
  const [row] = await db().select({ slot: s.sessionSlots, eventId: s.stages.eventId }).from(s.sessionSlots)
    .innerJoin(s.stages, eq(s.stages.id, s.sessionSlots.stageId)).where(eq(s.sessionSlots.id, slotId)).limit(1);
  if (!row) return { ok: false, error: 'Slot not found.' };
  const { slot, eventId } = row;
  if (slot.recordingUrl) return { ok: true, status: 'already', url: slot.recordingUrl };
  if (!slot.graphEventId) return { ok: false, error: 'This slot has no Teams meeting created by the system, so there is no recording to fetch. Paste the link instead.' };
  if (slot.endsAt.getTime() > Date.now()) return { ok: false, error: 'The session has not ended yet.' };
  if (!isS3Configured()) return { ok: false, error: 'File storage (S3) is not set up, so the recording cannot be stored.' };

  const found = await findRecording(slot.graphEventId);
  if (!found.ok) return { ok: false, error: found.error };
  if (!found.recording) return { ok: true, status: 'not_ready' };   // Teams can take a while to publish it

  const file = await openRecording(found.recording.contentUrl);
  if (!file.ok) return { ok: false, error: file.error };
  const key = recordingKey(eventId, slot.id);
  try {
    const bytes = await uploadStreamToCms(key, file.res.body!, file.res.headers.get('content-type') || 'video/mp4');
    const url = `/api/files?key=${encodeURIComponent(key)}`;
    // Only fill an empty field: never overwrite a link the organiser pasted meanwhile
    await db().update(s.sessionSlots).set({ recordingUrl: url }).where(and(eq(s.sessionSlots.id, slot.id), isNull(s.sessionSlots.recordingUrl)));
    await db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId: null, action: 'Saved session recording', object: slot.id, note: `${Math.round(bytes / 1048576)} MB from Teams to S3`, eventId });
    return { ok: true, status: 'saved', url };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db().insert(s.auditLog).values({ id: `a-${randomUUID()}`, actorId: null, action: 'Recording copy failed', object: slot.id, note: msg.slice(0, 500), eventId });
    return { ok: false, error: 'The recording was found but could not be copied: ' + msg };
  }
}

/** Daily cron: sessions that ended 30 minutes to 30 days ago, have a system-created meeting and no recording yet. */
export async function fetchDueRecordings(limit = 3) {
  const now = Date.now();
  const due = await db().select({ id: s.sessionSlots.id }).from(s.sessionSlots)
    .where(and(isNotNull(s.sessionSlots.graphEventId), isNull(s.sessionSlots.recordingUrl), isNotNull(s.sessionSlots.teamId),
      lt(s.sessionSlots.endsAt, new Date(now - 30 * 60_000)), gt(s.sessionSlots.endsAt, new Date(now - 30 * 86400_000))))
    .orderBy(s.sessionSlots.endsAt).limit(limit);
  const out: Record<string, string> = {};
  for (const d of due) { const r = await fetchRecordingForSlot(d.id); out[d.id] = r.ok ? r.status : `error: ${r.error}`; }
  return out;
}
