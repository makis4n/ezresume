import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shipManifest } from "./ship-manifest";

// A page of one line, built with the plugin alone.

const MANIFEST = JSON.stringify({ release: "invented", layout: 1, files: {} });
const made: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Build the page, its engine's folder with a manifest or not, and give the build's folder. */
async function built(withManifest: boolean): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), "ship-manifest-"));
  made.push(root);
  writeFileSync(join(root, "index.html"), "<!doctype html><title>Invented</title>");
  mkdirSync(join(root, "engine-files"));
  if (withManifest) writeFileSync(join(root, "engine-files", "manifest.json"), MANIFEST);
  await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [shipManifest(join(root, "engine-files"))],
  });
  return join(root, "dist");
}

describe("a build whose engine is hosted", () => {
  it("carries the manifest, where the page reads it", async () => {
    vi.stubEnv("VITE_ENGINE_URL", "https://files.example.com/engine/");
    expect(readFileSync(join(await built(true), "engine", "manifest.json"), "utf8")).toBe(MANIFEST);
  });

  it("stops when there is no manifest to say which files are its own", async () => {
    vi.stubEnv("VITE_ENGINE_URL", "https://files.example.com/engine/");
    await expect(built(false)).rejects.toThrow("run fetch-engine first");
  });
});

it("leaves a build with no hosted engine as it was", async () => {
  vi.stubEnv("VITE_ENGINE_URL", "");
  expect(existsSync(join(await built(true), "engine"))).toBe(false);
});
