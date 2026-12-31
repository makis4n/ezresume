import { describe, expect, it } from "vitest";
import { Compiler, type CompilerEvents } from "../editor/compiler";
import { newDocument } from "../editor/document";
import { engineAvailable } from "../engine/node";
import { engineManifest, importEngine, treeFonts } from "../measure/node";
import type { FontLibrary } from "../page/fonts";
import { CURATED, curated } from "./curated";
import { firstVisitFiles } from "./first-visit";

/** Every file of the tree a first visit to a template reads, in the order it first does. */
async function readOnFirstVisit(id: string): Promise<string[]> {
  const manifest = engineManifest();
  const { package: pkg, sample } = curated(id);
  const read = new Set<string>();
  const engine = await importEngine(manifest);
  const noting = <R extends { fetched: { paths: string[] } }>(result: R) => {
    for (const path of result.fetched.paths) read.add(path);
    return result;
  };
  const { dump, compile } = engine;
  engine.dump = async (...asked) => noting(await dump(...asked));
  engine.compile = async (...asked) => noting(await compile(...asked));
  const fonts: FontLibrary = treeFonts(manifest, (path) => read.add(path));
  await new Promise<void>((shown, failed) => {
    const events: CompilerEvents = {
      page: () => shown(),
      error: (message) => failed(new Error(message)),
      busy: () => {},
    };
    new Compiler(() => engine, fonts, events).open(pkg, newDocument(id, sample));
  });
  return [...read];
}

// Needs `.engine/` (pnpm --filter @resume-tools/editor fetch-engine).
describe.skipIf(!engineAvailable())("the files fetched together on a first visit", () => {
  it.each([...CURATED.keys()])(
    "are what the engine and the page read for %s, no more and no fewer",
    async (id) => {
      const read = await readOnFirstVisit(id);
      expect(read.length).toBeGreaterThan(50);
      await expect(`${JSON.stringify(read, undefined, 2)}\n`).toMatchFileSnapshot(
        `./${id}/first-visit.json`,
      );
    },
    60_000,
  );
});

it("are none for a template that is not built in, whose files no one knows", () => {
  expect(firstVisitFiles("import-0123456789ab")).toEqual([]);
});
