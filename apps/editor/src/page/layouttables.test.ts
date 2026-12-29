import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Font, Glyph, Path } from "opentype.js";
import { describe, expect, it } from "vitest";
import type { EngineManifest } from "../engine/manifest";
import { ENGINE_DIR, engineAvailable } from "../engine/node";
import { applyLigKern, parseTfm } from "../tex/tfm";
import { gposOf, type KernPair, kernsOfFile, pairsOfTfm, withTable } from "./layouttables";
import { parseNativeFont } from "./native";

const cmr10 = parseTfm(
  new Uint8Array(readFileSync(new URL("../tex/fixtures/cmr10.tfm", import.meta.url))),
);
const code = (char: string) => char.charCodeAt(0);

/** A font of `count` glyphs with nothing drawn, as opentype.js writes it, with no layout tables. */
function plainFont(count: number): ArrayBuffer {
  return new Font({
    familyName: "Invented",
    styleName: "Regular",
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: Array.from(
      { length: count },
      (_, i) =>
        new Glyph({ name: i === 0 ? ".notdef" : `g${i}`, advanceWidth: 500, path: new Path() }),
    ),
  }).toArrayBuffer();
}

const withKerns = (count: number, pairs: readonly KernPair[]) =>
  new Uint8Array(withTable(plainFont(count), "GPOS", gposOf(pairs) as Uint8Array));

describe("pairsOfTfm", () => {
  const { kerns, ligatures } = pairsOfTfm(
    cmr10,
    Array.from({ length: 128 }, (_, i) => i),
  );

  it("gives each pair the kern TeX's own program sets between them", () => {
    expect(kerns.length).toBeGreaterThan(100);
    for (const { left, right, units } of kerns) {
      const { codes, kernAfter } = applyLigKern(cmr10, [left, right]);
      expect(codes).toEqual([left, right]);
      const kern = (cmr10.kerns[kernAfter[0] ?? -1] ?? 0) / 2 ** 20;
      expect(units).toBe(Math.round(kern * 1000));
    }
    const between = (a: string, b: string) =>
      kerns.find(({ left, right }) => left === code(a) && right === code(b))?.units;
    expect(between("A", "V")).toBe(-111);
    expect(between("o", "c")).toBe(28);
    expect(between("n", "n")).toBeUndefined();
  });

  it("follows a ligature that is made of another, as ffi is of ff and i", () => {
    const made = (text: string) =>
      ligatures.find(({ from }) => String.fromCharCode(...from) === text)?.code;
    // cmr10's ff, fi, fl, ffi and ffl are its codes 11 to 15, and its dashes 123 and 124.
    expect(["ff", "fi", "fl", "ffi", "ffl"].map(made)).toEqual([11, 12, 13, 14, 15]);
    expect(["--", "---"].map(made)).toEqual([123, 124]);
  });

  it("leaves out what a font without the glyphs cannot show", () => {
    const some = pairsOfTfm(cmr10, [code("f"), code("i"), code("A")]);
    expect(some.ligatures).toEqual([]);
    expect(some.kerns.every(({ right }) => [code("f"), code("i"), code("A")].includes(right))).toBe(
      true,
    );
  });
});

describe("gposOf, read back by kernsOfFile", () => {
  it("sets each pair its kern, and every other pair none", () => {
    const pairs: KernPair[] = [
      [1, 2, -80],
      [1, 3, 25],
      [4, 2, -80],
      [4, 3, 25],
      [5, 5, -1000],
    ];
    const kern = kernsOfFile(withKerns(8, pairs));
    for (let left = 0; left < 8; left++)
      for (let right = 0; right < 8; right++) {
        const wanted = pairs.find(([a, b]) => a === left && b === right)?.[2] ?? 0;
        expect(kern(left, right), `${left}, ${right}`).toBe(wanted);
      }
  });

  it("is no table for no pairs", () => {
    expect(gposOf([])).toBeUndefined();
  });

  it("is no table, rather than a broken one, for pairs past what 16-bit offsets reach", () => {
    // Every glyph kerns unlike every other, so classes save nothing.
    const pairs = Array.from({ length: 200 * 200 }, (_, i): KernPair => {
      const [left, right] = [Math.floor(i / 200) + 1, (i % 200) + 1];
      return [left, right, left * 200 + right - 20_000 || 1];
    });
    expect(gposOf(pairs)).toBeUndefined();
  });
});

describe("withTable", () => {
  it("adds the table and leaves the font's others as they were, checksums and all", () => {
    const plain = plainFont(4);
    const font = withTable(plain, "GPOS", gposOf([[1, 2, -80]]) as Uint8Array);
    const tables = (buffer: ArrayBuffer) => {
      const view = new DataView(buffer);
      return Array.from({ length: view.getUint16(4) }, (_, i) => {
        const at = 12 + i * 16;
        const [from, length] = [view.getUint32(at + 8), view.getUint32(at + 12)];
        return {
          tag: String.fromCharCode(...new Uint8Array(buffer, at, 4)),
          sum: view.getUint32(at + 4),
          bytes: [...new Uint8Array(buffer, from, length)],
          aligned: from % 4 === 0,
        };
      });
    };
    const now = tables(font);
    expect(now.every(({ aligned }) => aligned)).toBe(true);
    expect(now.map(({ tag }) => tag)).toEqual(now.map(({ tag }) => tag).sort());
    // `head` has a checksum of the whole file inside it, which its own leaves out.
    const others = (list: typeof now) => list.filter(({ tag }) => tag !== "GPOS" && tag !== "head");
    expect(others(now)).toEqual(others(tables(plain)));
    expect(now.filter(({ tag }) => tag === "GPOS")).toHaveLength(1);
  });
});

describe("kernsOfFile on a file that makes no sense", () => {
  it("sets no kern, and throws at nothing, wherever the table is cut or spoiled", () => {
    const whole = withKerns(8, [
      [1, 2, -80],
      [4, 3, 25],
    ]);
    const view = new DataView(whole.buffer);
    const tag = (at: number) => String.fromCharCode(...whole.subarray(at, at + 4));
    const record = Array.from({ length: view.getUint16(4) }, (_, i) => 12 + i * 16).find(
      (at) => tag(at) === "GPOS",
    );
    const start = view.getUint32((record ?? 0) + 8);
    const length = view.getUint32((record ?? 0) + 12);
    expect(length).toBeGreaterThan(50);
    for (let i = 0; i < length; i++) {
      const spoiled = whole.slice();
      spoiled[start + i] = 0xff;
      const kern = kernsOfFile(spoiled);
      const cut = kernsOfFile(whole.slice(0, start + i));
      for (const [left, right] of [
        [1, 2],
        [4, 3],
        [7, 7],
      ] as const) {
        expect(Number.isFinite(kern(left, right)), `spoiled at ${i}`).toBe(true);
        expect(Number.isFinite(cut(left, right)), `cut at ${i}`).toBe(true);
      }
    }
    expect(kernsOfFile(new Uint8Array(12))(1, 2)).toBe(0);
    expect(kernsOfFile(new Uint8Array())(1, 2)).toBe(0);
  });
});

describe("pairsOfTfm on a hostile font", () => {
  /** cmr10 with its program rewritten: character `left` meets `right` with `op` and `remainder`. */
  const with_ = (rules: [left: number, right: number, op: number, remainder: number][]) => {
    const ligKern = rules.map(([, next, op, remainder]) => ({ skip: 128, next, op, remainder }));
    const chars = [...cmr10.chars];
    rules.forEach(([left], i) => {
      const info = chars[left];
      if (info) chars[left] = { ...info, tag: 1, remainder: i };
    });
    return { ...cmr10, ligKern, chars };
  };

  it("joins nothing by a program that never settles, and throws at nothing", () => {
    // `=:|` keeps the right character and makes the left one again, for ever.
    const looping = with_([[code("a"), code("b"), 1, code("a")]]);
    expect(() => applyLigKern(looping, [code("a"), code("b")])).toThrow();
    expect(pairsOfTfm(looping, [code("a"), code("b")]).ligatures).toEqual([]);
  });

  it("gives up on such a program at once, rather than at each of its pairs", () => {
    const codes = Array.from({ length: 128 }, (_, i) => i);
    const rules = codes.map((left): [number, number, number, number] => [left, left, 1, left]);
    let runs = 0;
    const counted = new Proxy(with_(rules), {
      get: (font, key) => {
        if (key === "ligKern") runs++;
        return Reflect.get(font, key);
      },
    });
    pairsOfTfm(counted, codes);
    const all = runs;
    runs = 0;
    pairsOfTfm(counted, codes.slice(0, 1));
    // Reading a character's program costs one read of the table; running one that loops, thousands.
    expect(all).toBeLessThan(2 * runs + 10 * codes.length);
  });
});

// Needs `.engine/` (pnpm --filter @resume-tools/editor fetch-engine).
describe.skipIf(!engineAvailable())("the kerns and ligatures of TeX Live's own fonts", () => {
  const read = (name: string) => {
    const manifest = JSON.parse(
      readFileSync(join(ENGINE_DIR, "manifest.json"), "utf8"),
    ) as EngineManifest;
    const path = Object.keys(manifest.files).find((each) => each.endsWith(`/${name}`));
    if (path === undefined) throw new Error(`the tree has no ${name}`);
    return parseNativeFont(new Uint8Array(readFileSync(join(ENGINE_DIR, "files", path))));
  };

  it("reads kerns in a plain lookup, Roboto's, and in an extension one, Source Sans's and Lato's", () => {
    for (const name of ["Roboto-Regular.otf", "SourceSansPro-Regular.otf", "Lato-Regular.ttf"]) {
      const file = read(name);
      const kern = (pair: string) =>
        file.kernOf(file.glyphFor(pair[0] ?? "") ?? -1, file.glyphFor(pair[1] ?? "") ?? -1);
      for (const pair of ["AV", "To", "Ty"]) expect(kern(pair), `${name} ${pair}`).toBeLessThan(0);
      expect(kern("nn"), name).toBe(0);
    }
  });

  it("joins only what the default language joins, as XeTeX and the browser do", () => {
    // Latin Modern joins ij in Dutch and fk in no language of the Latin script by default.
    const file = read("lmroman10-regular.otf");
    for (const word of ["Beijing", "Kafka"]) {
      const glyphs = [...word].map((char) => file.glyphFor(char) ?? -1);
      expect(file.join(glyphs).glyphs, word).toEqual(glyphs);
    }
    const fi = [..."fi"].map((char) => file.glyphFor(char) ?? -1);
    expect(file.join(fi).glyphs).toHaveLength(1);
  });

  it("joins a run as the font does, and says which character each glyph starts at", () => {
    const file = read("Roboto-Regular.otf");
    const glyphs = [..."office"].map((char) => file.glyphFor(char) ?? -1);
    const joined = file.join(glyphs);
    expect(joined.glyphs.length).toBeLessThan(glyphs.length);
    expect(joined.glyphs).toHaveLength(joined.source.length);
    // The text the glyphs left stand for is the run's, each from where its own starts.
    const texts = joined.glyphs.map((glyph) => file.textOf(glyph) ?? "");
    expect(texts.join("")).toBe("office");
    let at = 0;
    texts.forEach((text, i) => {
      expect(joined.source[i]).toBe(at);
      at += text.length;
    });
  });
});
