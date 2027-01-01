import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("leaves zod making and reading schemas without writing code", async () => {
  const written = vi.fn();
  const Native = Function;
  vi.stubGlobal(
    "Function",
    new Proxy(Native, {
      construct: (target, args) => {
        written(...args);
        return Reflect.construct(target, args);
      },
    }),
  );
  await import("./no-eval");
  const { Resume } = await import("@resume-tools/resume-model");
  expect(Resume.safeParse({}).success).toBe(false);
  expect(written).not.toHaveBeenCalled();
});

// A schema made before it is set would try: imports run in the order they are written.
it.each(["main.tsx", "engine/worker.ts"])("is the first thing %s imports", (entry) => {
  const source = readFileSync(join(import.meta.dirname, entry), "utf8");
  expect(source.match(/^import .*$/m)?.[0]).toMatch(/^import "\.{1,2}\/no-eval";$/);
});
