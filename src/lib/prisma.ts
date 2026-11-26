import "server-only";
import { serverEnv } from "@/config/env";

// Validate the environment once, on the server, before the first query.
serverEnv();

export { prisma } from "./db";
