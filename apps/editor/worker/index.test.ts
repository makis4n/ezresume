import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LABEL_ROUTE, LABEL_SAYS } from "../src/service/label";
import worker from "./index";

const SITE = "https://editor.example";

/** The build's files, which hold the page alone and note what they are asked. */
function files() {
  const asked: string[] = [];
  return {
    asked,
    env: {
      ASSETS: {
        fetch: async (request: Request) => {
          asked.push(`${request.method} ${new URL(request.url).pathname}`);
          return new Response("the page");
        },
      },
    },
  };
}

describe("the hosted editor's Worker", () => {
  it("says it has no model to read a PDF, without reading what it is sent", async () => {
    const read = vi.fn();
    const body = new ReadableStream({ pull: read }, { highWaterMark: 0 });
    const reply = await worker.fetch(
      new Request(`${SITE}${LABEL_ROUTE}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        duplex: "half",
      } as RequestInit),
      files().env,
    );
    // The page says "not set up" of a 503, and "busy, try again" of a 429, which would be untrue.
    expect(reply.status).toBe(503);
    expect(await reply.json()).toEqual({ error: LABEL_SAYS.none });
    expect(read).not.toHaveBeenCalled();
  });

  it("has nothing to keep for a file of another build, or at another address of the service", async () => {
    const { env, asked } = files();
    for (const [method, path] of [
      ["GET", "/assets/editor-of-another-build.js"],
      ["POST", "/v1/name"],
      ["GET", "/v1/name"],
      ["POST", "/anything"],
    ] as const) {
      const reply = await worker.fetch(new Request(`${SITE}${path}`, { method }), env);
      expect(reply.status, path).toBe(404);
      expect(reply.headers.get("Cache-Control"), path).toBe("no-store");
    }
    expect(asked).toEqual([]);
  });

  it("shows the app's page at any other address", async () => {
    const { env, asked } = files();
    const reply = await worker.fetch(new Request(`${SITE}/somewhere/else?x=1`), env);
    expect(await reply.text()).toBe("the page");
    expect(asked).toEqual(["GET /"]);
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

  it("lets nothing be written into the page on its way", () => {
    expect(headers).toMatch(/^\/\n {2}Cache-Control: .*\bno-transform$/m);
  });

  it("is one the page keeps: no inline script, style or handler in it", () => {
    const html = readFileSync(join(editor, "index.html"), "utf8");
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
    expect(html).not.toMatch(/<style|\sstyle=|\son\w+=/);
  });
});
