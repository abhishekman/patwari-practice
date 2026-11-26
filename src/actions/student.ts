"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { actionError, type ActionResult } from "@/lib/utils/http";
import { startOrResumeAttempt } from "@/lib/services/attempts";

export async function startAttemptAction(practiceSetId: string): Promise<ActionResult> {
  let attemptId: string;
  try {
    const user = await requireUser();
    attemptId = await startOrResumeAttempt(user.id, z.string().min(1).parse(practiceSetId));
  } catch (e) {
    return actionError(e);
  }
  redirect(`/examination/${attemptId}`);
}

export async function updateProfileAction(name: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const clean = z.string().trim().min(2, "Enter your full name.").max(80).parse(name);
    await prisma.user.update({ where: { id: user.id }, data: { name: clean } });
    revalidatePath("/profile");
    return { ok: true, message: "Profile updated." };
  } catch (e) {
    return actionError(e);
  }
}
