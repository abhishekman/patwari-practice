import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** Wraps a Route Handler body: maps known errors to JSON, hides internals. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.message, details: error.details }, { status: error.status });
    }
    if (error instanceof ZodError) {
      return Response.json({ error: "Invalid request.", details: error.issues }, { status: 400 });
    }
    // Next.js redirect()/notFound() throw special errors; let them through.
    if (error && typeof error === "object" && "digest" in error) throw error;
    console.error("[api] unhandled error", error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

/** Result shape for Server Actions consumed by client forms. */
export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

export function actionError(error: unknown): { ok: false; error: string } {
  if (error instanceof HttpError) return { ok: false, error: error.message };
  if (error instanceof ZodError) return { ok: false, error: error.issues[0]?.message ?? "Invalid input." };
  if (error && typeof error === "object" && "digest" in error) throw error;
  console.error("[action] unhandled error", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}
