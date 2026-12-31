/**
 * Where an import has got to, and its Cancel: on the documents screen while it runs, and over the
 * page of a document opened before its import's checks end (decision 0071). The bar moves for as
 * long as the import runs, and measures nothing: how many steps are left is not known.
 */

import type { ReactNode } from "react";
import "./ImportProgress.css";

export function ImportProgress({
  label,
  compiles,
  onCancel,
  children,
}: {
  /** The step the import is at, in plain words. */
  label: string;
  compiles?: number | undefined;
  onCancel(): void;
  /** What else to say while it runs. */
  children?: ReactNode;
}) {
  return (
    <div className="card progress">
      <p role="status">
        <strong>{label}…</strong>
        {compiles !== undefined && (
          <span className="muted">
            {" "}
            {compiles} {compiles === 1 ? "compile" : "compiles"} so far.
          </span>
        )}
      </p>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
      <div aria-hidden="true" className="progress-bar" />
      {children}
    </div>
  );
}
