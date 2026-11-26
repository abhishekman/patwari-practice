import { apiUser } from "@/lib/session";
import { handle } from "@/lib/utils/http";
import { submitSchema } from "@/lib/validations/attempt";
import { submitAttempt } from "@/lib/services/attempts";
import { rateLimit } from "@/lib/services/rate-limit";

/** Final submission. Idempotent: repeating it returns the same attempt. */
export async function POST(request: Request, ctx: RouteContext<"/api/attempts/[id]/submit">) {
  return handle(async () => {
    const user = await apiUser();
    await rateLimit(`submit:${user.id}`, 20, 60);
    const { id } = await ctx.params;
    const { submissionKey, answers } = submitSchema.parse(await request.json());
    const result = await submitAttempt(id, user.id, submissionKey, answers);
    return Response.json(result);
  });
}
