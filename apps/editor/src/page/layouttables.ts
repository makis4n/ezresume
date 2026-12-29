/**
 * The OpenType tables of kerns and ligatures, written for the web fonts of TeX's fonts and read from
 * XeTeX's own (decision 0111), so that a word is as wide in the overlay as on the page. A TFM
 * says both in one program, which TeX runs over a word (`applyLigKern`) and the overlay's breaker
 * runs too. A browser takes the ligatures from a `GSUB` table, which opentype.js writes, and the
 * kerns from a `GPOS` one, which it does not: `gposOf` writes it, and `withTable` puts it in the
 * font. Chrome takes no older `kern` table from a font such as these.
 */

import { applyLigKern, type LigKern, ligKernProgram, type Tfm } from "../tex/tfm";

/** A pair of glyphs, by index, and what TeX sets between them, in font units, never 0. */
export type KernPair = readonly [left: number, right: number, units: number];

/** A ligature: the codes it replaces, in order, and its own. */
export interface TfmLigature {
  from: readonly number[];
  code: number;
}

/** The most ligatures of a font's program followed; the TeX tree's fonts have at most 313. */
const MAX_LIGATURES = 4096;

/** The most characters TeX's fonts join in one glyph, as `ffi` and `---` do. */
const LONGEST = 3;

/** Whether an instruction of a TFM's program sets a kern, rather than makes a ligature. */
const isKern = (ins: LigKern) => ins.op >= 128;

/**
 * What a TFM's program does between each two of `codes`: the kerns, in thousandths of an em, and
 * the ligatures that leave one glyph of two characters or of three, each found by running the
 * program itself, so that a font's own chain, as `ffi` from `ff` and `i`, is followed as TeX
 * follows it. TeX kerns a letter with the character after it before it joins that with the next, so
 * a kern before a ligature is the one before its first character. A ligature that keeps one of its characters, which no font of the tree's templates
 * has, is left out, since `GSUB`'s ligatures replace all of theirs.
 */
export function pairsOfTfm(
  tfm: Tfm,
  codes: readonly number[],
): { kerns: { left: number; right: number; units: number }[]; ligatures: TfmLigature[] } {
  const known = new Set(codes);
  const programs = new Map(codes.map((code) => [code, ligKernProgram(tfm, code)] as const));
  const kerns: { left: number; right: number; units: number }[] = [];
  const ligatures: TfmLigature[] = [];
  let settles = true;
  const oneOf = (from: readonly number[]) => {
    if (!settles) return undefined;
    let made: number[];
    try {
      made = applyLigKern(tfm, [...from]).codes;
    } catch {
      // A program that never settles, as no real font's, joins nothing more: finding that out for
      // each of its pairs could take seconds.
      settles = false;
      return undefined;
    }
    const [code] = made;
    return made.length === 1 && code !== undefined && known.has(code) ? code : undefined;
  };
  const follow = (from: readonly number[], last: number) => {
    for (const [next, ins] of programs.get(last) ?? []) {
      if (isKern(ins) || !known.has(next) || ligatures.length >= MAX_LIGATURES) continue;
      const code = oneOf([...from, next]);
      if (code === undefined) continue;
      ligatures.push({ from: [...from, next], code });
      if (from.length + 1 < LONGEST) follow([...from, next], code);
    }
  };
  for (const left of codes) {
    for (const [right, ins] of programs.get(left) ?? []) {
      if (!isKern(ins) || !known.has(right)) continue;
      const kern = tfm.kerns[256 * (ins.op - 128) + ins.remainder] ?? 0;
      const units = Math.round((kern / 2 ** 20) * 1000);
      if (units !== 0) kerns.push({ left, right, units });
    }
    follow([left], left);
  }
  return { kerns, ligatures };
}

/** Big-endian 16-bit words, a negative one as its two's complement, as OpenType's tables are. */
function words(...values: number[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(values.length * 2);
  const view = new DataView(bytes.buffer);
  values.forEach((value, i) => view.setUint16(i * 2, value & 0xffff));
  return bytes;
}

const tagged = (tag: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(tag, (char) => char.charCodeAt(0));

function joined(...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

/** Glyphs by class, those that kern alike in one: a font's accented letters kern as its plain. */
function classesOf(rows: ReadonlyMap<number, ReadonlyMap<number, number>>): {
  of: Map<number, number>;
  count: number;
} {
  const seen = new Map<string, number>();
  const of = new Map<number, number>();
  for (const [glyph, row] of [...rows].sort(([a], [b]) => a - b)) {
    const key = [...row]
      .sort(([a], [b]) => a - b)
      .flat()
      .join();
    const known = seen.get(key) ?? seen.size;
    seen.set(key, known);
    of.set(glyph, known);
  }
  return { of, count: seen.size };
}

/** A class definition table, format 2, a range for each glyph; class 0 is for those left out. */
function classDef(classes: ReadonlyMap<number, number>): Uint8Array<ArrayBuffer> {
  const named = [...classes].filter(([, each]) => each > 0).sort(([a], [b]) => a - b);
  return words(2, named.length, ...named.flatMap(([glyph, each]) => [glyph, glyph, each]));
}

/**
 * A `GPOS` table whose one feature, `kern`, moves each pair's right glyph by what the pair says, in
 * every script: one pair adjustment by classes (lookup type 2, format 2), whose offsets stay within
 * 16 bits where a list of Lato's 20,000 pairs would not. Undefined for no pairs.
 */
export function gposOf(pairs: readonly KernPair[]): Uint8Array<ArrayBuffer> | undefined {
  if (pairs.length === 0) return undefined;
  const byLeft = new Map<number, Map<number, number>>();
  const byRight = new Map<number, Map<number, number>>();
  const note = (rows: Map<number, Map<number, number>>, a: number, b: number, units: number) => {
    const row = rows.get(a) ?? new Map<number, number>();
    rows.set(a, row.set(b, units));
  };
  for (const [left, right, units] of pairs) {
    note(byLeft, left, right, units);
    note(byRight, right, left, units);
  }
  const lefts = classesOf(byLeft);
  const rights = classesOf(byRight);
  // The coverage lists every left glyph, so its class 0 is a class of theirs; a right glyph in no
  // pair is of class 0, whose column is all zeros.
  const columns = rights.count + 1;
  const values = new Int16Array(lefts.count * columns);
  for (const [left, right, units] of pairs)
    values[(lefts.of.get(left) ?? 0) * columns + (rights.of.get(right) ?? 0) + 1] = units;
  const covered = [...byLeft.keys()].sort((a, b) => a - b);
  const coverage = words(1, covered.length, ...covered);
  const leftDef = classDef(lefts.of);
  const rightDef = classDef(new Map([...rights.of].map(([glyph, each]) => [glyph, each + 1])));
  const HEAD = 16;
  const at = HEAD + values.length * 2;
  const X_ADVANCE = 4;
  const subtable = joined(
    words(2, at, X_ADVANCE, 0, at + coverage.length, at + coverage.length + leftDef.length),
    words(lefts.count, columns),
    words(...values),
    coverage,
    leftDef,
    rightDef,
  );
  if (subtable.length > 0xffff) return undefined;
  // One script table for both tags, whose default language has the one feature.
  const script = words(4, 0, 0, 0xffff, 1, 0);
  const scripts = joined(words(2), tagged("DFLT"), words(14), tagged("latn"), words(14), script);
  const features = joined(words(1), tagged("kern"), words(8), words(0, 1, 0));
  const lookups = joined(words(1, 4), words(2, 0, 1, 8), subtable);
  const START = 10;
  return joined(
    words(1, 0, START, START + scripts.length, START + scripts.length + features.length),
    scripts,
    features,
    lookups,
  );
}

/** An OpenType font with a table added: its directory written anew, in the tags' order. */
export function withTable(font: ArrayBuffer, tag: string, table: Uint8Array): ArrayBuffer {
  const source = new Uint8Array(font);
  const view = new DataView(font);
  const RECORD = 16;
  const HEADER = 12;
  const tables: { tag: string; data: Uint8Array }[] = [];
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = HEADER + i * RECORD;
    const from = view.getUint32(at + 8);
    tables.push({
      tag: String.fromCharCode(...source.subarray(at, at + 4)),
      data: source.subarray(from, from + view.getUint32(at + 12)),
    });
  }
  tables.push({ tag, data: table });
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const padded = (length: number) => Math.ceil(length / 4) * 4;
  const start = HEADER + tables.length * RECORD;
  const out = new ArrayBuffer(tables.reduce((sum, { data }) => sum + padded(data.length), start));
  const bytes = new Uint8Array(out);
  const to = new DataView(out);
  const power = Math.floor(Math.log2(tables.length));
  bytes.set(source.subarray(0, 4));
  to.setUint16(4, tables.length);
  to.setUint16(6, 2 ** power * RECORD);
  to.setUint16(8, power);
  to.setUint16(10, (tables.length - 2 ** power) * RECORD);
  let at = start;
  tables.forEach(({ tag: name, data }, i) => {
    bytes.set(data, at);
    let sum = 0;
    for (let k = 0; k < padded(data.length); k += 4) sum = (sum + to.getUint32(at + k)) >>> 0;
    const record = HEADER + i * RECORD;
    bytes.set(tagged(name), record);
    to.setUint32(record + 4, sum);
    to.setUint32(record + 8, at);
    to.setUint32(record + 12, data.length);
    at += padded(data.length);
  });
  return out;
}

/** The most lookups of a font's `kern` features read, counted again for each that names one. */
const MAX_LOOKUPS = 4096;

/** The most subtables of a font's kerns read; the tree's fonts have at most a few dozen. */
const MAX_SUBTABLES = 4096;

/** The lookup types of `GPOS` read: a pair's adjustment, and an extension that wraps one. */
const PAIR = 2;
const EXTENSION = 9;

/** How many bytes a value record takes: two for each of the fields its format names. */
function sizeOf(format: number): number {
  let bits = 0;
  for (let rest = format; rest > 0; rest &= rest - 1) bits++;
  return bits * 2;
}

/**
 * The kern an OpenType font's `GPOS` table sets between two of its glyphs, by index, in font units,
 * as HarfBuzz sets it for XeTeX and for the browser: the `kern` feature of the Latin script's
 * default language, or else of the default script's; each of its lookups in turn, the first
 * subtable of one that has the pair deciding for it. It is read from the file's bytes as pairs are
 * asked for, since opentype.js reads no extension lookup of this table, which Source Sans Pro's and
 * Lato's kerns are in. A table that makes no sense gives 0, and so a word set without its kerns.
 */
export function kernsOfFile(bytes: Uint8Array): (left: number, right: number) => number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at);
  const tables: number[][] = [];
  try {
    const gpos = tableAt(view, "GPOS");
    if (gpos !== undefined) tables.push(...pairTablesOf(view, gpos));
  } catch {
    // Cut short or pointing past its end: no kerns.
  }
  /** Where a glyph stands in a coverage table, or -1. */
  const covered = (at: number, glyph: number) => {
    const ranges = u16(at) === 2;
    const step = ranges ? 6 : 2;
    let low = 0;
    let high = u16(at + 2) - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const entry = at + 4 + middle * step;
      const start = u16(entry);
      const end = ranges ? u16(entry + 2) : start;
      if (glyph < start) high = middle - 1;
      else if (glyph > end) low = middle + 1;
      else return ranges ? u16(entry + 4) + glyph - start : middle;
    }
    return -1;
  };
  /** A glyph's class in a class definition table; 0 for one it leaves out. */
  const classIn = (at: number, glyph: number) => {
    if (u16(at) === 1) {
      const place = glyph - u16(at + 2);
      return place >= 0 && place < u16(at + 4) ? u16(at + 6 + place * 2) : 0;
    }
    let low = 0;
    let high = u16(at + 2) - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const entry = at + 4 + middle * 6;
      if (glyph < u16(entry)) high = middle - 1;
      else if (glyph > u16(entry + 2)) low = middle + 1;
      else return u16(entry + 4);
    }
    return 0;
  };
  /** The advance a value record adds to the left glyph's, its third field where it has one. */
  const advanceIn = (at: number, format: number) =>
    format & 4 ? view.getInt16(at + sizeOf(format & 3)) : 0;
  /** What a subtable sets between the pair, or undefined where it does not have it. */
  const setBy = (at: number, left: number, right: number): number | undefined => {
    const place = covered(at + u16(at + 2), left);
    if (place < 0) return undefined;
    const [first, second] = [u16(at + 4), u16(at + 6)];
    const size = sizeOf(first) + sizeOf(second);
    if (u16(at) === 1) {
      const set = at + u16(at + 10 + place * 2);
      let low = 0;
      let high = u16(set) - 1;
      while (low <= high) {
        const middle = (low + high) >> 1;
        const entry = set + 2 + middle * (2 + size);
        const glyph = u16(entry);
        if (right < glyph) high = middle - 1;
        else if (right > glyph) low = middle + 1;
        else return advanceIn(entry + 2, first);
      }
      return undefined;
    }
    const row = classIn(at + u16(at + 8), left);
    const column = classIn(at + u16(at + 10), right);
    const columns = u16(at + 14);
    if (row >= u16(at + 12) || column >= columns) return undefined;
    return advanceIn(at + 16 + (row * columns + column) * size, first);
  };
  const known = new Map<number, number>();
  return (left, right) => {
    const key = left * 0x10000 + right;
    const had = known.get(key);
    if (had !== undefined) return had;
    let kern = 0;
    for (const lookup of tables)
      for (let i = 0; i < lookup.length; i++) {
        let set: number | undefined;
        try {
          set = setBy(lookup[i] as number, left, right);
        } catch {
          // It points past the file's end: left out from here on, rather than tried for each pair.
          lookup.splice(i--, 1);
        }
        if (set === undefined) continue;
        kern += set;
        break;
      }
    known.set(key, kern);
    return kern;
  };
}

/** Where a font's table starts, by its tag. */
function tableAt(view: DataView, tag: string): number | undefined {
  const [a = 0, b = 0, c = 0, d = 0] = tagged(tag);
  const wanted = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
  for (let i = 0; i < view.getUint16(4); i++)
    if (view.getUint32(12 + i * 16) === wanted) return view.getUint32(12 + i * 16 + 8);
  return undefined;
}

/** Where the pair subtables of each of a `GPOS` table's `kern` lookups start, by lookup. */
function pairTablesOf(view: DataView, gpos: number): number[][] {
  const u16 = (at: number) => view.getUint16(at);
  const isTag = (at: number, tag: string) =>
    tagged(tag).every((byte, i) => view.getUint8(at + i) === byte);
  const scripts = gpos + u16(gpos + 4);
  const features = gpos + u16(gpos + 6);
  const lookups = gpos + u16(gpos + 8);
  const systemOf = (tag: string) => {
    for (let i = 0; i < u16(scripts); i++) {
      const record = scripts + 2 + i * 6;
      if (!isTag(record, tag)) continue;
      const script = scripts + u16(record + 4);
      return u16(script) === 0 ? undefined : script + u16(script);
    }
    return undefined;
  };
  const system = systemOf("latn") ?? systemOf("DFLT");
  if (system === undefined) return [];
  const wanted = new Set<number>();
  const seen = new Set<number>();
  let read = MAX_LOOKUPS;
  for (let i = 0; i < u16(system + 4); i++) {
    const index = u16(system + 6 + i * 2);
    const record = features + 2 + index * 6;
    if (seen.has(index) || !isTag(record, "kern")) continue;
    seen.add(index);
    const feature = features + u16(record + 4);
    for (let k = 0; k < u16(feature + 2) && read > 0; k++, read--)
      wanted.add(u16(feature + 4 + k * 2));
  }
  let left = MAX_SUBTABLES;
  return [...wanted]
    .sort((a, b) => a - b)
    .map((index) => {
      const lookup = lookups + u16(lookups + 2 + index * 2);
      const type = u16(lookup);
      const found: number[] = [];
      for (let i = 0; i < u16(lookup + 4) && left > 0; i++, left--) {
        const at = lookup + u16(lookup + 6 + i * 2);
        if (type === PAIR) found.push(at);
        else if (type === EXTENSION && u16(at + 2) === PAIR)
          found.push(at + view.getUint32(at + 4));
      }
      return found;
    });
}
