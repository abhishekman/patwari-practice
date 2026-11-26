import { apiUser } from "@/lib/session";
import { handle } from "@/lib/utils/http";
import { saveAnswersSchema } from "@/lib/validations/attempt";
import { saveAnswers } from "@/lib/services/attempts";
import { rateLimit } from "@/lib/services/rate-limit";

/** Autosave answers (batched). Safe to retry: stale saves are ignored by clientSeq. */
export async function PUT(request: Request, ctx: RouteContext<"/api/attempts/[id]/answers">) {
  return handle(async () => {
    const user = await apiUser();
    await rateLimit(`answers:${user.id}`, 600, 60);
    const { id } = await ctx.params;
    const { answers } = saveAnswersSchema.parse(await request.json());
    const saved = await saveAnswers(id, user.id, answers);
    return Response.json({ saved });
  });
}
