/**
 * The files of the engine's tree that each built-in template reads on a first visit, so that they are
 * fetched together while the engine loads rather than one at a time as TeX asks for them (decision
 * 0113): what the dump of its format and the compile of its sample read, and the fonts its page is
 * drawn with. A document with other content or other choices may read a few more, one at a time.
 *
 * Each list is what `first-visit.test.ts` saw the engine read, written by it, and the test fails when
 * a template or the engine has changed what is read. To write the lists again:
 *
 *   pnpm --filter @resume-tools/editor exec vitest run src/templates/first-visit.test.ts -u
 */

import altacv from "./altacv/first-visit.json";
import awesome from "./awesome-cv/first-visit.json";
import jake from "./jake/first-visit.json";

const FILES: ReadonlyMap<string, readonly string[]> = new Map([
  ["jake", jake],
  ["altacv", altacv],
  ["awesome-cv", awesome],
]);

/** The files to fetch for a template never opened in this browser, or none for one not built in. */
export const firstVisitFiles = (template: string): readonly string[] => FILES.get(template) ?? [];
