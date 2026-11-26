import { createHash } from "node:crypto";
import { apiAdmin } from "@/lib/session";
import { handle, HttpError } from "@/lib/utils/http";
import { MAX_PDF_BYTES, registerPdfSchema } from "@/lib/validations/pdf";
import { getObjectBytes, headObject } from "@/lib/storage";
import { prisma } from "@/lib/prisma";
import { dispatchPdfJob } from "@/lib/services/jobs";

/**
 * Step 2 of upload: verify the stored object really is a PDF, reject exact
 * re-uploads (SHA-256), then create the document + processing job and queue it.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const admin = await apiAdmin();
    const { key, originalName } = registerPdfSchema.parse(await request.json());

    const head = await headObject(key);
    if (!head) throw new HttpError(400, "Upload not found. Please upload the file again.");
    if (head.size > MAX_PDF_BYTES) throw new HttpError(400, "PDF must be 100 MB or smaller.");
    const bytes = await getObjectBytes(key);
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new HttpError(400, "This file is not a valid PDF.");
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    const existing = await prisma.pDFDocument.findUnique({ where: { sha256 }, select: { id: true, originalName: true } });
    if (existing) throw new HttpError(409, `This PDF was already uploaded as "${existing.originalName}".`);

    const doc = await prisma.pDFDocument.create({
      data: {
        originalName,
        storageKey: key,
        sha256,
        sizeBytes: bytes.length,
        uploadedById: admin.id,
        jobs: { create: {} },
      },
      include: { jobs: true },
    });
    await dispatchPdfJob(doc.jobs[0].id);
    return Response.json({ documentId: doc.id, jobId: doc.jobs[0].id }, { status: 201 });
  });
}
