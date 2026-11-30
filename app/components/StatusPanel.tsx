import { MILESTONES } from "~/content/milestones";
import { STATUS_LABEL, STATUS_MARK } from "~/lib/roadmap";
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

export function StatusPanel({ feed }: { feed: CommitFeed }) {
  return (
    <aside className="status" aria-labelledby="status-heading">
      <h2 id="status-heading">Status</h2>
      <ol className="milestones">
        {MILESTONES.map((m) => (
          <li key={m.title} className={`ms ms-${m.status}`}>
            <span className="ms-mark" aria-hidden="true">
              {STATUS_MARK[m.status]}
            </span>
            <div>
              <p className="ms-title">{m.title}</p>
              <p className="ms-detail">{m.why}</p>
              <p className="ms-status">
                {STATUS_LABEL[m.status]} · {m.when}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <h3>Recent work</h3>
      <RecentWork feed={feed} />
    </aside>
  );
}
