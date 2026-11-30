import { describe, expect, test } from "vitest";
import { MILESTONES, type Milestone } from "../app/content/milestones";
import { progress, timingProblem } from "../app/lib/roadmap";

const base: Milestone = { title: "T", why: "W", status: "done", when: "" };

describe("progress", () => {
  test("counts done milestones and names the current one", () => {
    const result = progress(MILESTONES);
    expect(result.done).toBe(3);
    expect(result.total).toBe(6);
    expect(result.current.title).toBe("Public site with real ballot items");
    expect(result.summary).toBe(
      "3 of 6 milestones done. Now: Public site with real ballot items, before the 2027 proxy season.",
    );
  });

  test("needs exactly one milestone in progress", () => {
    const none = MILESTONES.map((m) => ({ ...m, status: "done" as const }));
    expect(() => progress(none)).toThrow(/exactly one milestone in progress/);
    const two = MILESTONES.map((m) => ({
      ...m,
      status: "in-progress" as const,
    }));
    expect(() => progress(two)).toThrow(/exactly one milestone in progress/);
  });
});

describe("timingProblem", () => {
  test("a done milestone gives its month and year", () => {
    expect(timingProblem({ ...base, when: "November 2026" })).toBeNull();
    expect(timingProblem({ ...base, when: "soon" })).toMatch(/month and year/);
  });

  test("a future milestone gives a season, never a date", () => {
    const next: Milestone = { ...base, status: "next", when: "" };
    expect(
      timingProblem({ ...next, when: "during the 2027 season" }),
    ).toBeNull();
    expect(
      timingProblem({ ...next, when: "before the 2027 proxy season" }),
    ).toBeNull();
    expect(
      timingProblem({ ...base, status: "later", when: "later" }),
    ).toBeNull();
    expect(timingProblem({ ...next, when: "March 2027" })).toMatch(/season/);
    expect(timingProblem({ ...next, when: "by 2027-03-01" })).toMatch(/season/);
  });
});
