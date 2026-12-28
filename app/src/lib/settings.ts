import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/db';

// System settings and their defaults. Add new keys here.
const DEFAULTS = {
  show_demo_credentials: 'true', // list the demo accounts and passwords on the sign-in page
  ph_sso: 'true',
  ph_profile: 'true',
  ph_deeplink: 'true',
  ph_results: 'false',
  ai_assist: 'false',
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
