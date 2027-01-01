/**
 * The engine's files as they are hosted, in the bucket behind `files.<domain>` (decisions 0101 and
 * 0112): what the `files` workflow uploads, and whether what it uploaded is what a browser gets.
 *
 *   node scripts/hosted-engine.ts tag
 *   node scripts/hosted-engine.ts state <address>
 *   node scripts/hosted-engine.ts stage <folder>
 *   node scripts/hosted-engine.ts check <address> --origin <origin>
 *
 *   tag     print the tag `.engine/` is hosted under
 *   state   print how far `.engine/` has got to <address>: `new`, `begun` or `done`; and stop when
 *           what is there under its tag is another tree, whose files these would mix with
 *   stage   lay `.engine/` out in <folder> as the bucket holds it, one folder inside for each set of
 *           headers its files go up with (`GROUPS`), each file under the tag, and compressed where
 *           that saves a tenth of it or more
 *   check   ask <address>, such as https://files.example.com/engine/, for the engine and a sample
 *           of the tree as a page on <origin> would, compare each with `.engine/`'s, byte for byte,
 *           and print what each kind of file takes in transit
 *
 * The files are compressed here, and not on the way, because Cloudflare compresses by a list of
 * content types that has none of TeX's: a metric file, a format or a style would travel whole.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, brotliDecompressSync, constants, gunzipSync } from "node:zlib";
import type { EngineManifest } from "../src/engine/manifest.ts";
import { engineTag } from "../src/engine/urls.ts";

const ENGINE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../.engine");

/** A year, the longest a cache keeps to: a tag's files never change (decision 0010). */
export const HOSTED_CACHE = "public, max-age=31536000, immutable";

/**
 * The folders `stage` makes, by the headers their files go up with, which the workflow names. The
 * loader is imported as a module, and the engine compiled as it streams in, which a browser does
 * only for these two types; nothing reads the tree's files' types.
 */
export const GROUPS = {
  /** The tree's fingerprint (`treeDigest`), which goes up first and says whose files the tag's are. */
  begun: { type: "text/plain", encoding: undefined },
  loader: { type: "text/javascript", encoding: "br" },
  engine: { type: "application/wasm", encoding: "br" },
  packed: { type: "application/octet-stream", encoding: "br" },
  plain: { type: "application/octet-stream", encoding: undefined },
  /** The manifest under the tag, which goes up last and says that the tag's files are all there. */
  done: { type: "application/json", encoding: "br" },
} as const;
export type Group = keyof typeof GROUPS;

const compress = promisify(brotliCompress);
const brotli = (bytes: Uint8Array) =>
  compress(bytes, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
    },
  });

/** Whether a file is stored compressed: when that saves a tenth of it or more. */
const pays = (raw: Uint8Array, packed: Uint8Array) => packed.length <= raw.length * 0.9;

/** The names of the two files under a tag that are not the engine's: the first up, and the last. */
const DIGEST = "tree.sha256";
const MANIFEST = "manifest.json";

/** A file of `.engine/` as it is hosted: its path under the tag, and its group. */
interface Hosted {
  path: string;
  group: Group | "tree";
}

/** Every file that is hosted but the manifest, by the path the browser asks for it under. */
const hostedFiles = (manifest: EngineManifest): Hosted[] => [
  { path: "busytex.mjs", group: "loader" },
  { path: "busytex.wasm", group: "engine" },
  ...Object.keys(manifest.files).map((path) => ({ path: `files${path}`, group: "tree" as const })),
];

export const readManifest = (dir: string): EngineManifest =>
  JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));

const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/**
 * The fingerprint of every file hosted for `dir`, by path and content: the same for two trees only
 * when each file is. The manifest is not in it, since it may change under a tag (`LAYOUT` in
 * `fetch-engine.ts`), and each build ships its own.
 */
export async function treeDigest(dir: string): Promise<string> {
  const lines: string[] = [];
  await each(hostedFiles(readManifest(dir)), 16, async ({ path }) => {
    lines.push(`${hash(await readFile(join(dir, path)))}  ${path}`);
  });
  return hash(lines.sort().join("\n"));
}

/** Work through `items`, `width` at a time. */
async function each<T>(items: readonly T[], width: number, work: (item: T) => Promise<void>) {
  const queue = items.values();
  await Promise.all(
    Array.from({ length: width }, async () => {
      for (const item of queue) await work(item);
    }),
  );
}

/**
 * Lay `dir` out in `out` (the module's comment). A file whose size is not the manifest's is a tree
 * half built, and stops it: what goes up under a tag stays there for good.
 */
export async function stage(
  dir: string,
  out: string,
): Promise<{ tag: string; files: number; bytes: number; stored: number }> {
  const manifest = readManifest(dir);
  const tag = engineTag(manifest);
  let bytes = 0;
  let stored = 0;
  const put = (group: Group, path: string, content: Uint8Array) => {
    const file = join(out, group, tag, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    stored += content.length;
  };
  const files = hostedFiles(manifest);
  await each(files, 16, async ({ path, group }) => {
    const raw = await readFile(join(dir, path));
    const size = group === "tree" ? manifest.files[path.slice("files".length)] : raw.length;
    if (raw.length !== size)
      throw new Error(`${path} is ${raw.length} bytes, and the manifest says ${size}`);
    bytes += raw.length;
    const packed = await brotli(raw);
    if (group !== "tree") put(group, path, packed);
    else if (pays(raw, packed)) put("packed", path, packed);
    else put("plain", path, raw);
  });
  put("begun", DIGEST, Buffer.from(await treeDigest(dir)));
  put("done", MANIFEST, await brotli(await readFile(join(dir, MANIFEST))));
  return { tag, files: files.length, bytes, stored };
}

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

/** Cloudflare turns away a client that does not say what it is. */
const AGENT = "ezresume-hosted-engine-check";
const TRIES = 4;

/**
 * Ask for a URL, as a page on `origin` does when one is given, and give the body as it came, still
 * compressed. A dropped connection, or a server that is busy or failing, is asked again.
 */
async function ask(url: string, origin?: string): Promise<Reply> {
  for (let left = TRIES - 1; ; left -= 1) {
    try {
      const reply = await askOnce(url, origin);
      if (left === 0 || (reply.status !== 429 && reply.status < 500)) return reply;
    } catch (error) {
      if (left === 0) throw error;
    }
    await new Promise((wake) => setTimeout(wake, 500 * (TRIES - left)));
  }
}

function askOnce(url: string, origin?: string): Promise<Reply> {
  const send = url.startsWith("https:") ? httpsRequest : httpRequest;
  const headers = {
    "user-agent": AGENT,
    "accept-encoding": "gzip, deflate, br",
    ...(origin === undefined ? {} : { origin }),
  };
  return new Promise((done, failed) => {
    const asked = send(url, { headers, timeout: 60_000 }, (response) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("error", failed);
      response.on("end", () =>
        done({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(parts),
        }),
      );
    });
    asked.on("timeout", () => asked.destroy(new Error(`${url} did not answer in a minute`)));
    asked.on("error", failed);
    asked.end();
  });
}

/** A reply's body as it was before it was compressed, at rest or, as Cloudflare does text, on the way. */
function plain({ headers, body }: Reply): Buffer {
  const encoding = headers["content-encoding"];
  if (encoding === "br") return brotliDecompressSync(body);
  return encoding === "gzip" ? gunzipSync(body) : body;
}

/** A file's URL under the tag at `address`. */
const under = (address: string, tag: string, path: string) =>
  `${address.replace(/\/?$/, "/")}${encodeURIComponent(tag)}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;

/**
 * How far `dir` has got to `address` (the module's comment). The manifest is up only when every file
 * is. A tag's files are kept for a year wherever they are read, so a tree that is not the one a tag
 * was begun with needs a tag of its own: finishing it, or building against it, would mix the two.
 */
export async function state(dir: string, address: string): Promise<"new" | "begun" | "done"> {
  const tag = engineTag(readManifest(dir));
  // Asked for under an address of its own, so that no cache answers for the bucket.
  const now = async (path: string) => {
    const reply = await ask(`${under(address, tag, path)}?now=${Date.now()}`);
    if (reply.status !== 200 && reply.status !== 404)
      throw new Error(`${address} answered ${reply.status}, so what it holds is not known`);
    return reply.status === 200 ? plain(reply).toString() : undefined;
  };
  const [digest, manifest] = [await now(DIGEST), await now(MANIFEST)];
  if (digest === undefined && manifest === undefined) return "new";
  if (digest !== (await treeDigest(dir)))
    throw new Error(
      `${tag} was uploaded from another tree than this one, and its files never change: bump LAYOUT in fetch-engine.ts, which gives this tree a tag of its own`,
    );
  return manifest === undefined ? "begun" : "done";
}

/** What is wrong with a reply for a file whose bytes are `raw`, in words, or nothing. */
async function wrongWith(reply: Reply, raw: Uint8Array, group: Group | "tree", origin: string) {
  const { status, headers, body } = reply;
  if (status !== 200) return [`answered ${status}`];
  const wrong: string[] = [];
  if (headers["access-control-allow-origin"] !== origin && !isAny(headers))
    wrong.push(`does not allow ${origin}`);
  if (headers["cache-control"] !== HOSTED_CACHE)
    wrong.push(`Cache-Control is ${headers["cache-control"] ?? "missing"}`);
  if (group !== "tree" && !String(headers["content-type"]).startsWith(GROUPS[group].type))
    wrong.push(`Content-Type is ${headers["content-type"] ?? "missing"}`);
  const encoding = headers["content-encoding"];
  if (encoding === undefined && (group !== "tree" || pays(raw, await brotli(raw))))
    wrong.push("came uncompressed");
  if (encoding !== undefined && encoding !== "br") wrong.push(`came as ${encoding}`);
  else {
    const read = encoding === "br" ? unpacked(body) : body;
    if (read === undefined || hash(read) !== hash(raw)) wrong.push("is not the file uploaded");
  }
  return wrong;
}

const isAny = (headers: Reply["headers"]) => headers["access-control-allow-origin"] === "*";
const unpacked = (body: Buffer) => {
  try {
    return brotliDecompressSync(body);
  } catch {
    return undefined;
  }
};

/** Up to `count` files of each extension in the tree, spread over it. */
export function sampleOf(manifest: EngineManifest, count: number): string[] {
  const kinds = new Map<string, string[]>();
  for (const path of Object.keys(manifest.files).sort()) {
    const paths = kinds.get(extname(path)) ?? [];
    paths.push(path);
    kinds.set(extname(path), paths);
  }
  return [...kinds.values()].flatMap((paths) =>
    paths.filter((_, at) => at % Math.ceil(paths.length / count) === 0),
  );
}

/** Check what `address` serves against `dir` (the module's comment); gives what is wrong. */
export async function check(dir: string, address: string, origin: string) {
  const manifest = readManifest(dir);
  const tag = engineTag(manifest);
  const sample = new Set(sampleOf(manifest, 6).map((path) => `files${path}`));
  const wrong: string[] = [];
  const kinds = new Map<string, { files: number; bytes: number; sent: number }>();
  let kept = 0;
  let asked = 0;
  await each(
    hostedFiles(manifest).filter(({ path, group }) => group !== "tree" || sample.has(path)),
    8,
    async ({ path, group }) => {
      const raw = await readFile(join(dir, path));
      const reply = await ask(under(address, tag, path), origin);
      for (const each of await wrongWith(reply, raw, group, origin)) wrong.push(`${path} ${each}`);
      const kind = extname(path) || "none";
      const sum = kinds.get(kind) ?? { files: 0, bytes: 0, sent: 0 };
      kinds.set(kind, {
        files: sum.files + 1,
        bytes: sum.bytes + raw.length,
        sent: sum.sent + reply.body.length,
      });
      // Asked for again, it is to come from Cloudflare's cache, which its rule is for.
      asked += 1;
      if ((await ask(under(address, tag, path), origin)).headers["cf-cache-status"] === "HIT")
        kept += 1;
    },
  );
  // Some may be kept a moment later than they are asked for again; none is the rule not working.
  if (kept === 0)
    wrong.push("nothing came from Cloudflare's cache: is its rule for this address on?");
  return { tag, wrong, kinds, asked, kept };
}

const kilobytes = (bytes: number) => (bytes / 1000).toFixed(1);

async function main([command, target, ...flags]: string[]): Promise<number> {
  if (command === "tag") {
    console.log(engineTag(readManifest(ENGINE_DIR)));
    return 0;
  }
  if (command === "state" && target !== undefined) {
    console.log(await state(ENGINE_DIR, target));
    return 0;
  }
  if (command === "stage" && target !== undefined) {
    const { tag, files, bytes, stored } = await stage(ENGINE_DIR, resolve(target));
    console.log(
      `${tag}: ${files} files, ${kilobytes(bytes)} kB, stored as ${kilobytes(stored)} kB`,
    );
    return 0;
  }
  const origin = flags[flags.indexOf("--origin") + 1];
  if (command === "check" && target !== undefined && flags.includes("--origin") && origin) {
    const { tag, wrong, kinds, asked, kept } = await check(ENGINE_DIR, target, origin);
    console.log(`\`${tag}\`: ${asked} files asked for, ${kept} from the cache the second time.\n`);
    console.log("| Kind | Files | kB | kB in transit |\n|---|---|---|---|");
    for (const [kind, { files, bytes, sent }] of [...kinds].sort((a, b) => b[1].sent - a[1].sent))
      console.log(`| ${kind} | ${files} | ${kilobytes(bytes)} | ${kilobytes(sent)} |`);
    for (const each of wrong) console.error(`::error::${each}`);
    return wrong.length === 0 ? 0 : 1;
  }
  console.error(
    "usage: hosted-engine.ts tag | state <address> | stage <folder> | check <address> --origin <origin>",
  );
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    // One line, which the workflow's page shows as the reason it stopped.
    console.error(`::error::${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
