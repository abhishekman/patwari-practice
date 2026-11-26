import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/config/env";

describe("parseServerEnv", () => {
  it("accepts a minimal valid environment", () => {
    const env = parseServerEnv({ DATABASE_URL: "postgresql://u:p@localhost:5432/db" });
    expect(env.DATABASE_URL).toContain("postgresql://");
    expect(env.STORAGE_REGION).toBe("auto");
  });

  it("rejects a missing database URL with a readable message", () => {
    expect(() => parseServerEnv({})).toThrow(/DATABASE_URL/);
  });

  it("rejects a non-postgres database URL", () => {
    expect(() => parseServerEnv({ DATABASE_URL: "mysql://u:p@localhost/db" })).toThrow(/DATABASE_URL/);
  });

  it("rejects a short auth secret", () => {
    expect(() =>
      parseServerEnv({ DATABASE_URL: "postgresql://localhost/db", BETTER_AUTH_SECRET: "short" }),
    ).toThrow(/BETTER_AUTH_SECRET/);
  });
});
