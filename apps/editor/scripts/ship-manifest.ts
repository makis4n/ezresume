/**
 * Put the engine's manifest in a build whose engine is hosted (`VITE_ENGINE_URL`, decision 0112),
 * at the address the page reads it from (`manifestUrl`). The manifest names the tag the hosted files
 * are fetched under, so a build fetches the tree it was made with, whatever is uploaded later. A
 * build with no address set is left as it was: it has no engine to fetch.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

export function shipManifest(folder: string): Plugin {
  let hosted = false;
  return {
    name: "engine-manifest",
    apply: "build",
    configResolved(config) {
      hosted = Boolean(config.env.VITE_ENGINE_URL);
    },
    generateBundle() {
      if (!hosted) return;
      const manifest = join(folder, "manifest.json");
      if (!existsSync(manifest))
        this.error(
          `VITE_ENGINE_URL is set, but there is no ${manifest} to say which files to fetch from it: run fetch-engine first`,
        );
      this.emitFile({
        type: "asset",
        fileName: "engine/manifest.json",
        source: readFileSync(manifest),
      });
    },
  };
}
