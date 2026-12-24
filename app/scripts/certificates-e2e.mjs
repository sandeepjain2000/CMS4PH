#!/usr/bin/env node
/* End-to-end test of certificate uploads in a real browser (Microsoft Edge or Chrome, through playwright-core).
     npm install --no-save playwright-core pdf-lib        (test tools only, not part of the app)
     node scripts/certificates-e2e.mjs                    against production
     BASE=http://localhost:3190 node scripts/certificates-e2e.mjs
     node scripts/certificates-e2e.mjs --headed           watch it work
   It uploads test certificates for the demo participants of event e1 (college Westbridge) and removes them afterwards:
   rows, S3 files, inbox notices. The participants get the "certificate is ready" emails, as real uploads would.
   Rules checked: zip upload, name matching (first + last, middle name left out, optional ID), unmatched and wrong-type files
   refused, a partial re-upload replaces only the people in it, an identical file is left alone, previews and downloads for the
   participant, and that nobody can open someone else's certificate. */
import { readFileSync, existsSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { chromium } from 'playwright-core';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { zipSync } from 'fflate';
import { neon } from '@neondatabase/serverless';
import { S3Client, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

const BASE = (process.env.BASE || 'https://competition-management-ten.vercel.app').replace(/\/+$/, '');
const HEADED = process.argv.includes('--headed');
const EVENT = 'e1', COLLEGE = 'Westbridge Institute of Technology';
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2].trim()]));
const sql = neon(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.COMPETITION_DATABASE_URL);
const s3 = new S3Client({ region: env.AWS_REGION, credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY } });

let failures = 0;
const ok = (cond, msg, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra ? `  [${extra}]` : '')); if (!cond) failures++; return cond; };
const started = new Date(Date.now() - 5000);

/* ---------- test files ---------- */
async function pdf(title, who, color) {
  const d = await PDFDocument.create(), p = d.addPage([842, 595]), f = await d.embedFont(StandardFonts.HelveticaBold);
  p.drawRectangle({ x: 20, y: 20, width: 802, height: 555, borderColor: rgb(...color), borderWidth: 8 });
  p.drawText(title, { x: 150, y: 440, size: 40, font: f, color: rgb(...color) });
  p.drawText(who, { x: 150, y: 300, size: 30, font: f });
  return Buffer.from(await d.save());
}
function png(w, h, [r, g, b]) {   // a plain coloured PNG, built by hand
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => [r, g, b][i % 3])]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/* ---------- clean-up (runs at the start and at the end) ---------- */
async function cleanup() {
  const rows = await sql`select id, file_key, thumb_key from cms.certificates where event_id = ${EVENT}`;
  for (const r of rows) for (const k of [r.file_key, r.thumb_key].filter(Boolean)) await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: k })).catch(() => null);
  await sql`delete from cms.certificates where event_id = ${EVENT}`;
  await sql`delete from cms.notifications where title like 'Your certificate%' and created_at > ${started}`;
  await sql`delete from cms.audit_log where event_id = ${EVENT} and action in ('Uploaded certificate', 'Replaced certificate') and created_at > ${started}`;
  await sql`delete from cms.audit_log where action = 'Email not sent' and object like 'Your certificate%' and created_at > ${started}`;
  return rows.length;
}
const exists = async key => { try { await s3.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: key })); return true; } catch { return false; } };
const certOf = async name => (await sql`select c.* from cms.certificates c join cms.users u on u.id = c.user_id where c.event_id = ${EVENT} and u.name = ${name}`)[0];

/* ---------- browser helpers ---------- */
async function signIn(browser, username) {
  const ctx = await browser.newContext({ acceptDownloads: true }), page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(username + '123');
  await page.getByLabel(/Security check/).fill(String((m => +m[1] + +m[2])(/what is (\d+) \+ (\d+)\?/.exec(await page.getByText(/Security check/).first().innerText()))));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(u => !u.pathname.startsWith('/login'));
  return { ctx, page };
}
const certPage = `${BASE}/events/${EVENT}/certificates?college=${encodeURIComponent(COLLEGE)}`;
const bulkInput = page => page.locator('input[type=file][accept*=".zip"]');
async function pickAndReview(page, files) {
  await page.goto(certPage);
  await bulkInput(page).setInputFiles(files);
  await page.getByRole('button', { name: /^Upload \d+ certificate/ }).or(page.getByText(/need attention/)).first().waitFor({ timeout: 60000 });
}
const rowOf = (page, file) => page.locator('tr', { hasText: file });
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };

(async () => {
  console.log(`Certificate end-to-end test against ${BASE}\n`);
  const removed = await cleanup(); if (removed) console.log(`(removed ${removed} old test certificate(s) first)\n`);
  const browser = await chromium.launch({ channel: process.env.BROWSER || 'msedge', headless: !HEADED });
  try {
    const rohan = await pdf('Certificate of Participation', 'Rohan Sharma', [0.1, 0.2, 0.7]);
    const aman = await pdf('Certificate of Participation', 'Aman Verma', [0.7, 0.2, 0.1]);
    const neha = png(900, 600, [20, 140, 90]);
    const zip = Buffer.from(zipSync({
      'Rohan_Sharma.pdf': rohan,
      'certs/Neha_Kumar_Iyer.png': neha,                 // inside a folder; middle name in the file
      'Aman_Verma_PH00001.pdf': aman,                    // with the participant ID
      'Ghost_Writer.pdf': rohan,                         // nobody of that name
      'Sara_Thomas.pdf': rohan,                          // a participant, but of another college
      'notes.txt': Buffer.from('not a certificate'),     // wrong type
      '__MACOSX/._Rohan_Sharma.pdf': Buffer.from('junk'), // zip clutter, ignored
    }));

    /* ===== 1. organiser: bulk upload from one zip ===== */
    console.log('--- 1. Organiser uploads one zip for Westbridge');
    const org = await signIn(browser, 'organizer');
    let page = org.page;
    await pickAndReview(page, { name: 'Westbridge.zip', mimeType: 'application/zip', buffer: zip });
    ok(await page.getByText('Westbridge.zip: opened 6 files.').count() === 1, 'the zip was opened and its clutter ignored (6 files)');
    ok(await rowOf(page, 'Rohan_Sharma.pdf').getByText('Rohan Sharma').count() > 0, 'Rohan_Sharma.pdf is matched to Rohan Sharma');
    ok(await rowOf(page, 'Neha_Kumar_Iyer.png').getByText('Neha Iyer').count() > 0, 'a middle name in the file name still matches Neha Iyer');
    ok(await rowOf(page, 'Aman_Verma_PH00001.pdf').getByText('PH00001').count() > 0, 'a file with the participant ID matches Aman Verma');
    ok(await rowOf(page, 'Ghost_Writer.pdf').getByText('No participant called Ghost Writer').count() > 0, 'an unknown name is refused with the reason');
    ok(await rowOf(page, 'Sara_Thomas.pdf').getByText('No participant called Sara Thomas').count() > 0, 'a participant of another college is not matched');
    ok(await rowOf(page, 'notes.txt').getByText('.txt is not accepted').count() > 0, 'a .txt file is refused');
    await shot(page, '1-review');
    await page.getByRole('button', { name: 'Upload 3 certificates' }).click();
    await page.getByText(/3 uploaded, 0 replaced/).waitFor({ timeout: 90000 });
    await shot(page, '2-uploaded');
    ok(true, 'the three matching certificates were uploaded');

    const nR = await certOf('Rohan Sharma'), nN = await certOf('Neha Iyer'), nA = await certOf('Aman Verma');
    ok(nR && nN && nA, 'a certificate row exists for each of the three');
    ok(nR?.thumb_key && nN?.thumb_key && nA?.thumb_key, 'each has a thumbnail (PDF and PNG)');
    ok(await exists(nR.file_key) && await exists(nR.thumb_key), 'the file and its thumbnail are in S3');
    const inbox = await sql`select count(*)::int n from cms.notifications where title like 'Your certificate is ready%' and created_at > ${started}`;
    ok(inbox[0].n === 3, 'each of the three got an inbox notice', `${inbox[0].n}`);
    const mails = await sql`select action, count(*)::int n from cms.audit_log where object like 'Your certificate is ready%' and created_at > ${started} group by action`;
    console.log('     emails:', mails.map(m => `${m.action} x${m.n}`).join(', ') || 'none recorded yet');

    await page.goto(certPage);
    await page.waitForLoadState('networkidle');
    const thumbs = await page.locator('table img[src*="v=thumb"]').evaluateAll(els => els.map(e => e.naturalWidth));
    ok(thumbs.length === 3 && thumbs.every(w => w > 0), 'the roster shows three working thumbnails', thumbs.join(','));
    await shot(page, '3-roster');

    /* ===== 2. partial re-upload ===== */
    console.log('\n--- 2. A partial second upload');
    const rohan2 = await pdf('Certificate of Participation (revised)', 'Rohan Sharma', [0.1, 0.5, 0.2]);
    await pickAndReview(page, { name: 'Rohan_Sharma.pdf', mimeType: 'application/pdf', buffer: rohan2 });
    ok(await page.getByText('replaces the current certificate').count() === 1, 'the preview says it will replace Rohan\'s certificate');
    await page.getByRole('button', { name: 'Upload 1 certificate' }).click();
    await page.getByText(/0 uploaded, 1 replaced/).waitFor({ timeout: 60000 });
    const aR = await certOf('Rohan Sharma'), aN = await certOf('Neha Iyer'), aA = await certOf('Aman Verma');
    ok(aR.id === nR.id && aR.sha256 !== nR.sha256 && aR.file_key !== nR.file_key, 'Rohan\'s certificate was replaced (new file, same record)');
    ok(!(await exists(nR.file_key)) && !(await exists(nR.thumb_key)), 'Rohan\'s old file and thumbnail were deleted from S3');
    ok(aN.file_key === nN.file_key && aN.sha256 === nN.sha256 && aA.file_key === nA.file_key && aA.sha256 === nA.sha256, 'Neha and Aman were not touched');
    ok(await exists(nN.file_key) && await exists(nA.file_key), 'their files are still in S3');

    /* ===== 3. the same file again ===== */
    console.log('\n--- 3. The identical file again');
    const before = (await sql`select count(*)::int n from cms.audit_log where event_id = ${EVENT} and action in ('Uploaded certificate','Replaced certificate') and created_at > ${started}`)[0].n;
    await pickAndReview(page, { name: 'Neha_Iyer.png', mimeType: 'image/png', buffer: neha });
    await page.getByRole('button', { name: 'Upload 1 certificate' }).click();
    await page.getByText(/1 unchanged/).waitFor({ timeout: 60000 });
    const after = (await sql`select count(*)::int n from cms.audit_log where event_id = ${EVENT} and action in ('Uploaded certificate','Replaced certificate') and created_at > ${started}`)[0].n;
    const cN = await certOf('Neha Iyer');
    ok(cN.file_key === nN.file_key && before === after, 'nothing changed and nobody is emailed again for the identical file');

    /* ===== 4. one participant from their row, and a file that is too big ===== */
    console.log('\n--- 4. Upload from a participant\'s row; a file over 4 MB');
    await page.goto(certPage);
    await page.locator('tr', { hasText: 'Aman Verma' }).locator('input[type=file]').setInputFiles({ name: 'whatever-name.pdf', mimeType: 'application/pdf', buffer: await pdf('Certificate', 'Aman Verma (row)', [0.4, 0.1, 0.5]) });
    await page.locator('tr', { hasText: 'Aman Verma' }).getByText('Replaced.').waitFor({ timeout: 60000 });
    const rA = await certOf('Aman Verma');
    ok(rA.id === nA.id && rA.sha256 !== nA.sha256 && rA.file_name === 'whatever-name.pdf', 'the row upload replaced Aman\'s certificate whatever the file was called');
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(4_300_000, 32)]);
    await pickAndReview(page, { name: 'Rohan_Sharma.pdf', mimeType: 'application/pdf', buffer: big });
    ok(await page.getByText('at most 4 MB').count() > 0 && await page.getByRole('button', { name: /^Upload \d+ certificate/ }).count() === 0, 'a file over 4 MB is refused before upload');
    await org.ctx.close();

    /* ===== 5. the participant ===== */
    console.log('\n--- 5. Rohan Sharma opens his certificate');
    const st = await signIn(browser, 'student');
    page = st.page;
    await page.goto(`${BASE}/events/${EVENT}/certificates`);
    ok(await page.getByText('PH00003').count() > 0, 'his participant ID is shown');
    const img = page.locator('img[src*="v=thumb"]').first();
    await img.waitFor({ timeout: 30000 });
    const w = await img.evaluate(e => e.naturalWidth);
    ok(w > 0, 'the thumbnail preview loads', `${w}px wide`);
    await shot(page, '4-participant');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download' }).click()]);
    ok(dl.suggestedFilename() === 'Rohan_Sharma.pdf', 'Download saves it as Rohan_Sharma.pdf', dl.suggestedFilename());
    const head = readFileSync(await dl.path()).subarray(0, 5).toString();
    ok(head === '%PDF-', 'the downloaded file is a real PDF');
    const home = page.context();
    const get = async (path, method = 'GET') => (await home.request.fetch(BASE + path, { method, maxRedirects: 0 })).status();
    ok(await get(`/api/certificates/${aN.id}?v=thumb`) === 404, 'he cannot open Neha\'s certificate');
    ok(await get(`/api/files?key=${encodeURIComponent(aN.file_key)}`) === 403, 'he cannot reach it through the general file link either');
    ok(await get('/api/certificates', 'POST') === 403, 'a participant cannot upload');
    ok(!(await page.getByText('Upload 1 certificate').count()), 'no upload controls are shown to him');
    await st.ctx.close();
    const anon = await browser.newContext();
    ok((await anon.request.fetch(`${BASE}/api/certificates/${aN.id}?v=thumb`, { maxRedirects: 0 })).status() === 401, 'signed-out visitors cannot open a certificate');
    await anon.close();
  } catch (e) {
    ok(false, 'the test stopped: ' + (e instanceof Error ? e.message.split('\n')[0] : e));
  } finally {
    await browser.close().catch(() => null);
    const n = await cleanup().catch(() => -1);
    console.log(`\nclean-up: removed ${n} test certificate(s) and their notices`);
  }
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
