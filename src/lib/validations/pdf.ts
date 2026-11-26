import { z } from "zod";

export const MAX_PDF_BYTES = 100 * 1024 * 1024; // 100 MB

export const uploadUrlSchema = z.object({
  fileName: z.string().trim().min(1).max(200).regex(/\.pdf$/i, "Only .pdf files are accepted."),
  size: z.number().int().positive().max(MAX_PDF_BYTES, "PDF must be 100 MB or smaller."),
  contentType: z.literal("application/pdf", { error: "Only PDF files are accepted." }),
});

export const registerPdfSchema = z.object({
  key: z.string().regex(/^pdfs\/[\w-]+\.pdf$/),
  originalName: z.string().trim().min(1).max(200),
});
