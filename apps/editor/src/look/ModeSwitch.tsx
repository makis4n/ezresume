/** The header's switch between light, dark and the device's own mode (decision 0110). */

import type { ReactNode } from "react";
import { type Mode, useMode } from "./mode";

const ICON = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

/** Each choice: its mode, none being the device's, what it is called, and its icon's lines. */
const CHOICES: { mode: Mode | undefined; name: string; lines: ReactNode }[] = [
  {
    mode: "light",
    name: "Light",
    lines: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
      </>
    ),
  },
  { mode: "dark", name: "Dark", lines: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" /> },
  {
    mode: undefined,
    name: "Same as this device",
    lines: (
      <>
        <rect x="3" y="5" width="18" height="12" rx="2" />
        <path d="M9 21h6M12 17v4" />
      </>
    ),
  },
];

export function ModeSwitch() {
  const [picked, pick] = useMode();
  return (
    <fieldset className="modes" aria-label="Light or dark">
      {CHOICES.map(({ mode, name, lines }) => (
        <button
          key={name}
          type="button"
          title={name}
          aria-label={name}
          aria-pressed={picked === mode}
          onClick={() => pick(mode)}
        >
          <svg {...ICON}>{lines}</svg>
        </button>
      ))}
    </fieldset>
  );
}
