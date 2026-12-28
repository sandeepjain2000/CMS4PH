import { eq } from 'drizzle-orm';
import { DEFAULT_LINK_BODY, DEFAULT_LINK_SUBJECT } from '@/lib/college-mail-defaults';
import { db, schema as s } from '@/db';

// System settings and their defaults. Add new keys here.
const DEFAULTS = {
  show_demo_credentials: 'true', // list the demo accounts and passwords on the sign-in page
  ph_sso: 'true',
  ph_profile: 'true',
  ph_deeplink: 'true',
  ph_results: 'false',
  ai_assist: 'false',
  precise_timer_at: '', // when the 5-minute reminder timer last called the job (set by the job itself)
  reminder_offsets: '1440', // minutes before a session when judges and teams get an email, smallest first: "30,240,1440"
  college_link_subject: DEFAULT_LINK_SUBJECT, // the email that sends a college its registration link (System settings)
  college_link_body: DEFAULT_LINK_BODY,
  cc_email: 'support@placementhub.online', // copied on every email to a college (registration link, student list)
} as const;
export type SettingKey = keyof typeof DEFAULTS;

export async function getSetting(key: SettingKey): Promise<string> {
  const [r] = await db().select({ v: s.settings.value }).from(s.settings).where(eq(s.settings.key, key)).limit(1);
  return r?.v ?? DEFAULTS[key];
}

export async function getSettingInfo(key: SettingKey) {
  const [r] = await db().select().from(s.settings).where(eq(s.settings.key, key)).limit(1);
  return { value: r?.value ?? DEFAULTS[key], updatedAt: r?.updatedAt ?? null, updatedBy: r?.updatedBy ?? null };
}

export async function setSetting(key: SettingKey, value: string, by: string) {
  const now = new Date();
  await db().insert(s.settings).values({ key, value, updatedBy: by, updatedAt: now })
    .onConflictDoUpdate({ target: s.settings.key, set: { value, updatedBy: by, updatedAt: now } });
}
