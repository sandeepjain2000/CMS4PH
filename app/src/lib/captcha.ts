/* A small "what is 4 + 7" check for the sign-in and forgot-password forms. It needs no outside service and no keys.
   The question comes with a signed token. The answer is never sent to the browser: the server signs it (HMAC with
   SESSION_SECRET) and compares the typed answer against that signature. A token works for 10 minutes.
   This stops simple scripts. To stop determined bots, swap it for Cloudflare Turnstile (same two functions). */
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const TTL_MS = 10 * 60_000;
const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set (at least 32 characters)');
  return s;
};
const sign = (answer: string, exp: string, nonce: string) => createHmac('sha256', secret()).update(`captcha|${answer}|${exp}|${nonce}`).digest('base64url');

export type Captcha = { question: string; token: string };

export function newCaptcha(): Captcha {
  const a = randomInt(2, 10), b = randomInt(2, 10), exp = String(Date.now() + TTL_MS), nonce = randomBytes(6).toString('base64url');
  return { question: `${a} + ${b}`, token: `${exp}.${nonce}.${sign(String(a + b), exp, nonce)}` };
}

export function checkCaptcha(token: string, answer: string): boolean {
  const [exp, nonce, sig] = token.split('.');
  if (!exp || !nonce || !sig || !(Number(exp) > Date.now())) return false;
  const typed = answer.trim();
  if (!/^\d{1,3}$/.test(typed)) return false;
  const want = Buffer.from(sign(String(Number(typed)), exp, nonce)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
