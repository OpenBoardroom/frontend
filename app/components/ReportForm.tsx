import { useEffect, useRef, useState } from "react";
import { Form, Link } from "react-router";

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js";

type Turnstile = {
  render(el: HTMLElement, options: { sitekey: string }): string;
  reset(id?: string): void;
  remove(id: string): void;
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

/** The section's indicator: a flag, or a check once a report is sent. */
export function StateIcon({ sent }: { sent: boolean }) {
  return (
    <svg
      className={sent ? "report-check" : "report-flag"}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
    >
      <path
        d={
          sent
            ? "M2.5 8.5l3.5 3.5 7.5-8"
            : "M3.5 14.5v-13M3.5 2h8.5l-2 3 2 3H3.5"
        }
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
 * "Corrections?" on a closed card, where several items share a page: it looks
 * like the item page's closed section but is a link to it, opening the section
 * there (`?correct=1`) and scrolling to it. The form posts to the item's route,
 * so it lives only on that page. `context` names the item for screen readers.
 */
export function CorrectionsLink({
  path,
  context,
}: {
  path: string;
  context: string;
}) {
  return (
    <Link
      to={`${path}?correct=1#corrections`}
      className="panel report-link"
      aria-label={`Corrections?, ${context}`}
    >
      <span className="layer">Corrections?</span>
      <StateIcon sent={false} />
    </Link>
  );
}

/**
 * "Corrections?", the last section of an item page's card: closed by default,
 * with the report flag where other sections show an arrow, and a check once a
 * report is sent. Opened, it shows the confirmation after a send, otherwise the
 * form. The Turnstile script
 * loads only then. Before hydration (or without JavaScript) it can only say that
 * reporting needs JavaScript. Reader text comes back only as plain field values.
 */
export function ReportSection({
  siteKey,
  sent,
  result,
  open,
  onToggle,
  visit,
  focusFirst = false,
}: {
  siteKey: string;
  sent: boolean;
  result: ReportResult;
  /** Opened by the reader, or by a sent or refused submission. */
  open: boolean;
  onToggle: (open: boolean) => void;
  /** The current location's key: each send, refusal or move is a new visit. */
  visit: string;
  /** Arrived from a card's Corrections? link: start at the form's first field. */
  focusFirst?: boolean;
}) {
  const ready = useHydrated();
  const [blocked, setBlocked] = useState(false);
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const part = useRef<HTMLSelectElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const thanks = useRef<HTMLParagraphElement>(null);
  // Set when the reader opens the section (here, or with a card's link), so
  // the form starts at its first field.
  const focusOnOpen = useRef(focusFirst);
  // The reader closed the section after a refusal: on reopening, keep their
  // text but drop the old message and errors, so they aren't announced again.
  const [dismissed, setDismissed] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new refusal shows again
  useEffect(() => setDismissed(false), [result]);

  const toggle = (next: boolean) => {
    focusOnOpen.current = next;
    if (!next && result) setDismissed(true);
    onToggle(next);
  };

  // Hydration keeps whatever the reader did before it (React doesn't patch the
  // `open` attribute): if they already opened the section, take that as their
  // choice so the form appears.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on mount
  useEffect(() => {
    const el = details.current;
    if (el && el.open !== open) toggle(el.open);
  }, []);

  // "File another correction" holds for the visit it was clicked on, so the
  // next send (a new visit) shows the thanks again.
  const [anotherAt, setAnotherAt] = useState<string | null>(null);
  // Sent, and not since asked for another form or refused a second report.
  const thanked = sent && anotherAt !== visit && result === null;

  // After a send on this page, move focus to the thanks so it's read out. A page
  // that loads already sent (a reload or a shared link) leaves focus alone.
  const lastVisit = useRef(visit);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a new visit only
  useEffect(() => {
    if (visit !== lastVisit.current && thanked) thanks.current?.focus();
    lastVisit.current = visit;
  }, [visit]);

  const showForm = ready && open && !thanked && !blocked;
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
      // The form unmounts on close; a new widget renders when it reopens, so
      // let Turnstile drop this one.
      if (widgetId.current !== undefined) {
        window.turnstile?.remove(widgetId.current);
      }
      widgetId.current = undefined;
    };
  }, [showForm, siteKey]);

  // Opened by the reader: start at the first field. When a refused submission
  // opens it, focus stays where it was and the role="alert" messages announce
  // the errors.
  // The flag waits for the form: opened before hydration, it shows a render later.
  useEffect(() => {
    if (!showForm) return;
    if (focusOnOpen.current) part.current?.focus();
    focusOnOpen.current = false;
  }, [showForm]);

  // A token works once, so ask for a fresh one after a refused submission.
  useEffect(() => {
    if (result && widgetId.current !== undefined) {
      window.turnstile?.reset(widgetId.current);
    }
  }, [result]);

  const errors = (!dismissed && result?.errors) || {};
  const message = dismissed ? undefined : result?.message;
  const values = result?.values;

  return (
    <details
      ref={details}
      id="corrections"
      className="panel report"
      open={open}
      // A reader can open it before hydration; the sync effect above takes that.
      suppressHydrationWarning
      onToggle={(e) => {
        // React also fires this when `open` changes from props; skip echoes.
        if (e.currentTarget.open !== open) toggle(e.currentTarget.open);
      }}
    >
      <summary>
        <span className="layer">Corrections?</span>
        <StateIcon sent={thanked} />
      </summary>
      {!ready && !thanked ? <p>Reporting needs JavaScript.</p> : null}
      {thanked ? (
        <p ref={thanks} tabIndex={-1} role="status" className="report-sent">
          Thanks. A person will review this. Reports are anonymous, so we can't
          reply. Any correction will appear in the{" "}
          <Link to="/corrections">revision history</Link>.
        </p>
      ) : null}
      {thanked && ready ? (
        <p>
          <button
            type="button"
            className="report-button"
            onClick={() => {
              focusOnOpen.current = true;
              setAnotherAt(visit);
            }}
          >
            File another correction
          </button>
        </p>
      ) : null}
      {ready && blocked && !thanked ? (
        <p className="muted">
          The anti-spam check couldn't load, so reporting isn't available right
          now.
        </p>
      ) : null}
      {showForm ? (
        <Form method="post" className="report-form">
          {message ? (
            <p role="alert" className="report-error">
              {message}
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
