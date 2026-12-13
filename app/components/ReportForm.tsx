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

/**
 * "Report a problem" on an item page. The form exists only after hydration:
 * Turnstile (the anti-spam check) needs JavaScript, so without it the page says
 * so instead of offering a form that can't be sent. The script loads here, on
 * this page alone. Reader text comes back only as plain field values.
 */
export function ReportForm({
  siteKey,
  sent,
  result,
}: {
  siteKey: string;
  sent: boolean;
  result: ReportResult;
}) {
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  useEffect(() => setReady(true), []);

  const showForm = ready && !blocked;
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
    };
  }, [showForm, siteKey]);

  // A token works once, so ask for a fresh one after a refused submission.
  useEffect(() => {
    if (result && widgetId.current !== undefined) {
      window.turnstile?.reset(widgetId.current);
    }
  }, [result]);

  const errors = result?.errors ?? {};
  const values = result?.values;
  const failed = result !== null;

  return (
    <section className="report" aria-label="Reader reports">
      {sent ? (
        <p role="status" className="report-sent">
          Thanks. A person will review this. Reports are anonymous, so we can't
          reply. Any correction will appear in the{" "}
          <Link to="/corrections">correction log</Link>.
        </p>
      ) : null}
      <noscript>
        <p className="muted">
          Reporting needs JavaScript for the anti-spam check.
        </p>
      </noscript>
      {blocked ? (
        <p className="muted">
          The anti-spam check couldn't load, so reporting isn't available right
          now.
        </p>
      ) : null}
      {showForm ? (
        <details open={failed || undefined}>
          <summary className="report-toggle">Report a problem</summary>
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
        </details>
      ) : null}
    </section>
  );
}
