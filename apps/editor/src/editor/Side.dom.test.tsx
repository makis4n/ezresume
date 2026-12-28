// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { curated } from "../templates/curated";
import { newDocument } from "./document";
import { Panel } from "./Panel";
import { Side } from "./Side";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("the side panel's tabs", () => {
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const tab = (name: string) => {
    const found = host.querySelector<HTMLButtonElement>(`[role="tab"][data-tab="${name}"]`);
    if (found === null) throw new Error(`no tab ${name}`);
    return found;
  };
  /** The panel on screen, by the tab that names it. */
  const showing = () =>
    [...host.querySelectorAll<HTMLElement>('[role="tabpanel"]')]
      .filter((panel) => !panel.hidden)
      .map(
        (panel) =>
          document.getElementById(panel.getAttribute("aria-labelledby") ?? "")?.textContent,
      );

  it("shows the content first, and keeps what is typed in one while the other shows", () => {
    act(() => root.render(<Side content={<input aria-label="Typed" />} look={<p>Look</p>} />));
    expect(showing()).toEqual(["Content"]);
    const input = host.querySelector("input");
    if (input === null) throw new Error("no input");
    input.value = "half typed";
    act(() => tab("Style").click());
    expect(showing()).toEqual(["Style"]);
    expect(tab("Style").getAttribute("aria-selected")).toBe("true");
    act(() => tab("Content").click());
    expect(host.querySelector("input")).toBe(input);
    expect(input.value).toBe("half typed");
  });

  it("goes between the tabs with the arrow keys, the focus with them", () => {
    act(() => root.render(<Side content={<p>Content</p>} look={<p>Look</p>} />));
    tab("Content").focus();
    const press = (key: string) =>
      act(
        () =>
          void document.activeElement?.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true }),
          ),
      );
    press("ArrowRight");
    expect(showing()).toEqual(["Style"]);
    expect(document.activeElement).toBe(tab("Style"));
    // One of the two is in the page's own order, so that Tab goes on into what shows.
    expect([tab("Content").tabIndex, tab("Style").tabIndex]).toEqual([-1, 0]);
    press("ArrowLeft");
    expect(showing()).toEqual(["Content"]);
  });

  it("brings the content back when a field in it is asked to take the caret", () => {
    // An empty contact field has an input in the panel, as the page has nothing of it to click.
    const sample = newDocument("jake", curated("jake").sample);
    const section = sample.resume.sections[0];
    if (section === undefined) throw new Error("no section");
    const field = `${section.id}.title`;
    const emptied = structuredClone(sample) as typeof sample;
    for (const each of emptied.resume.sections)
      if (each.id === section.id && "title" in each) each.title = "";
    const side = (focus?: string) => (
      <Side
        {...(focus === undefined ? {} : { focus })}
        content={
          <Panel
            document={emptied}
            onCommand={() => {}}
            onSeal={() => {}}
            {...(focus === undefined ? {} : { focus })}
          />
        }
        look={<p>Look</p>}
      />
    );
    act(() => root.render(side()));
    act(() => tab("Style").click());
    act(() => root.render(side(field)));
    expect(showing()).toEqual(["Content"]);
    expect(document.activeElement?.tagName).toBe("INPUT");
    // The person can go back to the style while the field asked for is the same.
    act(() => tab("Style").click());
    expect(showing()).toEqual(["Style"]);
  });
});
