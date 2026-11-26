import { randomUUID } from "node:crypto";
import { apiAdmin } from "@/lib/session";
import { handle } from "@/lib/utils/http";
import { uploadUrlSchema } from "@/lib/validations/pdf";
import { createUploadUrl } from "@/lib/storage";
import { rateLimit } from "@/lib/services/rate-limit";

/** Step 1 of upload: a short-lived URL the browser PUTs the PDF to (private bucket). */
export async function POST(request: Request) {
  return handle(async () => {
    const admin = await apiAdmin();
    await rateLimit(`upload:${admin.id}`, 20, 60 * 10);
    const body = uploadUrlSchema.parse(await request.json());
    const key = `pdfs/${randomUUID()}.pdf`;
    const url = await createUploadUrl(key, body.contentType, new URL(request.url).origin);
    return Response.json({ key, url });
  });
}
