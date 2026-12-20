import { useEffect, useRef, useState } from "react";
import { Form, Link } from "react-router";

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js";

type Turnstile = {
  render(el: HTMLElement, options: { sitekey: string }): string;
  reset(id?: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export type ReportResult = {
  message?: string;
  errors?: Record<string, string>;
  values?: { part: string; body: string; source: string };
} | null;

const PARTS = [
  ["summary", "Summary"],
  ["proponent_argument", "Proponent's argument"],
  ["board_argument", "Board's argument"],
  ["facts", "Facts (title, vote, results…)"],
] as const;

function loadTurnstile(): Promise<Turnstile> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const script = document.createElement("script");
    script.src = TURNSTILE_SRC;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("none"));
    script.onerror = () => reject(new Error("load"));
    document.head.appendChild(script);
  });
}

/** True after hydration: Turnstile needs JavaScript, so the form waits for it. */
function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}

function FlagIcon() {
  return (
    <svg
      className="report-flag"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
    >
      <path
        d="M3.5 14.5v-13M3.5 2h8.5l-2 3 2 3H3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * "Corrections?", the last section of an item page's card: closed by default,
 * with the report flag where other sections show an arrow. Opened, it shows the
 * confirmation once a report is sent, otherwise the form. The Turnstile script
 * loads only then. Before hydration (or without JavaScript) it can only say that
 * reporting needs JavaScript. Reader text comes back only as plain field values.
 */
export function ReportSection({
  siteKey,
  sent,
  result,
  open,
  onToggle,
}: {
  siteKey: string;
  sent: boolean;
  result: ReportResult;
  /** Opened by the reader, or by a sent or refused submission. */
  open: boolean;
  onToggle: (open: boolean) => void;
}) {
  const ready = useHydrated();
  const [blocked, setBlocked] = useState(false);
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const part = useRef<HTMLSelectElement>(null);
  const details = useRef<HTMLDetailsElement>(null);

  // Hydration keeps whatever the reader did before it: if they already opened
  // the section, take that as their choice so the form appears.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, after hydration
  useEffect(() => {
    const el = details.current;
    if (el && el.open !== open) onToggle(el.open);
  }, []);

  const showForm = ready && open && !sent && !blocked;
  useEffect(() => {
    if (!showForm || !widget.current) return;
    let cancelled = false;
    loadTurnstile().then(
      (t) => {
        const el = widget.current;
        if (cancelled || !el || widgetId.current !== undefined) return;
        widgetId.current = t.render(el, { sitekey: siteKey });
      },
      () => setBlocked(true),
    );
    return () => {
      cancelled = true;
      // The form unmounts on close; a new widget renders when it reopens.
      widgetId.current = undefined;
    };
  }, [showForm, siteKey]);

  // Opened by the reader: start at the first field. After a refused submission,
  // focus stays where it was and the role="alert" messages announce the errors.
  useEffect(() => {
    if (showForm && result === null) part.current?.focus();
  }, [showForm, result]);

  // A token works once, so ask for a fresh one after a refused submission.
  useEffect(() => {
    if (result && widgetId.current !== undefined) {
      window.turnstile?.reset(widgetId.current);
    }
  }, [result]);

  const errors = result?.errors ?? {};
  const values = result?.values;

  return (
    <details
      ref={details}
      className="panel report"
      open={open}
      onToggle={(e) => {
        // React also fires this when `open` changes from props; skip echoes.
        if (e.currentTarget.open !== open) onToggle(e.currentTarget.open);
      }}
    >
      <summary>
        <span className="layer">Corrections?</span>
        <FlagIcon />
      </summary>
      {!ready ? <p>Reporting needs JavaScript.</p> : null}
      {ready && sent ? (
        <p role="status" className="report-sent">
          Thanks. A person will review this. Reports are anonymous, so we can't
          reply. Any correction will appear in the{" "}
          <Link to="/corrections">revision history</Link>.
        </p>
      ) : null}
      {ready && blocked && !sent ? (
        <p className="muted">
          The anti-spam check couldn't load, so reporting isn't available right
          now.
        </p>
      ) : null}
      {showForm ? (
        <Form method="post" className="report-form">
          {result?.message ? (
            <p role="alert" className="report-error">
              {result.message}
            </p>
          ) : null}
          <p>
            <label className="report-label" htmlFor="report-part">
              Which part is wrong?
            </label>
            <select
              ref={part}
              className="report-field"
              id="report-part"
              name="part"
              required
              defaultValue={values?.part ?? ""}
              aria-invalid={errors.part ? true : undefined}
              aria-describedby={errors.part ? "report-part-error" : undefined}
            >
              <option value="" disabled>
                Choose a part
              </option>
              {PARTS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {errors.part ? (
              <span
                id="report-part-error"
                role="alert"
                className="report-error"
              >
                {errors.part}
              </span>
            ) : null}
          </p>
          <p>
            <label className="report-label" htmlFor="report-body">
              What is the problem?
            </label>
            <textarea
              className="report-field"
              id="report-body"
              name="body"
              rows={5}
              defaultValue={values?.body ?? ""}
              aria-invalid={errors.body ? true : undefined}
              aria-describedby={errors.body ? "report-body-error" : undefined}
            />
            {errors.body ? (
              <span
                id="report-body-error"
                role="alert"
                className="report-error"
              >
                {errors.body}
              </span>
            ) : null}
          </p>
          <p>
            <label className="report-label" htmlFor="report-source">
              Source (optional, a link)
            </label>
            <input
              className="report-field"
              id="report-source"
              name="source"
              type="text"
              inputMode="url"
              autoComplete="off"
              defaultValue={values?.source ?? ""}
              aria-invalid={errors.source ? true : undefined}
              aria-describedby={
                errors.source ? "report-source-error" : undefined
              }
            />
            {errors.source ? (
              <span
                id="report-source-error"
                role="alert"
                className="report-error"
              >
                {errors.source}
              </span>
            ) : null}
          </p>
          <div ref={widget} />
          {errors.token ? (
            <p role="alert" className="report-error">
              {errors.token}
            </p>
          ) : null}
          <p>
            <button type="submit" className="report-button">
              Send report
            </button>
          </p>
        </Form>
      ) : null}
    </details>
  );
}
