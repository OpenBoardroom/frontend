import { Link } from "react-router";
import { MILESTONES } from "~/content/milestones";
import { progress, STATUS_MARK } from "~/lib/roadmap";
import { type CommitFeed, firstLine, relativeTime } from "~/server/commits";
import { ExternalLink } from "./ExternalLink";

function RecentWork({ feed }: { feed: CommitFeed }) {
  if (feed.status === "unavailable") {
    return (
      <p className="muted">
        <ExternalLink href="https://github.com/OpenBoardroom">
          Recent work is unavailable right now
        </ExternalLink>
      </p>
    );
  }
  const now = new Date();
  return (
    <ul className="commits">
      {feed.commits.map((c) => (
        <li key={c.url}>
          <span className="repo">{c.repo}</span>{" "}
          {/* Commit text is untrusted: rendered as JSX text only. */}
          <ExternalLink href={c.url}>{firstLine(c.message)}</ExternalLink>{" "}
          {/* Server and browser clocks differ by the time it takes to load. */}
          <time className="muted" dateTime={c.date} suppressHydrationWarning>
            {relativeTime(c.date, now)}
          </time>
        </li>
      ))}
    </ul>
  );
}

// The full timeline lives on /roadmap; the panel shows only where we are.
const PROGRESS = progress(MILESTONES);

function ProgressStrip() {
  const { done, total, summary } = PROGRESS;
  const current = PROGRESS.current[0];
  return (
    <div className="strip">
      {/* Marks and bar repeat the sentence below for sighted readers. */}
      <p className="strip-marks" aria-hidden="true">
        {MILESTONES.map((m) => (
          <span key={m.title} className={`strip-mark strip-${m.status}`}>
            {STATUS_MARK[m.status]}
          </span>
        ))}
      </p>
      <div className="strip-bar" aria-hidden="true">
        <div
          className="strip-fill"
          style={{ width: `${(done / total) * 100}%` }}
        />
      </div>
      <p className="visually-hidden">{summary}</p>
      <p className="strip-now" aria-hidden="true">
        <span className="strip-title">Now: {current?.title}</span>
        <span className="strip-when">{current?.when}</span>
      </p>
      <p className="strip-link">
        <Link to="/roadmap">Full roadmap →</Link>
      </p>
    </div>
  );
}

export function StatusPanel({ feed }: { feed: CommitFeed }) {
  return (
    <aside className="status" aria-labelledby="status-heading">
      <h2 id="status-heading">Status</h2>
      <ProgressStrip />
      <h3>Recent work</h3>
      <RecentWork feed={feed} />
    </aside>
  );
}
