import { afterEach, describe, expect, it, vi } from "vitest";
import { engineTag, engineUrl, fileUrl, manifestUrl } from "./urls";

const TAG = engineTag({ release: "build_wasm_0123abcd_1", layout: 2 });

describe("the engine's URLs", () => {
  it("keeps the manifest untagged, since it is what names the tag", () => {
    expect(manifestUrl()).toBe("/engine/manifest.json");
  });

  it("tags a tree with its release and layout", () => {
    expect(TAG).toBe("build_wasm_0123abcd_1-2");
  });

  it("puts the engine's own files under the tag", () => {
    expect(engineUrl(TAG, "busytex.wasm")).toBe("/engine/build_wasm_0123abcd_1-2/busytex.wasm");
  });

  it("puts TeX Live files under the tag at their path, each segment encoded", () => {
    expect(fileUrl(TAG, "/texlive/texmf-dist/tex/latex/base/article.cls")).toBe(
      "/engine/build_wasm_0123abcd_1-2/files/texlive/texmf-dist/tex/latex/base/article.cls",
    );
    expect(fileUrl(TAG, "/texmf/a b/c#d?.sty")).toBe(
      "/engine/build_wasm_0123abcd_1-2/files/texmf/a%20b/c%23d%3F.sty",
    );
  });

  it("encodes a tag that would read as a path", () => {
    expect(engineUrl("a/b", "busytex.mjs")).toBe("/engine/a%2Fb/busytex.mjs");
  });

  // The prefetch reads its paths from the browser's storage, which anything on the origin can
  // write: `/../../../api/x` would otherwise be a request for /api/x, with the user's cookies.
  it("refuses a path that would step out of the tree, or names no file", () => {
    for (const path of [
      "/../x",
      "/texmf/../../../api/account",
      "/./x",
      "//evil.example/x",
      "/texmf//x",
      "/texmf/x/",
      "https://evil.example/x",
      "texmf/x",
      "/",
      "",
    ])
      expect(() => fileUrl(TAG, path), path).toThrow("not a path in the engine's file system");
  });
});

describe("the URLs of an engine hosted elsewhere", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(["https://files.example.com/engine/", "https://files.example.com/engine"])(
    "are under the build's address, %s, with the manifest still the app's own",
    (address) => {
      vi.stubEnv("VITE_ENGINE_URL", address);
      expect(engineUrl(TAG, "busytex.mjs")).toBe(
        `https://files.example.com/engine/${TAG}/busytex.mjs`,
      );
      expect(fileUrl(TAG, "/texmf/a b.sty")).toBe(
        `https://files.example.com/engine/${TAG}/files/texmf/a%20b.sty`,
      );
      expect(manifestUrl()).toBe("/engine/manifest.json");
    },
  );

  it("are the dev server's when the address is empty, as .env.example leaves it", () => {
    vi.stubEnv("VITE_ENGINE_URL", "");
    expect(engineUrl(TAG, "busytex.mjs")).toBe(`/engine/${TAG}/busytex.mjs`);
  });
});
