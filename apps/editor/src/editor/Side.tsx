/**
 * The side panel's two tabs (decision 0110): the document's content, and its style. Both stay as
 * they are while the other shows, so that what is open or half typed in one is there on coming back;
 * and a field the panel is asked to put the caret in brings its tab first, since a hidden input
 * takes no focus.
 */

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import "./Side.css";

const TABS = ["Content", "Style"] as const;
type Tab = (typeof TABS)[number];

export function Side({
  content,
  look,
  focus,
}: {
  content: ReactNode;
  look: ReactNode;
  /** The field the content is asked to put the caret in, if it is (`PanelProps.focus`). */
  focus?: string;
}) {
  const id = useId();
  const [tab, setTab] = useState<Tab>("Content");
  // Set as the panel renders rather than in an effect, so that the input is on screen by the time
  // its own effect asks for the focus.
  const [asked, setAsked] = useState(focus);
  if (focus !== asked) {
    setAsked(focus);
    if (focus !== undefined) setTab("Content");
  }
  const tabs = useRef<HTMLDivElement>(null);
  /** The arrow keys go between the tabs, and Tab goes from the one showing into its panel. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tab === "Content" ? "Style" : "Content";
    setTab(next);
    tabs.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };
  return (
    <>
      <div ref={tabs} className="side-tabs" role="tablist" aria-label="Side panel">
        {TABS.map((each) => (
          <button
            key={each}
            type="button"
            role="tab"
            id={`${id}-${each}-tab`}
            data-tab={each}
            aria-controls={`${id}-${each}`}
            aria-selected={tab === each}
            tabIndex={tab === each ? 0 : -1}
            onClick={() => setTab(each)}
            onKeyDown={onKeyDown}
          >
            {each}
          </button>
        ))}
      </div>
      {TABS.map((each) => (
        <div
          key={each}
          role="tabpanel"
          id={`${id}-${each}`}
          aria-labelledby={`${id}-${each}-tab`}
          hidden={tab !== each}
        >
          {each === "Content" ? content : look}
        </div>
      ))}
    </>
  );
}
