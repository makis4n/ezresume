import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The colours of decision 0110, read from the stylesheet itself: each pair that carries text or an
// outline keeps its contrast in both modes, and no component has a colour of its own.

const SRC = resolve(import.meta.dirname, "..");
const css = readFileSync(join(import.meta.dirname, "look.css"), "utf8");

/** Each colour's name, with its value in light and in dark. */
const COLOURS = new Map(
  [
    ...css.matchAll(
      /--([\w-]+): (?:light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)|(#[0-9a-f]{6}));/g,
    ),
  ].map(([, name, light, dark, both]) => [name, [light ?? both, dark ?? both]] as const),
);

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The contrast of two of the colours, by name, in a mode: 0 for light, 1 for dark. */
const contrast = (one: string, other: string, mode: 0 | 1) => {
  const [a, b] = [one, other].map((name) => {
    const value = COLOURS.get(name)?.[mode];
    if (value === undefined) throw new Error(`no colour ${name}`);
    return luminance(value);
  }) as [number, number];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

const GROUNDS = ["ground", "desk", "surface", "field", "hover", "track", "chosen"];

describe.each([
  ["light", 0],
  ["dark", 1],
] as const)("the colours in %s", (_, mode) => {
  it.each(["text", "muted", "accent", "danger", "warning"])("reads %s on every ground", (name) => {
    for (const ground of GROUNDS)
      expect(contrast(name, ground, mode), `on ${ground}`).toBeGreaterThanOrEqual(4.5);
  });

  it("reads the main button's text", () => {
    expect(contrast("on-button", "button", mode)).toBeGreaterThanOrEqual(4.5);
  });

  it("reads the field being edited, whose outline shows on the page", () => {
    expect(contrast("ink", "editing", mode)).toBeGreaterThanOrEqual(4.5);
    expect(contrast("editing-edge", "paper", mode)).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ["edge", ["ground", "surface", "field"]],
    ["focus", ["ground", "surface", "field"]],
    ["button", ["ground", "surface"]],
  ])("shows %s where it is drawn", (name, grounds) => {
    for (const ground of grounds)
      expect(contrast(name, ground, mode), `on ${ground}`).toBeGreaterThanOrEqual(3);
  });
});

describe("the components", () => {
  it("write no colour of their own, but for the resume's own accent colours", () => {
    const files = ["account", "editor", "look", "page"].flatMap((folder) =>
      readdirSync(join(SRC, folder))
        .filter((name) => /\.(tsx|css)$/.test(name) && !name.includes(".test."))
        .map((name) => `${folder}/${name}`),
    );
    expect(files).toContain("editor/DocumentList.css");
    for (const file of files) {
      if (file === "look/look.css") continue;
      const lines = readFileSync(join(SRC, file), "utf8")
        .split("\n")
        // The resume's accent colours are its own, whatever the editor looks like.
        .filter((line) => !/^\s*\{ colour: "#[0-9A-F]{6}", name: /.test(line))
        .filter((line) => /#[0-9a-f]{3,8}\b(?!-)|\brgba?\(|\b(white|black)"/i.test(line));
      expect(lines, file).toEqual([]);
    }
  });
});
