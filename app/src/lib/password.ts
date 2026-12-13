/* Password hashing with scrypt from Node's crypto module (no extra dependency).
   Stored format: scrypt$N$r$p$salt$key (base64url), so the cost can be raised later
   without breaking existing hashes. */
import { randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const COST = { N: 16384, r: 8, p: 1 }, KEYLEN = 32;

const derive = (pw: string, salt: Buffer, len: number, o: ScryptOptions) =>
  new Promise<Buffer>((res, rej) => scrypt(pw.normalize('NFKC'), salt, len, o, (e, k) => (e ? rej(e) : res(k))));

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16), key = await derive(pw, salt, KEYLEN, COST);
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  const parts = (stored ?? '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, key] = parts, want = Buffer.from(key, 'base64url');
  const got = await derive(pw, Buffer.from(salt, 'base64url'), want.length, { N: +N, r: +r, p: +p });
  return got.length === want.length && timingSafeEqual(got, want);
}

// Used when the username does not exist, so a wrong username takes as long as a wrong password
let dummy: Promise<string> | null = null;
export const dummyHash = () => (dummy ??= hashPassword(randomBytes(16).toString('hex')));

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.';
  if (pw.length > 128) return 'Use 128 characters or fewer.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use at least one letter and one number.';
  return null;
}

// Readable temporary password: no 0/O, 1/l/I
const ALPHA = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function generatePassword(): string {
  for (;;) {
    const pw = Array.from({ length: 12 }, () => ALPHA[randomInt(ALPHA.length)]).join('');
    if (!passwordProblem(pw)) return pw;
  }
}
