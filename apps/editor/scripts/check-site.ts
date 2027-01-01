/**
 * Whether a site serves a build as it was made, asked after a deploy (decision 0114):
 *
 *   node scripts/check-site.ts <address> <build's folder>
 *
 * Each of the build's files comes back byte for byte, with the policy of `_headers`, and the Worker
 * answers for the reading route and for a file the build does not have. A site not there yet, as a new address is
 * not for a minute or so, is asked again.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const AGENT = { "User-Agent": "ezresume-check-site" };

/** The policy `_headers` gives every file. */
export const policyOf = (headers: string) =>
  /^\s+Content-Security-Policy: (.+)$/m.exec(headers)?.[1]?.trim();

/** What is wrong with what `address` serves of the build in `folder`, in words; nothing when right. */
export async function siteProblems(address: string, folder: string): Promise<string[]> {
  const site = address.replace(/\/$/, "");
  const problems: string[] = [];
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/"))
    // Read by Cloudflare and not served.
    .filter((path) => path !== "_headers");
  const policy = policyOf(readFileSync(join(folder, "_headers"), "utf8"));
  if (policy === undefined) return ["the build has no Content-Security-Policy"];
  for (const path of files) {
    // The page is served at the site's own address.
    const url = `${site}/${path === "index.html" ? "" : path}`;
    // Asked as a browser asks for a page, since Cloudflare may write into what it takes for one.
    const reply = await fetch(url, { headers: { ...AGENT, Accept: "text/html,*/*;q=0.8" } });
    const body = Buffer.from(await reply.arrayBuffer());
    if (reply.status !== 200) problems.push(`${url} answered ${reply.status}`);
    else if (!body.equals(readFileSync(join(folder, path))))
      problems.push(`${url} is not the build's ${path}`);
    if (reply.headers.get("content-security-policy") !== policy)
      problems.push(`${url} does not carry the build's policy`);
  }
  for (const [path, status] of [
    ["v1/label", 405],
    // Not the page, which a browser would keep as the script it asked for.
    ["assets/of-another-build.js", 404],
  ] as const) {
    const reply = await fetch(`${site}/${path}`, { headers: AGENT });
    if (reply.status !== status)
      problems.push(`GET /${path} answered ${reply.status}, not ${status}`);
  }
  return problems;
}

const TRIES = 20;
const WAIT_MS = 15_000;

async function main([address, folder]: string[]): Promise<number> {
  if (address === undefined || folder === undefined) {
    console.error("usage: check-site.ts <address> <build's folder>");
    return 2;
  }
  let problems: string[] = [];
  for (let tried = 0; tried < TRIES; tried += 1) {
    if (tried > 0) await new Promise((wake) => setTimeout(wake, WAIT_MS));
    problems = await siteProblems(address, folder).catch((error: unknown) => [
      `${address} could not be asked: ${error instanceof Error ? error.message : error}`,
    ]);
    if (problems.length === 0) {
      console.log(`${address} serves this build.`);
      return 0;
    }
    console.log(`Not yet: ${problems[0]}`);
  }
  for (const problem of problems.slice(0, 10)) console.error(`::error::${problem}`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
