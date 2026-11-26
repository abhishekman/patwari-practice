"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { actionError, HttpError, type ActionResult } from "@/lib/utils/http";
import { questionEditSchema, type QuestionEditInput } from "@/lib/validations/question";
import { approveClean, setQuestionStatus, updateQuestion } from "@/lib/services/questions";
import { generatePracticeSets, setPracticeSetStatus } from "@/lib/services/practice-sets";
import { dispatchPdfJob } from "@/lib/services/jobs";
import { subjectMapSchema } from "@/lib/services/subject-classifier";

// Every action re-checks the admin role on the server; the UI hiding buttons is not security.

export async function saveQuestionAction(id: string, input: QuestionEditInput, approve: boolean): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const data = questionEditSchema.parse(input);
    await updateQuestion(id, data, admin.id, approve);
    revalidatePath("/admin/question-bank");
    return { ok: true, message: approve ? "Saved and approved." : "Saved." };
  } catch (e) {
    return actionError(e);
  }
}

const idsSchema = z.array(z.string().min(1)).min(1).max(500);

export async function bulkStatusAction(ids: string[], status: "APPROVED" | "REJECTED"): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const res = await setQuestionStatus(idsSchema.parse(ids), status, admin.id);
    revalidatePath("/admin/question-bank");
    const verb = status === "APPROVED" ? "Approved" : "Rejected";
    return {
      ok: true,
      message:
        `${verb} ${res.changed} question(s).` +
        (res.skipped.length ? ` ${res.skipped.length} skipped (e.g. ${res.skipped[0].reason})` : ""),
    };
  } catch (e) {
    return actionError(e);
  }
}

export async function approveCleanAction(): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const res = await approveClean(admin.id);
    revalidatePath("/admin", "layout");
    return { ok: true, message: `Approved ${res.changed} question(s) with no extraction issues.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function rejectDuplicatesAction(): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const res = await prisma.question.updateMany({
      where: { duplicateOfId: { not: null }, status: { in: ["PENDING_REVIEW", "NEEDS_CORRECTION"] } },
      data: { status: "REJECTED", reviewedById: admin.id, reviewedAt: new Date() },
    });
    revalidatePath("/admin", "layout");
    return { ok: true, message: `Rejected ${res.count} duplicate question(s).` };
  } catch (e) {
    return actionError(e);
  }
}

export async function generateSetsAction(count: number, publish: boolean): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const codes = await generatePracticeSets(z.number().int().min(1).max(50).parse(count), admin.id, publish);
    revalidatePath("/admin/practice-sets");
    revalidatePath("/practice-sets");
    return { ok: true, message: `Created ${codes.join(", ")}.` };
  } catch (e) {
    return actionError(e);
  }
}

export async function setStatusAction(id: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED"): Promise<ActionResult> {
  try {
    await requireAdmin();
    await setPracticeSetStatus(id, status);
    revalidatePath("/admin/practice-sets");
    revalidatePath("/practice-sets");
    return { ok: true };
  } catch (e) {
    return actionError(e);
  }
}

export async function retryJobAction(documentId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const last = await prisma.pDFProcessingJob.findFirst({ where: { pdfDocumentId: documentId }, orderBy: { createdAt: "desc" } });
    if (last && (last.status === "RUNNING" || last.status === "QUEUED")) throw new HttpError(409, "This PDF is already being processed.");
    const job = await prisma.pDFProcessingJob.create({
      data: { pdfDocumentId: documentId, attemptNo: (last?.attemptNo ?? 0) + 1 },
    });
    await dispatchPdfJob(job.id);
    revalidatePath("/admin/pdf-management");
    return { ok: true, message: "Processing restarted. Pages already extracted are reused." };
  } catch (e) {
    return actionError(e);
  }
}

export async function saveSubjectMapAction(documentId: string, raw: string, reparse: boolean): Promise<ActionResult> {
  try {
    await requireAdmin();
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw || "[]");
    } catch {
      throw new HttpError(400, "Subject map must be valid JSON.");
    }
    const map = subjectMapSchema.parse(parsed);
    const slugs = new Set((await prisma.subject.findMany({ select: { slug: true } })).map((s) => s.slug));
    const unknown = map.find((r) => !slugs.has(r.subject));
    if (unknown) throw new HttpError(400, `Unknown subject "${unknown.subject}".`);
    await prisma.pDFDocument.update({ where: { id: documentId }, data: { subjectMap: map } });
    if (reparse) {
      const job = await prisma.pDFProcessingJob.create({ data: { pdfDocumentId: documentId } });
      await dispatchPdfJob(job.id, { reparseOnly: true });
    }
    revalidatePath("/admin/pdf-management");
    return { ok: true, message: reparse ? "Saved. Re-classifying unreviewed questions…" : "Saved." };
  } catch (e) {
    return actionError(e);
  }
}

const subjectSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, "Use lowercase letters, numbers and dashes."),
  nameEn: z.string().trim().min(2).max(60),
  nameHi: z.string().trim().min(1).max(60),
  setBucket: z.enum(["ENGLISH", "MATHEMATICS", "OTHER"]),
});

export async function saveSubjectAction(id: string | null, input: z.input<typeof subjectSchema>): Promise<ActionResult> {
  try {
    await requireAdmin();
    const data = subjectSchema.parse(input);
    if (id) await prisma.subject.update({ where: { id }, data });
    else await prisma.subject.create({ data: { ...data, sortOrder: 100 } });
    revalidatePath("/admin/subjects");
    return { ok: true, message: "Subject saved." };
  } catch (e) {
    return actionError(e);
  }
}
