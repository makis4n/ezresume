/**
 * The editor's light and dark modes (decision 0110). The mode follows the device's setting, which
 * the stylesheet reads by itself, until the person picks one; the pick is kept in this browser alone
 * and never sent. It shows as `data-mode` on the root element, which `public/mode.js` sets before
 * the first paint and this keeps from then on.
 */

import { useCallback, useEffect, useState } from "react";

export type Mode = "light" | "dark";

/** Where the pick is kept. `public/mode.js` names it too, since nothing is imported there. */
export const MODE_KEY = "resume-tools.mode";

const isMode = (value: unknown): value is Mode => value === "light" || value === "dark";

/** The mode picked, or undefined for the device's, as also when the storage cannot be read. */
export function pickedMode(): Mode | undefined {
  try {
    const kept = globalThis.localStorage.getItem(MODE_KEY);
    return isMode(kept) ? kept : undefined;
  } catch {
    return undefined;
  }
}

/** Show a mode, or the device's for undefined. */
function show(mode: Mode | undefined) {
  if (mode === undefined) delete document.documentElement.dataset.mode;
  else document.documentElement.dataset.mode = mode;
}

/**
 * The mode picked, and a way to pick another. A pick the storage refuses still shows until the page
 * is loaded again. Another tab's pick shows here too.
 */
export function useMode(): [Mode | undefined, (mode: Mode | undefined) => void] {
  const [mode, setMode] = useState(pickedMode);
  useEffect(() => show(mode), [mode]);
  useEffect(() => {
    const heard = (event: StorageEvent) => {
      // A key of null is the storage cleared.
      if (event.key === null || event.key === MODE_KEY) setMode(pickedMode());
    };
    window.addEventListener("storage", heard);
    return () => window.removeEventListener("storage", heard);
  }, []);
  const pick = useCallback((next: Mode | undefined) => {
    try {
      if (next === undefined) globalThis.localStorage.removeItem(MODE_KEY);
      else globalThis.localStorage.setItem(MODE_KEY, next);
    } catch {
      // Shown all the same; it is forgotten with the page.
    }
    setMode(next);
  }, []);
  return [mode, pick];
}
