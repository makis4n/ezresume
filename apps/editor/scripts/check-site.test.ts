import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { siteProblems } from "./check-site";

const POLICY = "default-src 'none'; script-src 'self'";
const BUILD: Record<string, string> = {
  "index.html": "<!doctype html><title>Invented</title>",
  "assets/app-1.js": "export {};",
};

let folder = "";
let server: Server | undefined;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "check-site-"));
  mkdirSync(join(folder, "assets"));
  for (const [path, text] of Object.entries(BUILD)) writeFileSync(join(folder, path), text);
  writeFileSync(join(folder, "_headers"), `/*\n  Content-Security-Policy: ${POLICY}\n`);
});

afterEach(() => {
  server?.close();
  rmSync(folder, { recursive: true, force: true });
});

/** A site that serves `files`, with the policy or another, its route answering with `route`. */
async function site(
  files: Record<string, string>,
  policy = POLICY,
  route = 405,
  missing = 404,
): Promise<string> {
  server = createServer((request, response) => {
    if (request.url === "/v1/label") return void response.writeHead(route).end();
    if (request.url === "/assets/of-another-build.js")
      return void response.writeHead(missing).end();
    // An address with no file is the page, as on the hosted editor.
    const text = files[request.url?.slice(1) || "index.html"] ?? files["index.html"];
    response.writeHead(200, { "Content-Security-Policy": policy }).end(text);
  });
  await new Promise<void>((up) => server?.listen(0, "127.0.0.1", up));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("whether a site serves a build", () => {
  it("finds nothing wrong when every file, the policy and the route are the build's", async () => {
    expect(await siteProblems(await site(BUILD), folder)).toEqual([]);
  });

  it("names a file the site has another copy of, or answers with the page for want of", async () => {
    const at = await site({ "index.html": BUILD["index.html"] as string });
    expect(await siteProblems(at, folder)).toEqual([
      `${at}/assets/app-1.js is not the build's assets/app-1.js`,
    ]);
  });

  it("says when the policy was lost, or the route is not the Worker's", async () => {
    const at = await site(BUILD, "default-src *", 200, 200);
    const problems = await siteProblems(at, folder);
    expect(problems).toContain(`${at}/ does not carry the build's policy`);
    expect(problems).toContain("GET /v1/label answered 200, not 405");
    expect(problems).toContain("GET /assets/of-another-build.js answered 200, not 404");
  });
});
