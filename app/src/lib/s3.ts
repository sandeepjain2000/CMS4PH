/* Same AWS env names as PlacementHub / Internship Portal. Objects live under competitions/. */
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { MAX_FILE_BYTES } from '@/lib/s3-limits';

const PREFIX = 'competitions/';
export { MAX_FILE_BYTES, MAX_FILES } from '@/lib/s3-limits';
const env = (k: string) => String(process.env[k] ?? '').trim();

export function isS3Configured() {
  return !!(env('AWS_REGION') && env('AWS_ACCESS_KEY_ID') && env('AWS_SECRET_ACCESS_KEY') && env('S3_BUCKET_NAME'));
}

export function describeStorageError(error: unknown) {
  const e = error as { name?: string; message?: string };
  const name = String(e?.name || ''), message = String(e?.message || '');
  if (/not configured|missing aws/i.test(message)) return 'File storage is not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and S3_BUCKET_NAME (same names as PlacementHub).';
  if (name === 'InvalidAccessKeyId' || /access key id you provided does not exist/i.test(message)) return 'File storage credentials are invalid. Update the AWS keys.';
  if (name === 'SignatureDoesNotMatch') return 'File storage secret key does not match. Check AWS_SECRET_ACCESS_KEY.';
  if (name === 'AccessDenied' || /access denied/i.test(message)) return 'File storage access denied. The IAM user needs s3:PutObject and s3:GetObject on the documents bucket.';
  return message || 'File storage request failed';
}

function client() {
  return new S3Client({
    region: env('AWS_REGION'),
    credentials: { accessKeyId: env('AWS_ACCESS_KEY_ID'), secretAccessKey: env('AWS_SECRET_ACCESS_KEY') },
  });
}

export function sanitizeFilename(name: string) {
  return String(name || 'file').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 180);
}

export function isCmsKey(key: string) {
  return key.startsWith(PREFIX) && !key.includes('..');
}

export function eventIdFromKey(key: string) {
  const parts = key.split('/');
  return parts[0] === 'competitions' && parts[1] ? parts[1] : null;
}

const OK_EXT = /\.(pdf|docx?|pptx?|xlsx?|zip|png|jpe?g|txt|csv|md)$/i;

export function checkFileMeta(name: string, size: number) {
  if (!OK_EXT.test(name)) return 'Use PDF, Word, PowerPoint, Excel, ZIP, image or text files.';
  if (size > MAX_FILE_BYTES) return 'Each file must be 25 MB or smaller.';
  if (size < 1) return 'The file is empty.';
  return null;
}

export async function presignCmsPut(eventId: string, teamId: string, fileName: string) {
  if (!isS3Configured()) throw new Error('S3 is not configured (missing AWS env vars).');
  const key = `${PREFIX}${eventId}/${teamId}/${randomUUID()}-${sanitizeFilename(fileName)}`;
  const bucket = env('S3_BUCKET_NAME');
  const uploadUrl = await getSignedUrl(client(), new PutObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 900 });
  return { key, uploadUrl, bucket };
}

export async function putCmsBuffer(eventId: string, teamId: string, fileName: string, body: Buffer, contentType: string) {
  if (!isS3Configured()) throw new Error('S3 is not configured (missing AWS env vars).');
  const key = `${PREFIX}${eventId}/${teamId}/${randomUUID()}-${sanitizeFilename(fileName)}`;
  const bucket = env('S3_BUCKET_NAME');
  await client().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType || 'application/octet-stream' }));
  return { key, bucket };
}

export async function getCmsObject(key: string) {
  if (!isS3Configured()) throw new Error('S3 is not configured (missing AWS env vars).');
  if (!isCmsKey(key)) throw new Error('Invalid file location');
  return client().send(new GetObjectCommand({ Bucket: env('S3_BUCKET_NAME'), Key: key }));
}
