import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LABEL_ROUTE, LABEL_SAYS } from "../src/service/label";
import worker from "./index";

const SITE = "https://editor.example";

describe("the hosted editor's Worker", () => {
  it("refuses to read a PDF until the route is opened, without reading what it is sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const read = vi.fn();
    const body = new ReadableStream({ pull: read }, { highWaterMark: 0 });
    const reply = await worker.fetch(
      new Request(`${SITE}${LABEL_ROUTE}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
        body,
        duplex: "half",
      } as RequestInit),
    );
    expect(reply.status).toBe(429);
    expect(await reply.json()).toEqual({ error: LABEL_SAYS.uncounted });
    expect(read).not.toHaveBeenCalled();
  });

  it("has nothing at any other address it is run for", async () => {
    const reply = await worker.fetch(new Request(`${SITE}/v1/name`, { method: "POST" }));
    expect(reply.status).toBe(404);
    expect(reply.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

describe("the policy of the hosted editor's files", () => {
  const editor = join(import.meta.dirname, "..");
  const headers = readFileSync(join(editor, "public", "_headers"), "utf8");
  const policy = new Map(
    (/Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? "").split(";").map((part) => {
      const [name = "", ...sources] = part.trim().split(/\s+/);
      return [name, sources] as const;
    }),
  );

  it("runs no script or style written into a page, and reaches only the app and its files", () => {
    expect(policy.get("default-src")).toEqual(["'none'"]);
    for (const [name, sources] of policy) {
      expect(sources, name).not.toContain("'unsafe-inline'");
      expect(sources, name).not.toContain("'unsafe-eval'");
      for (const source of sources.filter((each) => !each.startsWith("'")))
        expect(["https://files.ezresume.dev", "blob:"], name).toContain(source);
    }
    for (const name of ["frame-ancestors", "object-src", "base-uri"])
      expect(policy.get(name), name).toEqual(["'none'"]);
  });

  it("is one the page keeps: no inline script, style or handler in it", () => {
    const html = readFileSync(join(editor, "index.html"), "utf8");
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
    expect(html).not.toMatch(/<style|\sstyle=|\son\w+=/);
  });
});
