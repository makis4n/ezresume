// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModeSwitch } from "./ModeSwitch";
import { MODE_KEY } from "./mode";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const html = document.documentElement;

/** What a load of the page does before anything is drawn: `public/mode.js`, as it is served. */
const firstPaint = () => {
  delete html.dataset.mode;
  const script = readFileSync(resolve(import.meta.dirname, "../../public/mode.js"), "utf8");
  new Function(script)();
};

describe("light and dark", () => {
  let host: HTMLElement;
  let root: Root;

  const open = () => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<ModeSwitch />));
  };
  const close = () => {
    act(() => root.unmount());
    host.remove();
  };
  const choice = (name: string) => {
    const found = host.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
    if (found === null) throw new Error(`no choice ${name}`);
    return found;
  };
  const pressed = () =>
    [...host.querySelectorAll('button[aria-pressed="true"]')].map((each) =>
      each.getAttribute("aria-label"),
    );

  beforeEach(() => {
    localStorage.clear();
    delete html.dataset.mode;
    open();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    close();
  });

  it("follows the device until a mode is picked", () => {
    expect(html.dataset.mode).toBeUndefined();
    expect(pressed()).toEqual(["Same as this device"]);
  });

  it("keeps the mode picked over a reload, shown before the first paint", () => {
    act(() => choice("Dark").click());
    expect(html.dataset.mode).toBe("dark");
    expect(pressed()).toEqual(["Dark"]);
    close();
    firstPaint();
    expect(html.dataset.mode).toBe("dark");
    open();
    expect(html.dataset.mode).toBe("dark");
    expect(pressed()).toEqual(["Dark"]);
  });

  it("goes back to the device's mode, and keeps nothing", () => {
    act(() => choice("Light").click());
    act(() => choice("Same as this device").click());
    expect(html.dataset.mode).toBeUndefined();
    expect(localStorage.getItem(MODE_KEY)).toBeNull();
    firstPaint();
    expect(html.dataset.mode).toBeUndefined();
  });

  it("follows a pick made in another tab", () => {
    localStorage.setItem(MODE_KEY, "light");
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: MODE_KEY })));
    expect(html.dataset.mode).toBe("light");
    expect(pressed()).toEqual(["Light"]);
  });

  it("shows a pick the storage refuses, and takes a kept value it does not know as none", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    act(() => choice("Dark").click());
    expect(html.dataset.mode).toBe("dark");
    vi.restoreAllMocks();
    localStorage.setItem(MODE_KEY, "sepia");
    firstPaint();
    expect(html.dataset.mode).toBeUndefined();
  });
});
