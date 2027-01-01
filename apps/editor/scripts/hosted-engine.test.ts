import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { brotliCompressSync, brotliDecompressSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  check,
  GROUPS,
  type Group,
  HOSTED_CACHE,
  sampleOf,
  stage,
  state,
  treeDigest,
} from "./hosted-engine";

// A small invented tree, laid out as the bucket holds it, and a server that answers as the bucket's
// address does, or as it would if something had gone wrong on the way.

const TAG = "invented-3";
const ORIGIN = "https://editor.example";
/** How the address compresses text on the way, as Cloudflare does by default. */
let onTheWay: "br" | "gzip" | undefined = "br";
const STYLE = "\\ProvidesPackage{invented}\n".repeat(80);
/** Bytes that no compression shortens, as a Type 1 font's are. */
const DENSE = new Uint8Array(
  Buffer.concat(Array.from({ length: 20 }, (_, i) => createHash("sha256").update(`${i}`).digest())),
);
const FILES: Record<string, string | Uint8Array> = {
  "/texmf/a+b.sty": STYLE,
  "/texmf/fonts/dense.pfb": DENSE,
  "/texmf/empty.cfg": "",
};

let dir = "";
let out = "";

const write = (path: string, content: string | Uint8Array) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
};

beforeEach(() => {
  onTheWay = "br";
  const root = mkdtempSync(join(tmpdir(), "hosted-engine-"));
  dir = join(root, "engine");
  out = join(root, "hosted");
  write("busytex.mjs", "export default () => {};\n".repeat(40));
  write("busytex.wasm", new Uint8Array(5000));
  for (const [path, content] of Object.entries(FILES)) write(`files${path}`, content);
  write(
    "manifest.json",
    JSON.stringify({
      release: "invented",
      layout: 3,
      files: Object.fromEntries(Object.entries(FILES).map(([path, { length }]) => [path, length])),
    }),
  );
});

afterEach(() => rmSync(dirname(dir), { recursive: true, force: true }));

const staged = (group: Group, path: string) => readFileSync(join(out, group, TAG, path));

describe("laying the engine out", () => {
  it("puts each file under the tag, in its headers' folder, compressed where that pays", async () => {
    const { tag, files } = await stage(dir, out);
    expect(tag).toBe(TAG);
    expect(files).toBe(5);
    expect(brotliDecompressSync(staged("packed", "files/texmf/a+b.sty")).toString()).toBe(STYLE);
    expect(new Uint8Array(staged("plain", "files/texmf/fonts/dense.pfb"))).toEqual(DENSE);
    expect(staged("plain", "files/texmf/empty.cfg")).toHaveLength(0);
    expect(brotliDecompressSync(staged("engine", "busytex.wasm"))).toHaveLength(5000);
    expect(brotliDecompressSync(staged("loader", "busytex.mjs")).toString()).toContain("export");
    // The manifest is apart from the rest, since it goes up last.
    expect(
      JSON.parse(brotliDecompressSync(staged("done", "manifest.json")).toString()).layout,
    ).toBe(3);
    expect(existsSync(join(out, "packed", TAG, "files/texmf/fonts/dense.pfb"))).toBe(false);
  });

  it("stops at a file that is not the size its manifest says, as a half-built tree's is", async () => {
    write("files/texmf/a+b.sty", "cut short");
    await expect(stage(dir, out)).rejects.toThrow("files/texmf/a+b.sty is 9 bytes");
  });
});

describe("what is served", () => {
  let server: Server | undefined;
  /** The paths whose first request is dropped. */
  const dropped = new Set<string>();
  afterEach(() => void server?.close());

  /** Serve what was staged, each reply's headers and body as `spoil` leaves them. */
  const serve = async (
    spoil: (headers: Record<string, string>, body: Buffer, path: string) => Buffer = (_, b) => b,
  ) => {
    await stage(dir, out);
    server = createServer((request, response) => {
      // As Cloudflare turns away a client that does not say what it is.
      if (request.headers["user-agent"] === undefined) return void response.writeHead(403).end();
      const { pathname } = new URL(request.url ?? "", "http://localhost");
      const path = decodeURIComponent(pathname).replace(`/engine/${TAG}/`, "");
      if (dropped.delete(path)) return void request.socket.destroy();
      const group = (Object.keys(GROUPS) as Group[]).find((each) =>
        existsSync(join(out, each, TAG, path)),
      );
      if (group === undefined) return void response.writeHead(404).end();
      const { type, encoding } = GROUPS[group];
      const headers: Record<string, string> = {
        "content-type": type,
        "cache-control": HOSTED_CACHE,
        ...(encoding === undefined ? {} : { "content-encoding": encoding }),
        ...(request.headers.origin === ORIGIN ? { "access-control-allow-origin": ORIGIN } : {}),
        "cf-cache-status": "HIT",
      };
      let body = spoil(headers, staged(group, path), path);
      // Cloudflare compresses text on the way for a client that takes it, as it does the fingerprint.
      if (type === "text/plain" && onTheWay !== undefined) {
        headers["content-encoding"] = onTheWay;
        body = onTheWay === "br" ? brotliCompressSync(body) : gzipSync(body);
      }
      response.writeHead(200, headers).end(body);
    });
    await new Promise<void>((up) => server?.listen(0, "127.0.0.1", up));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/engine`;
  };

  it("finds nothing wrong with what was laid out, and says what each kind takes", async () => {
    const { wrong, asked, kept, kinds } = await check(dir, await serve(), ORIGIN);
    expect(wrong).toEqual([]);
    expect([asked, kept]).toEqual([5, 5]);
    expect(kinds.get(".sty")?.bytes).toBe(STYLE.length);
    expect(kinds.get(".sty")?.sent).toBeLessThan(STYLE.length / 4);
  });

  it("asks again for a file whose connection was dropped", async () => {
    dropped.add("busytex.wasm").add("files/texmf/a+b.sty");
    expect((await check(dir, await serve(), ORIGIN)).wrong).toEqual([]);
    expect(dropped.size).toBe(0);
  });

  describe("as an upload finds it", () => {
    it.each(["br", "gzip", undefined] as const)(
      "is this tree's, whether its fingerprint comes as %s or as it is",
      async (encoding) => {
        onTheWay = encoding;
        expect(await state(dir, await serve())).toBe("done");
      },
    );

    it("is new, then begun, and done only once the manifest is up", async () => {
      const address = await serve();
      expect(await state(dir, address)).toBe("done");
      rmSync(join(out, "done"), { recursive: true });
      expect(await state(dir, address)).toBe("begun");
      rmSync(join(out, "begun"), { recursive: true });
      expect(await state(dir, address)).toBe("new");
    });

    it("is refused when the tag was begun with another tree, finished or not", async () => {
      const address = await serve();
      // One digit of a date, which leaves the file its size, compressed or not.
      write("files/texmf/a+b.sty", STYLE.replace("invented", "inventes"));
      await expect(state(dir, address)).rejects.toThrow("bump LAYOUT");
      rmSync(join(out, "done"), { recursive: true });
      await expect(state(dir, address)).rejects.toThrow("bump LAYOUT");
    });

    it("is not known, and so not uploaded to, when the address answers anything else", async () => {
      const address = await serve();
      server?.removeAllListeners("request");
      server?.on("request", (_, response) => void response.writeHead(403).end());
      await expect(state(dir, address)).rejects.toThrow("answered 403");
    });
  });

  it("says when a page on the origin may not read the files", async () => {
    const { wrong } = await check(dir, await serve(), "https://elsewhere.example");
    expect(wrong).toHaveLength(5);
    expect(wrong[0]).toContain("does not allow https://elsewhere.example");
  });

  it.each<[string, Parameters<typeof serve>[0], string]>([
    [
      "a file that is not the one uploaded",
      (_, body, path) => (path.endsWith(".pfb") ? Buffer.from("another file") : body),
      "files/texmf/fonts/dense.pfb is not the file uploaded",
    ],
    [
      "a compressed file whose encoding was lost",
      (headers, body, path) => {
        if (path.endsWith(".sty")) delete headers["content-encoding"];
        return body;
      },
      "files/texmf/a+b.sty came uncompressed; files/texmf/a+b.sty is not the file uploaded",
    ],
    [
      "an engine a browser would not compile as it comes",
      (headers, body, path) => {
        if (path.endsWith(".wasm")) headers["content-type"] = "application/octet-stream";
        return body;
      },
      "busytex.wasm Content-Type is application/octet-stream",
    ],
    [
      "a file no cache would keep",
      (headers, body, path) => {
        if (path.endsWith(".cfg")) headers["cache-control"] = "no-store";
        return body;
      },
      "files/texmf/empty.cfg Cache-Control is no-store",
    ],
    [
      "a TeX file sent whole, its compression undone on the way",
      (headers, body, path) => {
        if (!path.endsWith(".sty")) return body;
        delete headers["content-encoding"];
        return brotliDecompressSync(body);
      },
      "files/texmf/a+b.sty came uncompressed",
    ],
    [
      "a cache that keeps nothing",
      (headers, body) => {
        headers["cf-cache-status"] = "DYNAMIC";
        return body;
      },
      "nothing came from Cloudflare's cache: is its rule for this address on?",
    ],
  ])("says which file is wrong, and how: %s", async (_, spoil, says) => {
    expect((await check(dir, await serve(spoil), ORIGIN)).wrong.join("; ")).toBe(says);
  });
});

it("samples every kind of file in the tree, spread over it", () => {
  const files = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [`/t/${String(i).padStart(2, "0")}.tfm`, 1]),
  );
  const sample = sampleOf({ files: { ...files, "/t/one.map": 1 } } as never, 4);
  expect(sample).toEqual(["/t/00.tfm", "/t/10.tfm", "/t/20.tfm", "/t/30.tfm", "/t/one.map"]);
});

it("fingerprints the files by path and content, and not the manifest, which may change", async () => {
  const before = await treeDigest(dir);
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  write("manifest.json", JSON.stringify({ ...manifest, fontReader: "another" }));
  expect(await treeDigest(dir)).toBe(before);
  write("busytex.mjs", "export default () => 1;\n");
  expect(await treeDigest(dir)).not.toBe(before);
});
