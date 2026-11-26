import { putLocalObject, verifyDevUploadSignature } from "@/lib/storage";
import { MAX_PDF_BYTES } from "@/lib/validations/pdf";

/** Development-only stand-in for the S3 presigned PUT. Disabled in production. */
export async function PUT(request: Request) {
  if (process.env.NODE_ENV === "production" && !process.env.ALLOW_LOCAL_STORAGE) {
    return new Response("Not found", { status: 404 });
  }
  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const expires = Number(url.searchParams.get("expires"));
  const sig = url.searchParams.get("sig") ?? "";
  if (!/^pdfs\/[\w-]+\.pdf$/.test(key) || !verifyDevUploadSignature(key, expires, sig)) {
    return new Response("Invalid or expired upload URL", { status: 403 });
  }
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length > MAX_PDF_BYTES) return new Response("Too large", { status: 413 });
  await putLocalObject(key, body);
  return new Response(null, { status: 200 });
}
