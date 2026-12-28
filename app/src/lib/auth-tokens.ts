/* One-time links for "set your password" (invite, 7 days) and "forgot password" (reset, 1 hour).
   The link carries a random token. Only its SHA-256 hash is stored, so a copy of the database cannot be used to sign in.
   Making a new link for the same person cancels their older unused ones of that kind. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, gt, inArray, isNull } from 'drizzle-orm';
import { db, schema as s } from '@/db';

export type TokenKind = 'invite' | 'reset' | 'verify';
const TTL: Record<TokenKind, number> = { invite: 7 * 24 * 3600_000, reset: 3600_000, verify: 2 * 24 * 3600_000 };
const hash = (raw: string) => createHash('sha256').update(raw).digest('hex');

export async function createToken(userId: string, kind: TokenKind): Promise<string> {
  const raw = randomBytes(32).toString('base64url'), now = new Date();
  await db().batch([
    db().update(s.authTokens).set({ usedAt: now }).where(and(eq(s.authTokens.userId, userId), eq(s.authTokens.kind, kind), isNull(s.authTokens.usedAt))),
    db().insert(s.authTokens).values({ id: `tk-${randomUUID()}`, userId, kind, tokenHash: hash(raw), expiresAt: new Date(now.getTime() + TTL[kind]) }),
  ]);
  return raw;
}

// The token's owner if the link is still valid (unused, not expired, account not disabled)
export async function findToken(raw: string, kinds: TokenKind[] = ['invite', 'reset']) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(raw)) return null;
  const [row] = await db().select({ token: s.authTokens, user: s.users }).from(s.authTokens).innerJoin(s.users, eq(s.users.id, s.authTokens.userId))
    .where(and(eq(s.authTokens.tokenHash, hash(raw)), isNull(s.authTokens.usedAt), gt(s.authTokens.expiresAt, new Date()), inArray(s.authTokens.kind, kinds))).limit(1);
  return row && row.user.status !== 'disabled' ? row : null;
}

// Invitation links for many new accounts at once (they have no older links to cancel). Returns userId -> token.
export async function createInviteTokens(userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>(), rows: (typeof s.authTokens.$inferInsert)[] = [];
  for (const userId of userIds) {
    const raw = randomBytes(32).toString('base64url'); out.set(userId, raw);
    rows.push({ id: `tk-${randomUUID()}`, userId, kind: 'invite', tokenHash: hash(raw), expiresAt: new Date(Date.now() + TTL.invite) });
  }
  for (let i = 0; i < rows.length; i += 100) await db().insert(s.authTokens).values(rows.slice(i, i + 100));
  return out;
}

// Number of reset links made for someone in the last hour (to stop a flood of emails)
export async function recentTokenCount(userId: string, kind: TokenKind) {
  const rows = await db().select({ id: s.authTokens.id }).from(s.authTokens)
    .where(and(eq(s.authTokens.userId, userId), eq(s.authTokens.kind, kind), gt(s.authTokens.createdAt, new Date(Date.now() - 3600_000))));
  return rows.length;
}
