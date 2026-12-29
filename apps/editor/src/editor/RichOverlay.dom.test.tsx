// @vitest-environment jsdom
import type { RichText } from "@resume-tools/resume-model";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bound, fastest } from "../test/timing";
import type { Command } from "./document";
import { BREAKS, type RichFrame, RichOverlay, type RichRow } from "./RichOverlay";
import { docToRuns } from "./rich";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** One row of the whole text, which is all these tests need of TeX's lines. */
const oneRow = (runs: RichText) => [
  { from: 0, to: runs.reduce((sum, run) => sum + run.text.length, 0), wordSpacingSp: 0 },
];

/**
 * A clipboard or a drag's data holding `plain` as text and `html` as HTML, which says whether
 * the HTML was ever asked for.
 */
function transfer(plain: string, html: string) {
  const data = {
    htmlRead: false,
    getData(type: string) {
      if (type === "text/html") {
        data.htmlRead = true;
        return html;
      }
      return type === "text/plain" ? plain : "";
    },
  };
  return data;
}

/**
 * A hostile page's copy: a rule the browser matches against every pasted element, and `count` of
 * them, which ProseMirror would parse and style before any handler of the editor's.
 */
const hostile = (count: number) =>
  "<style>div:has(~ div ~ div ~ p){color:red}</style>" + "<div><span>x</span></div>".repeat(count);

/** The hostile copy the tests paste and drop: 20,000 elements, 500 KB in all. */
const HOSTILE = hostile(20_000);

describe("the rich editor's paste and drop", () => {
  let host: HTMLElement;
  let root: Root;
  let commands: Command[];

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    commands = [];
    act(() =>
      root.render(
        <RichOverlay
          field="fennel-2.text"
          offset={0}
          runs={[{ text: "Led the team" }]}
          family="serif"
          looks={new Map()}
          measure={() => undefined}
          rowsFor={oneRow}
          onCommand={(command) => commands.push(command)}
          onClose={() => {}}
        />,
      ),
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  /** The editor in the host, after "Led" with the caret. */
  function editor(): Editor {
    const dom = host.querySelector(".ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
    if (!dom?.editor) throw new Error("the rich editor did not mount");
    dom.editor.commands.setTextSelection(4);
    return dom.editor;
  }

  it("pastes the text alone, never reading the HTML, however much of it there is", () => {
    const view = editor().view;
    /** A paste of "the whole" with `html` beside it, dispatched and taken. */
    const paste = (html: string) => {
      const clipboard = transfer("the whole", html);
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", { value: clipboard });
      act(() => {
        view.dom.dispatchEvent(event);
      });
      return { clipboard, event };
    };
    const { clipboard, event } = paste(HOSTILE);
    expect(clipboard.htmlRead).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    expect(docToRuns(view.state.doc)).toEqual([{ text: "Ledthe whole the team" }]);
    // The HTML is never read, so a paste, taken back each time for the next to land in the same
    // document, costs 0.9 to 1.2 times what it costs beside a tenth of it, in CPU time
    // (`fastest`); parsed, as ProseMirror parses a paste the editor leaves to it, 20 times. So
    // the paste is bound by five times the tenth's, and by 100 ms.
    const [short = 0, long = 0] = fastest(
      [hostile(2_000), HOSTILE].map((html) => () => {
        const at = view.state.selection.from;
        paste(html);
        act(() => {
          view.dispatch(view.state.tr.delete(at, at + "the whole".length));
        });
      }),
      5,
    );
    expect(long).toBeLessThan(bound(5, short));
    expect(long).toBeLessThan(100);
    expect(docToRuns(view.state.doc)).toEqual([{ text: "Ledthe whole the team" }]);
  }, 60_000);

  it("drops text from elsewhere as text alone, never reading its HTML", () => {
    const view = editor().view;
    // jsdom lays nothing out, so the place a drop lands is given.
    const at = 4;
    view.posAtCoords = () => ({ pos: at, inside: -1 });
    /** A drop of "the whole" from elsewhere with `html` beside it, dispatched and taken. */
    const drop = (html: string) => {
      const dragged = transfer("the whole", html);
      const event = new MouseEvent("drop", {
        bubbles: true,
        cancelable: true,
        clientX: 1,
        clientY: 1,
      });
      Object.defineProperty(event, "dataTransfer", { value: dragged });
      act(() => {
        view.dom.dispatchEvent(event);
      });
      return { dragged, event };
    };
    const { dragged, event } = drop(HOSTILE);
    expect(dragged.htmlRead).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    expect(docToRuns(view.state.doc)).toEqual([{ text: "Ledthe whole the team" }]);
    // As for a paste: 0.6 to 1.7 times the tenth's, whichever is timed second the slower, since
    // each drop leaves the next a little slower; and 20 times with the HTML parsed.
    const [short = 0, long = 0] = fastest(
      [hostile(2_000), HOSTILE].map((html) => () => {
        drop(html);
        act(() => {
          view.dispatch(view.state.tr.delete(at, at + "the whole".length));
        });
      }),
      5,
    );
    expect(long).toBeLessThan(bound(5, short));
    expect(long).toBeLessThan(100);
    expect(docToRuns(view.state.doc)).toEqual([{ text: "Ledthe whole the team" }]);
  }, 60_000);

  it("pastes the text during a composition too, rather than leaving it to the browser", () => {
    const view = editor().view;
    act(() => {
      view.dom.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    });
    expect(view.composing).toBe(true);
    const clipboard = transfer("the whole", "<b>the whole</b>");
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: clipboard });
    act(() => {
      view.dom.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(clipboard.htmlRead).toBe(false);
    expect(docToRuns(view.state.doc)).toEqual([{ text: "Ledthe whole the team" }]);
  });
});

describe("Enter in the rich editor", () => {
  let host: HTMLElement;
  let root: Root;
  let ends: number;
  let commands: Command[];

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    ends = 0;
    commands = [];
    act(() =>
      root.render(
        <RichOverlay
          field="fennel-2.text"
          offset={0}
          runs={[{ text: "Led the team" }]}
          family="serif"
          looks={new Map()}
          measure={() => undefined}
          rowsFor={oneRow}
          onCommand={(command) => commands.push(command)}
          onClose={() => {}}
          onEnd={() => ends++}
        />,
      ),
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  /** Press `key` in the editor with its caret at `at`, or with `from` to `at` selected. */
  function press(at: number, from = at, init: KeyboardEventInit = {}) {
    const dom = host.querySelector(".ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
    const editor = dom?.editor;
    if (editor === undefined) throw new Error("the rich editor did not mount");
    act(() => {
      editor.commands.setTextSelection({ from, to: at });
    });
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      ...init,
    });
    act(() => {
      editor.view.dom.dispatchEvent(event);
    });
    return { editor, event };
  }

  it("asks for a unit after at the field's end, and inserts nothing anywhere", () => {
    // The text's end: after its twelve characters, past the paragraph's start.
    const { editor, event } = press(13);
    expect(ends).toBe(1);
    expect(event.defaultPrevented).toBe(true);
    expect(docToRuns(editor.state.doc)).toEqual([{ text: "Led the team" }]);
    // Within the text, with text selected to the end, or with Shift: nothing, as before.
    press(5);
    press(13, 5);
    press(13, 13, { shiftKey: true });
    expect(ends).toBe(1);
    expect(docToRuns(editor.state.doc)).toEqual([{ text: "Led the team" }]);
    expect(commands).toEqual([]);
  });
});

describe("the rich editor's caret when its lines are drawn anew", () => {
  const PT = 65536;
  const frame: RichFrame = {
    left: 0,
    top: 0,
    fontPx: 10,
    lineHeightPx: 12,
    pxPerSp: 1 / PT,
    indents: [0],
    widths: [100],
    key: "",
  };
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    frame.indents = [0];
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  /** The editor on `text`, its rows as `rowsFor` breaks them, in focus with its caret at the end. */
  function open(text: string, rowsFor: (text: string) => RichRow[]): Editor {
    act(() =>
      root.render(
        <RichOverlay
          field="fennel-2.text"
          offset={text.length}
          runs={[{ text }]}
          family="serif"
          looks={new Map()}
          measure={() => frame}
          rowsFor={(runs) => rowsFor(runs.map((run) => run.text).join(""))}
          onCommand={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    const dom = host.querySelector(".ProseMirror") as (HTMLElement & { editor?: Editor }) | null;
    if (!dom?.editor) throw new Error("the rich editor did not mount");
    dom.focus();
    return dom.editor;
  }

  /** Where the browser's selection ends: the text it is in, or an element's name, and how far. */
  const focus = () => {
    const { focusNode, focusOffset } = document.getSelection() as Selection;
    return [focusNode instanceof Text ? focusNode.data : focusNode?.nodeName, focusOffset];
  };

  /** Type into the text the caret is in, as a browser does before ProseMirror reads it. */
  async function type(editor: Editor, letter: string) {
    const { focusNode, focusOffset } = document.getSelection() as Selection;
    if (!(focusNode instanceof Text)) throw new Error("the caret is in no text");
    focusNode.insertData(focusOffset, letter);
    document.getSelection()?.collapse(focusNode, focusOffset + 1);
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    return editor.state.doc.textContent;
  }

  it("keeps it in the text it was in when the line it is on gets a word spacing", async () => {
    // Chrome types at the start of a text whose node was moved from under the caret: this "now. f"
    // became "inow. f" with the next letter.
    const rows = (text: string): RichRow[] => [
      { from: 0, to: 10, wordSpacingSp: 0 },
      { from: 10, to: text.length, wordSpacingSp: text.endsWith("now. ") ? 0 : PT },
    ];
    const editor = open("It is done now. ", rows);
    act(() => {
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    });
    expect(await type(editor, "f")).toBe("It is done now. f");
    expect(host.querySelectorAll("[style*='word-spacing']")).toHaveLength(1);
    expect(focus()).toEqual([" now. f", 7]);
    expect(await type(editor, "i")).toBe("It is done now. fi");
  });

  it("keeps both ends of a selection in the text when a new page draws the lines anew", () => {
    // From the first line to the end of the second, whose text moves and whose break is drawn anew,
    // as a page that indents it does: ProseMirror takes the place beside the text for its end.
    let spacing = 0;
    const text = "It is done now.";
    const editor = open(text, () => [
      { from: 0, to: 6, wordSpacingSp: 0 },
      { from: 6, to: text.length, wordSpacingSp: spacing },
    ]);
    act(() => {
      const { doc } = editor.state;
      const selection = TextSelection.create(doc, 4, doc.content.size - 1);
      editor.view.dispatch(editor.state.tr.setSelection(selection));
    });
    spacing = PT;
    frame.indents = [0, 20];
    act(() => {
      editor.view.dispatch(editor.state.tr.setMeta(BREAKS, true));
    });
    const { anchorNode, anchorOffset } = document.getSelection() as Selection;
    expect([(anchorNode as Text).data, anchorOffset]).toEqual(["It is ", 3]);
    expect(focus()).toEqual(["done now.", 9]);
  });
});
