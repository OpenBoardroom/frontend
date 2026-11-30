import type { Milestone } from "~/content/milestones";
import { STATUS_LABEL, STATUS_MARK } from "~/lib/roadmap";

function statusLine(m: Milestone): string {
  // A later milestone's "when" is "later" itself; don't say it twice.
  return m.status === "later"
    ? STATUS_LABEL.later
    : `${STATUS_LABEL[m.status]} · ${m.when}`;
}

/** The full timeline, top to bottom: why each milestone matters, and when. */
export function Roadmap({ milestones }: { milestones: readonly Milestone[] }) {
  return (
    <ol className="timeline">
      {milestones.map((m) => (
        <li key={m.title} className={`tl tl-${m.status}`}>
          <span className="tl-mark" aria-hidden="true">
            {STATUS_MARK[m.status]}
          </span>
          <div>
            <h2 className="tl-title">{m.title}</h2>
            {/* The label is text, so status never relies on the mark's color. */}
            <p className="tl-status">{statusLine(m)}</p>
            <p className="tl-why">{m.why}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
