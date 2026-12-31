/**
 * The side panel's tabs (decision 0110): in the editor, the document's content and its style; in a
 * PDF's review, the PDF and what was read of it. Each stays as it is while another shows, so that
 * what is open or half typed in one is there on coming back; and a field the panel is asked to put
 * the caret in brings its tab first, since a hidden input takes no focus.
 */

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import "./Side.css";

/** Two or more panels, one shown at a time, under a tab each, named by `name`. */
export function Tabs({
  label,
  tabs,
  chosen,
  onChoose,
}: {
  label: string;
  tabs: readonly { name: string; content: ReactNode }[];
  chosen: string;
  onChoose(name: string): void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  /** The arrow keys go between the tabs, and Tab goes from the one showing into its panel. */
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const at = tabs.findIndex((each) => each.name === chosen);
    const next = (at + step + tabs.length) % tabs.length;
    onChoose(tabs[next]?.name ?? chosen);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <>
      <div ref={list} className="side-tabs" role="tablist" aria-label={label}>
        {tabs.map(({ name }, at) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`${id}-${at}-tab`}
            data-tab={name}
            aria-controls={`${id}-${at}`}
            aria-selected={chosen === name}
            tabIndex={chosen === name ? 0 : -1}
            onClick={() => onChoose(name)}
            onKeyDown={onKeyDown}
          >
            {name}
          </button>
        ))}
      </div>
      {tabs.map(({ name, content }, at) => (
        <div
          key={name}
          role="tabpanel"
          id={`${id}-${at}`}
          aria-labelledby={`${id}-${at}-tab`}
          hidden={chosen !== name}
        >
          {content}
        </div>
      ))}
    </>
  );
}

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
  const [tab, setTab] = useState("Content");
  // Set as the panel renders rather than in an effect, so that the input is on screen by the time
  // its own effect asks for the focus.
  const [asked, setAsked] = useState(focus);
  if (focus !== asked) {
    setAsked(focus);
    if (focus !== undefined) setTab("Content");
  }
  return (
    <Tabs
      label="Side panel"
      tabs={[
        { name: "Content", content },
        { name: "Style", content: look },
      ]}
      chosen={tab}
      onChoose={setTab}
    />
  );
}
