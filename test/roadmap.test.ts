import { describe, expect, test } from "vitest";
import type { Milestone } from "../app/content/milestones";
import { orderProblem, progress, timingProblem } from "../app/lib/roadmap";

const base: Milestone = { title: "T", why: "W", status: "done", when: "" };

const at = (status: Milestone["status"], title = "T"): Milestone => ({
  ...base,
  status,
  title,
});

describe("progress", () => {
  test("names every milestone in progress", () => {
    const result = progress([
      at("done"),
      at("done"),
      at("done"),
      at("in-progress", "A"),
      at("in-progress", "B"),
      at("in-progress", "C"),
      at("next"),
      at("later"),
      at("later"),
    ]);
    expect(result.current.map((m) => m.title)).toEqual(["A", "B", "C"]);
    expect(result.done).toBe(3);
    expect(result.total).toBe(9);
    expect(result.summary).toBe("3 of 9 milestones done. Now: A; B; C.");
  });

  test("needs at least one milestone in progress", () => {
    expect(() => progress([at("done"), at("next")])).toThrow(
      /at least one milestone in progress/,
    );
    expect(() => progress([at("done"), at("in-progress")])).not.toThrow();
  });
});

describe("orderProblem", () => {
  test("accepts status order", () => {
    expect(
      orderProblem([
        at("done"),
        at("in-progress"),
        at("in-progress"),
        at("next"),
        at("later"),
      ]),
    ).toBeNull();
    expect(orderProblem([])).toBeNull();
  });

  test("names the misplaced milestone", () => {
    expect(
      orderProblem([at("done"), at("later", "X"), at("next", "N")]),
    ).toContain("N");
    expect(orderProblem([at("in-progress"), at("done", "Y")])).toContain("Y");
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
