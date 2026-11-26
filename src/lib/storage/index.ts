/**
 * Private object storage for uploaded PDFs.
 *
 * Production: any S3-compatible bucket (Cloudflare R2 recommended). The bucket is
 * private; browsers upload directly with a short-lived presigned PUT URL, so large
 * PDFs never pass through a Vercel function (which caps request bodies at 4.5 MB).
 *
 * Development without STORAGE_* variables: files go to ./.storage on disk, and
 * the presigned URL points at /api/admin/pdf/dev-upload (disabled in production).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const LOCAL_ROOT = path.join(process.cwd(), ".storage");

function s3Config() {
  const { STORAGE_ENDPOINT, STORAGE_BUCKET, STORAGE_ACCESS_KEY_ID, STORAGE_SECRET_ACCESS_KEY } = process.env;
  if (!STORAGE_ENDPOINT || !STORAGE_BUCKET || !STORAGE_ACCESS_KEY_ID || !STORAGE_SECRET_ACCESS_KEY) return null;
  return {
    bucket: STORAGE_BUCKET,
    client: new S3Client({
      region: process.env.STORAGE_REGION || "auto",
      endpoint: STORAGE_ENDPOINT,
      credentials: { accessKeyId: STORAGE_ACCESS_KEY_ID, secretAccessKey: STORAGE_SECRET_ACCESS_KEY },
      forcePathStyle: true,
    }),
  };
}

export function storageMode(): "s3" | "local" {
  if (s3Config()) return "s3";
  if (process.env.NODE_ENV === "production" && !process.env.ALLOW_LOCAL_STORAGE) {
    throw new Error("Object storage is not configured (STORAGE_* variables).");
  }
  return "local";
}

function localPath(key: string) {
  const p = path.resolve(LOCAL_ROOT, key);
  if (!p.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid storage key");
  return p;
}

function devSignature(key: string, expires: number) {
  const secret = process.env.BETTER_AUTH_SECRET ?? "dev-only-secret";
  return createHmac("sha256", secret).update(`${key}:${expires}`).digest("hex");
}

export function verifyDevUploadSignature(key: string, expires: number, sig: string) {
  if (Date.now() / 1000 > expires) return false;
  const expected = Buffer.from(devSignature(key, expires));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export async function createUploadUrl(key: string, contentType: string, origin: string): Promise<string> {
  const cfg = s3Config();
  if (cfg) {
    return getSignedUrl(cfg.client, new PutObjectCommand({ Bucket: cfg.bucket, Key: key, ContentType: contentType }), {
      expiresIn: 600,
    });
  }
  storageMode(); // throws in production
  const expires = Math.floor(Date.now() / 1000) + 600;
  const qs = new URLSearchParams({ key, expires: String(expires), sig: devSignature(key, expires) });
  return `${origin}/api/admin/pdf/dev-upload?${qs}`;
}

export async function putLocalObject(key: string, body: Buffer) {
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

/** Server-side upload (offline import CLI). Browsers use createUploadUrl instead. */
export async function putObject(key: string, body: Buffer, contentType = "application/pdf") {
  const cfg = s3Config();
  if (cfg) {
    await cfg.client.send(new PutObjectCommand({ Bucket: cfg.bucket, Key: key, Body: body, ContentType: contentType }));
    return;
  }
  storageMode(); // throws in production without ALLOW_LOCAL_STORAGE
  await putLocalObject(key, body);
}

export async function headObject(key: string): Promise<{ size: number } | null> {
  const cfg = s3Config();
  try {
    if (cfg) {
      const r = await cfg.client.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }));
      return { size: Number(r.ContentLength ?? 0) };
    }
    const s = await stat(localPath(key));
    return { size: s.size };
  } catch {
    return null;
  }
}

export async function getObjectBytes(key: string, range?: string): Promise<Buffer> {
  const cfg = s3Config();
  if (cfg) {
    const r = await cfg.client.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key, Range: range }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  const buf = await readFile(localPath(key));
  if (range) {
    const m = /bytes=(\d+)-(\d+)/.exec(range);
    if (m) return buf.subarray(Number(m[1]), Number(m[2]) + 1);
  }
  return buf;
}

/** Writes the object to a local file (for the extractor's CLI tools). */
export async function downloadToFile(key: string, file: string) {
  await writeFile(file, await getObjectBytes(key));
}
