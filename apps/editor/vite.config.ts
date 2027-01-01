import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";
import { serveEngine } from "./scripts/serve-folder.ts";
import { serveLabel } from "./scripts/serve-label.ts";
import { serveSamples } from "./scripts/serve-samples.ts";
import { shipManifest } from "./scripts/ship-manifest.ts";

export default defineConfig({
  plugins: [
    react(),
    serveEngine(resolve(import.meta.dirname, ".engine")),
    // The hosted engine's manifest, one of the build's own files (decision 0112).
    shipManifest(resolve(import.meta.dirname, ".engine")),
    // The reading service's route that labels a PDF's lines (milestone 3 second pass, item 13).
    serveLabel(),
    // The upstream samples the import is measured on, at ?measure=import (decision 0045).
    serveSamples(),
  ],
  // The compile worker is a module worker, which loads the import's pipeline only when a resume is
  // imported (decision 0038), so its build is one too, split where it imports.
  worker: { format: "es" },
  // The browsers whose own `light-dark()` the look is made of (decision 0110). For older ones the
  // build would write each colour out for the root's mode alone, and the resume's page, light in
  // both modes, would take the dark one's text.
  build: {
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5"],
    // Every font and picture stays a file of its own: the hosted editor's policy takes none written
    // into the stylesheet as a `data:` address (decision 0101).
    assetsInlineLimit: 0,
    // Modules run in the order they are imported, across chunks too, so that `src/no-eval.ts` is
    // set before any schema is made.
    rolldownOptions: { output: { strictExecutionOrder: true } },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts", "worker/**/*.test.ts"],
    // The integration tests need the local Supabase stack and run on their own, through
    // `test:integration` (decision 0096), so `pnpm test` never needs Docker.
    exclude: [...configDefaults.exclude, "src/**/*.integration.test.ts"],
    // Half the cores: the engine tests each run a TeX engine, and a worker on every core made the
    // heaviest imports run eight times slower than alone, past their limits. One on CI's two.
    maxWorkers: "50%",
  },
});
