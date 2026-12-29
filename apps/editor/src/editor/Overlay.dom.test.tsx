// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { RichText } from "@resume-tools/resume-model";
import type { Editor } from "@tiptap/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DrawnPage, FieldLayout } from "../page/draw";
import type { PageFont } from "../page/fonts";
import { curated } from "../templates/curated";
import type { Fold } from "../tex/fields";
import { glyphOf, glyphText } from "../tex/glyphs";
import { parseTfm } from "../tex/tfm";
import { parseType1 } from "../tex/type1";
import type { Shown } from "./compiler";
import { apply, type Command, type Document, fieldsOf, newDocument } from "./document";
import { Overlay } from "./Overlay";
import { BREAKS } from "./RichOverlay";
import { docToRuns } from "./rich";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fixture = (name: string) =>
  new Uint8Array(readFileSync(resolve(import.meta.dirname, "../tex/fixtures", name)));

/** A page font of the fixtures' metrics `tfm`, drawn with cmr10's outlines, named `name`. */
function fontOf(name: string, tfm: string): PageFont {
  const outlines = parseType1(fixture("cmr10.pfb"));
  return {
    kind: "tex",
    name,
    tfm: parseTfm(fixture(`${tfm}.tfm`)),
    outlines,
    text: (code) =>
      glyphOf(outlines, code) === undefined ? undefined : glyphText(outlines.encoding[code] ?? ""),
  };
}

const ID = "fennel-2.text";

/** The paragraph special of a bullet in Jake's `\resumeItem`, as `\rt@par` writes it. */
const SPECIAL =
  `rt:p:${ID}:hsize=542.02501pt;leftskip=0.0pt;rightskip=0.0pt plus 1.0fil;` +
  "parfillskip=0.0pt plus 1.0fil;pretolerance=100;tolerance=200;emergencystretch=0.0pt;" +
  "hangindent=0.0pt;hangafter=1;parshape=1;inner=0;shape=34.93008pt,507.09492pt;" +
  "spaceskip=0.0pt;xspaceskip=0.0pt;periodsf=3000";

/**
 * A page that sets the field's text of `document` in `font`, every glyph of it, in the case the
 * page folds it to when `folded` is given.
 */
function shownIn(font: PageFont, document: Document, folded?: Fold, id = ID): Shown {
  const field = fieldsOf(document.resume).get(id);
  const held = field?.kind === "rich" || field?.kind === "text" ? field.get(document.resume) : [];
  const text = typeof held === "string" ? held : (held ?? []).map((run) => run.text).join("");
  const layout: FieldLayout = {
    paragraph: SPECIAL.replace(ID, id),
    fonts: [{ font, size: 10, glyphs: text.length, letters: text.length }],
    font,
    size: 10,
    x: 72,
    y: 100,
    end: 72,
    secondLine: undefined,
    baseline: [72],
    ...(folded === undefined ? {} : { folded }),
  };
  const page: DrawnPage = {
    svg: "",
    size: { width: 612, height: 792 },
    fields: new Map([[id, { id, glyphs: [], layout }]]),
    locked: new Map(),
    glyphs: [...text].map((_, offset) => ({
      ...{ x: 72 + 5 * offset, y: 100, left: 0, top: 0, right: 0, bottom: 0 },
      ...{ font: font.name, size: 10, field: id, offset },
    })),
    pageCount: 1,
    unmatched: 0,
    missingFonts: new Map(),
  };
  const body = { latex: "", texts: new Map(), dropped: [], surplus: [] };
  return { page, pages: [page], body, document, ms: 0 };
}

/** The runs a document holds for the field. */
function runsIn(document: Document): RichText {
  const field = fieldsOf(document.resume).get(ID);
  return field?.kind === "rich" ? field.get(document.resume) : [];
}

describe("a rich field open in its editor", () => {
  const roman = fontOf("cmr10", "cmr10");
  // A page whose letter font the field has not had yet, as when most of it is made bold.
  const bold = fontOf("cmbx10", "cmbx10");
  let host: HTMLElement;
  let root: Root;
  let commands: Command[];
  let closed: number;
  let document0: Document;

  beforeAll(() => {
    // jsdom loads no fonts; the web fonts register at once, as a browser's would once built.
    Object.assign(globalThis, {
      FontFace: class {
        load() {
          return Promise.resolve(this);
        }
      },
    });
    Object.defineProperty(window.document, "fonts", { value: { add: () => {} } });
  });

  beforeEach(() => {
    host = window.document.createElement("div");
    window.document.body.append(host);
    root = createRoot(host);
    commands = [];
    closed = 0;
    document0 = newDocument("jake", curated("jake").sample);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  function show(document: Document, shown: Shown, field = ID, offset = 4, page = host) {
    act(() =>
      root.render(
        <Overlay
          field={field}
          offset={offset}
          document={document}
          shown={shown}
          page={page}
          onCommand={(command) => commands.push(command)}
          onClose={() => closed++}
        />,
      ),
    );
  }

  /** A page with an SVG at a pixel a point, which plain rows are placed by: jsdom lays none out. */
  function laidOut(): HTMLElement {
    const page = window.document.createElement("div");
    const svg = window.document.createElementNS("http://www.w3.org/2000/svg", "svg");
    Object.assign(svg, { getScreenCTM: () => ({ a: 1 }) });
    page.append(svg);
    vi.stubGlobal(
      "DOMPoint",
      class {
        constructor(
          readonly x: number,
          readonly y: number,
        ) {}
        matrixTransform() {
          return this;
        }
      },
    );
    return page;
  }

  /** The editor's element, once its web font has registered and it has mounted. */
  async function mounted(): Promise<HTMLElement & { editor: Editor }> {
    for (let tries = 0; tries < 50; tries++) {
      const dom = host.querySelector(".ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
      if (dom?.editor) return dom as HTMLElement & { editor: Editor };
      await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    }
    throw new Error("the rich editor did not mount");
  }

  /** Type `text` at the end of the field, as a keystroke's transaction does. */
  function type(editor: Editor, text: string) {
    act(() => {
      editor.view.dispatch(editor.state.tr.insertText(text, editor.state.doc.content.size - 1));
    });
  }

  it("keeps a plain field's caret and text across a space set apart from its row's others", async () => {
    // After a sentence TeX sets a wider space (decision 0111), an element of its own in the row.
    const id = "fennel.title";
    const text = "Shipped it. Then led it.";
    const edited = apply(document0, { type: "text", field: id, text });
    const page = laidOut();
    show(edited, shownIn(roman, edited, undefined, id), id, 14, page);
    for (let tries = 0; tries < 50 && !host.querySelector(".overlay span"); tries++)
      await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    const box = host.querySelector(".overlay") as HTMLElement;
    const apart = [...box.querySelectorAll("span")];
    expect(apart.map((each) => each.textContent)).toEqual([" "]);
    expect(Number.parseFloat(apart[0]?.style.wordSpacing ?? "")).toBeGreaterThan(0);
    expect(box.textContent).toBe(text);
    // The caret is where the click landed, past the space, in the text after it.
    const selection = window.document.getSelection() as Selection;
    const caret = () => {
      const before = window.document.createRange();
      before.setStart(box, 0);
      before.setEnd(selection.focusNode as Node, selection.focusOffset);
      return before.toString().length;
    };
    expect(caret()).toBe(14);
    // What the browser types into any of the row's parts comes back whole, the caret after it.
    const last = box.querySelector("span")?.nextSibling as Text;
    last.insertData(0, "x");
    selection.collapse(last, 1);
    act(() => {
      box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    });
    expect(commands.at(-1)).toEqual({ type: "text", field: id, text: "Shipped it. xThen led it." });
    expect(box.textContent).toBe("Shipped it. xThen led it.");
    expect(caret()).toBe(13);
  });

  it("keeps what is selected in a plain field when a page brings it another font", async () => {
    // The first € of a field brings TS1, and with it a new stack of families for the rows.
    const id = "fennel.title";
    const text = "Raised 5 pounds a day.";
    const edited = apply(document0, { type: "text", field: id, text });
    const page = laidOut();
    show(edited, shownIn(roman, edited, undefined, id), id, 3, page);
    for (let tries = 0; tries < 50 && !host.querySelector(".overlay")?.textContent; tries++)
      await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    const box = host.querySelector(".overlay") as HTMLElement;
    const line = box.firstChild?.firstChild as Text;
    const selection = window.document.getSelection() as Selection;
    selection.setBaseAndExtent(line, 15, line, 9);
    expect(selection.toString()).toBe("pounds");
    const next = shownIn(roman, edited, undefined, id);
    next.page.fields
      .get(id)
      ?.layout?.fonts.push({ font: fontOf("ts1-lmr10", "cmr10"), size: 10, glyphs: 1, letters: 0 });
    show(edited, next, id, 3, page);
    expect(box.style.fontFamily).toContain("rt-ts1-lmr10");
    expect(box.firstChild?.firstChild).not.toBe(line);
    expect(selection.toString()).toBe("pounds");
    expect([selection.anchorOffset, selection.focusOffset]).toEqual([15, 9]);
  });

  it("keeps its editor and its text when a page brings a letter font it has not had", async () => {
    show(document0, shownIn(roman, document0));
    const dom = await mounted();
    const { editor } = dom;
    type(editor, " Twice.");
    act(() => {
      editor.chain().selectAll().toggleBold().run();
    });
    // The app applies each command, and the page it compiles sets most of the field in bold.
    const edited = commands.reduce(apply, document0);
    show(edited, shownIn(bold, edited));
    expect(host.querySelector(".ProseMirror")).toBe(dom);
    const typed = [
      {
        text: "Led the migration of three services to a shared queue, which halved on-call pages. Twice.",
        bold: true,
      },
    ];
    expect(docToRuns(editor.state.doc)).toEqual(typed);
    type(editor, "!");
    expect(commands.at(-1)).toEqual({
      type: "rich",
      field: ID,
      runs: [{ ...typed[0], text: `${typed[0]?.text}!` }],
    });
    expect(closed).toBe(0);
  });

  it("draws what the letter font lacks in the field's other fonts, before the browser's serif", async () => {
    const shown = shownIn(roman, document0);
    const layout = shown.page.fields.get(ID)?.layout as FieldLayout;
    layout.fonts.push({ font: fontOf("ts1-lmr10", "cmr10"), size: 10, glyphs: 1, letters: 0 });
    show(document0, shown);
    await mounted();
    // As the page takes € from TS1 (decision 0111).
    expect(host.querySelector("style")?.textContent).toContain(
      'font-family: "rt-cmr10", "rt-ts1-lmr10", serif;',
    );
  });

  it("shows a field the page sets in capitals in capitals, measured so, and keeps its runs' case", async () => {
    show(document0, shownIn(roman, document0));
    const { editor } = await mounted();
    const style = () => host.querySelector("style")?.textContent ?? "";
    const spacing = () => BREAKS.getState(editor.state)?.rows[0]?.wordSpacingSp;
    expect(style()).toContain(".ProseMirror { text-transform: none; }");
    expect(spacing()).toBe(0);
    // A page that sets the field through \MakeUppercase, as the class's next compile may.
    show(document0, shownIn(roman, document0, "upper"));
    expect(style()).toContain(".ProseMirror { text-transform: uppercase; }");
    // In capitals the bullet is wider, so TeX shrinks its line's spaces to fit it, as the rows do.
    expect(BREAKS.getState(editor.state)?.rows).toHaveLength(1);
    expect(spacing()).toBeLessThan(0);
    // One whose glyphs are of both cases, as a class that capitalises each word's first letter sets
    // them, is shown and measured as typed; and then the capitals again.
    show(document0, shownIn(roman, document0, "mixed"));
    expect(style()).toContain(".ProseMirror { text-transform: none; }");
    expect(spacing()).toBe(0);
    show(document0, shownIn(roman, document0, "upper"));
    expect(spacing()).toBeLessThan(0);
    // The runs keep their own case, and so does what the user types.
    expect(docToRuns(editor.state.doc)).toEqual(runsIn(document0));
    type(editor, " Twice.");
    const sent = commands.at(-1);
    expect(sent?.type === "rich" && sent.runs.at(-1)?.text.endsWith("pages. Twice.")).toBe(true);
    expect(closed).toBe(0);
  });

  it("opens on the field's runs as the document holds them, not as they were when clicked", async () => {
    show(document0, shownIn(roman, document0));
    // Before the editor mounts, the side panel sets the field's text.
    const changed = apply(document0, {
      type: "rich",
      field: ID,
      runs: [{ text: "Led the move to a shared queue.", italic: true }],
    });
    show(changed, shownIn(roman, document0));
    const { editor } = await mounted();
    expect(docToRuns(editor.state.doc)).toEqual(runsIn(changed));
  });

  it("closes, rather than write over it, when the field changed under it", async () => {
    show(document0, shownIn(roman, document0));
    const { editor } = await mounted();
    type(editor, " Twice.");
    const edited = commands.reduce(apply, document0);
    show(edited, shownIn(roman, edited));
    type(editor, " Thrice.");
    const again = commands.reduce(apply, document0);
    show(again, shownIn(roman, again));
    expect(closed).toBe(0);
    // Something else sets the field's text, and the next keystroke must not undo it.
    const underneath = apply(again, {
      type: "rich",
      field: ID,
      runs: [{ text: "Rewritten in the panel." }],
    });
    show(underneath, shownIn(roman, again));
    const sent = commands.length;
    type(editor, "!");
    expect(commands).toHaveLength(sent);
    expect(closed).toBeGreaterThan(0);
  });
});

describe("the date picker", () => {
  const PICKED = "fennel.dates";
  let host: HTMLElement;
  let root: Root;
  const kept = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getScreenCTM");

  beforeEach(() => {
    host = window.document.createElement("div");
    window.document.body.append(host);
    root = createRoot(host);
    // The page draws one pixel a point, from the window's corner.
    Object.defineProperty(SVGElement.prototype, "getScreenCTM", {
      value: () => ({ a: 1 }),
      configurable: true,
    });
    Object.assign(globalThis, {
      DOMPoint: class {
        constructor(
          readonly x: number,
          readonly y: number,
        ) {}
        matrixTransform() {
          return this;
        }
      },
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    if (kept) Object.defineProperty(SVGElement.prototype, "getScreenCTM", kept);
    else delete (SVGElement.prototype as { getScreenCTM?: unknown }).getScreenCTM;
    delete (globalThis as { DOMPoint?: unknown }).DOMPoint;
  });

  it("takes the focus only once it is placed, and ends within the page", () => {
    // Until it is placed it stands under the page, where Chrome scrolls to it as it takes the focus.
    const document0 = newDocument("jake", curated("jake").sample);
    const shown = shownIn(fontOf("cmr10", "cmr10"), document0);
    const layout = shown.page.fields.get(ID)?.layout;
    if (layout === undefined) throw new Error("no layout");
    const fields = new Map([
      [PICKED, { id: PICKED, glyphs: [], layout: { ...layout, x: 500, y: 100 } }],
    ]);
    const page = { ...shown.page, fields };
    // A page 600 wide and a picker 300 wide, which jsdom lays out for neither.
    const sheet = window.document.createElement("div");
    sheet.innerHTML = '<div class="page" data-page="0"><svg></svg></div>';
    host.before(sheet);
    Object.defineProperty(sheet, "clientWidth", { value: 600 });
    const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { value: 300, configurable: true });
    const focused: string[] = [];
    const watch = (event: FocusEvent) =>
      focused.push(
        (event.target as HTMLElement).closest<HTMLElement>(".date-picker")?.style.left ?? "",
      );
    window.document.addEventListener("focusin", watch);
    try {
      act(() =>
        root.render(
          <Overlay
            field={PICKED}
            offset={0}
            document={document0}
            shown={{ ...shown, page, pages: [page] }}
            page={sheet}
            onCommand={() => {}}
            onClose={() => {}}
          />,
        ),
      );
      // Under the dates it would run from 500 to 800: it starts at 300, to end at the page's edge.
      expect(focused).toEqual(["300px"]);
      expect((window.document.activeElement as HTMLInputElement).type).toBe("month");
    } finally {
      window.document.removeEventListener("focusin", watch);
      if (width) Object.defineProperty(HTMLElement.prototype, "offsetWidth", width);
      sheet.remove();
    }
  });
});
