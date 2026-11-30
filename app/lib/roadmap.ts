// License: CC BY-NC-SA 4.0 plus an additional permission (see README.md, "License").
import type { Milestone } from "~/content/milestones";

export const STATUS_LABEL: Record<Milestone["status"], string> = {
  done: "Done",
  "in-progress": "In progress",
  next: "Next",
  later: "Later",
};

export const STATUS_MARK: Record<Milestone["status"], string> = {
  done: "✓",
  "in-progress": "●",
  next: "○",
  later: "·",
};

const MONTH_YEAR =
  /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/;
// A future milestone is anchored to a proxy season, never to a date: no
// promise the project might miss (spec anti-goal).
const SEASON =
  /^(before the \d{4} proxy season|during the \d{4} season|later)$/;

export type Progress = {
  done: number;
  total: number;
  current: Milestone;
  /** The strip's facts as one sentence, for screen readers. */
  summary: string;
};

/** The status panel's progress: done out of total, and what's in progress now. */
export function progress(milestones: readonly Milestone[]): Progress {
  const current = milestones.filter((m) => m.status === "in-progress");
  const only = current[0];
  if (current.length !== 1 || only === undefined) {
    throw new Error(
      `the roadmap needs exactly one milestone in progress, not ${current.length}`,
    );
  }
  const done = milestones.filter((m) => m.status === "done").length;
  const total = milestones.length;
  return {
    done,
    total,
    current: only,
    summary: `${done} of ${total} milestones done. Now: ${only.title}, ${only.when}.`,
  };
}

/** Why a milestone's `when` breaks the timing rule, or null when it follows it. */
export function timingProblem(m: Milestone): string | null {
  if (m.status === "done") {
    return MONTH_YEAR.test(m.when)
      ? null
      : `${m.title}: a done milestone gives its month and year ("November 2026")`;
  }
  return SEASON.test(m.when)
    ? null
    : `${m.title}: a future milestone gives a season ("before the 2027 proxy season", "during the 2027 season", or "later"), never a date`;
}
