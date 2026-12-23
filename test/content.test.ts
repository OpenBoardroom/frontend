import { describe, expect, test } from "vitest";
import { ABOUT, type Block, type Inline } from "../app/content/about";
import {
  EXAMPLE_CORRECTIONS,
  EXAMPLE_NOTES,
  EXAMPLES,
  EXAMPLES_FINE_PRINT,
} from "../app/content/examples";
import { MILESTONES } from "../app/content/milestones";
import {
  BALLOT_SEARCH_LABEL,
  NAV_LINKS,
  PAGES,
  SEARCH_LABEL,
} from "../app/content/pages";
import { orderProblem, timingProblem } from "../app/lib/roadmap";
import { meta as ballotMeta } from "../app/routes/ballot";
import { meta as exploreMeta } from "../app/routes/explore";

function inlineText(part: Inline): string {
  return typeof part === "string" ? part : part.text;
}

function blockText(block: Block): string {
  if (block.kind === "p") return block.parts.map(inlineText).join("");
  return block.items.map((item) => item.map(inlineText).join("")).join("\n");
}

const ABOUT_TEXT = ABOUT.sections
  .flatMap((s) => [s.heading, ...s.blocks.map(blockText)])
  .join("\n");

function inlineLinks(): string[] {
  const parts = ABOUT.sections.flatMap((section) =>
    section.blocks.flatMap((block) =>
      block.kind === "p" ? block.parts : block.items.flat(),
    ),
  );
  return parts.flatMap((part) =>
    typeof part !== "string" && "href" in part ? [part.href] : [],
  );
}

describe("ABOUT", () => {
  test("has the five sections in order", () => {
    expect(ABOUT.sections.map((s) => s.heading)).toEqual([
      "What OpenBoardroom is",
      "Why it matters",
      "How it works",
      "Our values",
      "Who runs it",
    ]);
  });

  test("title and description", () => {
    expect(ABOUT.title).toBe("OpenBoardroom");
    expect(ABOUT.description).toMatch(/^Every year, public companies/);
    expect(ABOUT.description.endsWith("from shareholders.")).toBe(true);
  });

  test("tense rule: nothing not yet live is described as live", () => {
    for (const banned of [
      "are public, so anyone can check",
      "An AI model drafts these summaries",
      "is logged publicly",
    ]) {
      expect(ABOUT_TEXT).not.toContain(banned);
    }
    for (const required of [
      "will be public",
      "will draft",
      "will be logged publicly",
    ]) {
      expect(ABOUT_TEXT).toContain(required);
    }
  });

  test("tense rule covers all exported content, notes included", () => {
    const everything = JSON.stringify([
      ABOUT,
      EXAMPLES,
      EXAMPLES_FINE_PRINT,
      EXAMPLE_NOTES,
      EXAMPLE_CORRECTIONS,
      MILESTONES,
    ]);
    expect(everything).not.toContain("An AI model drafts");
    expect(everything).not.toContain("a person reviews");
    expect(JSON.stringify(EXAMPLE_NOTES.arguments)).toContain(
      "An AI model will draft these summaries from the filing. Each is published with its status, and a person will check it.",
    );
  });

  test("the tense edits keep the rest of each sentence intact", () => {
    expect(ABOUT_TEXT).toContain(
      "An AI model will draft these summaries from the filing. Each is published with a label that says whether a person has checked it yet.",
    );
    expect(ABOUT_TEXT).toContain(
      "Our summary prompts, style rules, and a revision history of every correction will be public, so anyone can check that we keep that promise.",
    );
    expect(ABOUT_TEXT).toContain(
      "every change to a text a person has checked will be logged publicly, with what changed and why.",
    );
  });

  test("says how reader reports are used", () => {
    expect(ABOUT_TEXT).toContain(
      "Readers can report a problem from any ballot item, anonymously. A person will review each report. Reports are never shown on the page, and any correction will appear in the revision history.",
    );
    expect(ABOUT_TEXT).toContain("Revision history:");
    expect(EXAMPLE_CORRECTIONS).toBe(
      "On a live ballot item, this opens a short form: choose the part that's wrong, describe the problem, and add a link to a source if you have one. Reports are anonymous: there's no account, and nothing about who sent a report is kept. A person will review each report. Reports are never shown on the page, and any correction will appear in the revision history.",
    );
  });

  test("says the facts' filings are linked once, not fact by fact", () => {
    expect(ABOUT_TEXT).toContain(
      "how the vote turned out. Each item links the filings its facts come from.",
    );
    expect(ABOUT_TEXT).not.toContain("Every fact links");
    expect(JSON.stringify(EXAMPLES)).not.toContain("Every fact links");
    expect(EXAMPLES[0]?.notes.facts).toContain(
      "Taken directly from the company's filings. Each filing is linked under Sources.",
    );
    expect(ABOUT_TEXT).not.toContain("correction log");
    expect(ABOUT_TEXT).not.toContain("before it's published");
  });

  test("every URL is https", () => {
    const urls = [
      ...ABOUT.sources.map((s) => s.href),
      ...EXAMPLES.flatMap((e) => e.sources.map((s) => s.href)),
      ...inlineLinks(),
    ];
    expect(urls.length).toBeGreaterThan(10);
    const nonHttps = urls.filter((url) => !url.startsWith("https://"));
    expect(nonHttps).toEqual(["mailto:contact@openboardroom.org"]);
  });

  test("every [n] marker in the text has a source with that n", () => {
    const markers = [...ABOUT_TEXT.matchAll(/\[(\d+)\]/g)].map((m) =>
      Number(m[1]),
    );
    expect(markers).toEqual(expect.arrayContaining([1, 2, 3, 4]));
    for (const n of markers) {
      expect(ABOUT.sources.some((s) => s.n === n)).toBe(true);
    }
  });

  test("no target-date fund example (2026-11-22 copy change)", () => {
    expect(ABOUT_TEXT).not.toContain("target-date");
    expect(ABOUT_TEXT).toContain(
      "If you have a retirement account invested in an S&P 500 index fund, like the Vanguard 500 Index Fund or BlackRock's iShares IVV, that fund has been casting votes",
    );
  });

  test("italic and link parts carry text", () => {
    const parts = ABOUT.sections.flatMap((section) =>
      section.blocks.flatMap((block) =>
        block.kind === "p" ? block.parts : block.items.flat(),
      ),
    );
    expect(parts).toContainEqual({ text: "(Coming later.)", em: true });
  });

  test("sources are numbered and non-empty", () => {
    for (const s of ABOUT.sources) {
      expect(Number.isInteger(s.n)).toBe(true);
      expect(s.text.length).toBeGreaterThan(0);
    }
  });
});

describe("EXAMPLES", () => {
  test("are in the spec's order", () => {
    expect(
      EXAMPLES.map((e) => `${e.company} ${e.meeting} P${e.number}`),
    ).toEqual([
      "Alphabet Inc. June 7, 2024 P14",
      "Apple Inc. March 4, 2022 P7",
      "Alphabet Inc. June 7, 2024 P9",
    ]);
    expect(EXAMPLES.map((e) => e.id)).toEqual([
      "alphabet-2024-p14",
      "apple-2022-p7",
      "alphabet-2024-p9",
    ]);
  });

  test("each example's pctFor matches its counts", () => {
    expect(EXAMPLES.map((e) => e.result.pctFor)).toEqual([14.2, 33.7, 31.3]);
    for (const { result: r } of EXAMPLES) {
      expect(Math.round((1000 * r.for) / (r.for + r.against)) / 10).toBe(
        r.pctFor,
      );
    }
  });

  test("holders plus others sum to 100 within 0.2", () => {
    for (const e of EXAMPLES) {
      const top = e.holders
        .filter((h) => h.parent === undefined)
        .reduce((sum, h) => sum + h.pct, 0);
      expect(Math.abs(top + e.othersPct - 100)).toBeLessThanOrEqual(0.2);
    }
  });

  test("nested fund slices sit inside their parent's share", () => {
    for (const e of EXAMPLES) {
      for (const h of e.holders.filter((x) => x.parent !== undefined)) {
        const parent = e.holders.find((p) => p.name === h.parent);
        expect(parent).toBeDefined();
        expect(h.pct).toBeLessThanOrEqual(parent?.pct ?? 0);
      }
    }
  });

  test("every argument is attributed and has points", () => {
    for (const e of EXAMPLES) {
      for (const side of [e.arguments.for, e.arguments.against]) {
        expect(side.by.length).toBeGreaterThan(0);
        expect(side.points.length).toBeGreaterThan(0);
      }
    }
  });

  test("the Apple proponent cites the proxy's supplier figure", () => {
    const apple = EXAMPLES.find((e) => e.id === "apple-2022-p7");
    expect(apple?.arguments.for.points.join(" ")).toContain(
      "over 200 suppliers",
    );
  });

  test("community polls add to 100 and comments are present", () => {
    for (const e of EXAMPLES) {
      const p = e.community.poll;
      expect(p.support + p.oppose + p.unsure).toBe(100);
      expect(e.community.comments).toHaveLength(3);
    }
  });

  test("the Alphabet Proposal 9 example poll is 41/46/13", () => {
    const p9 = EXAMPLES.find((e) => e.id === "alphabet-2024-p9");
    expect(p9?.community.poll).toEqual({ support: 41, oppose: 46, unsure: 13 });
  });

  test("each example links its proxy statement and vote results", () => {
    for (const e of EXAMPLES) {
      expect(e.sources.length).toBeGreaterThanOrEqual(2);
    }
  });

  test("the Vanguard 500 holder carries its share counts", () => {
    const shares = EXAMPLES.map(
      (e) =>
        e.holders.find((h) => h.name === "Vanguard 500 Index Fund")?.shares,
    );
    expect(shares).toEqual([149_007_854, 330_076_468, 149_007_854]);
  });

  test("comments carry stances in supports, opposes, unsure order", () => {
    for (const e of EXAMPLES) {
      expect(e.community.comments.map((c) => c.stance)).toEqual([
        "supports",
        "opposes",
        "unsure",
      ]);
    }
  });

  test("notes: estimates are labeled and shared notes are present", () => {
    const [p14, apple, p9] = EXAMPLES;
    expect(p14?.notes.distribution.join(" ")).toContain(
      "The 36% is an estimate, shown as one. Vote reports give totals, not each holder's vote.",
    );
    expect(p9?.notes.distribution.join(" ")).toContain(
      "The 77% is an estimate, shown as one.",
    );
    expect(apple?.notes.distribution.join(" ")).toContain(
      "three days before the record date",
    );
    expect(apple?.notes.facts).toContain(
      "When a filing doesn't state something, we say so rather than guess.",
    );
    expect(EXAMPLE_NOTES.community).toContain(
      "Coming later. Example content, not real users.",
    );
  });

  test("fine print", () => {
    expect(EXAMPLES_FINE_PRINT).toContain(
      "Examples were chosen to show different kinds of proposals; they aren't recommendations.",
    );
    expect(EXAMPLES_FINE_PRINT).toContain(
      "These example summaries were written by hand from the filings. On the live site, an AI model will draft them, each will be published with its status, and a person will check it.",
    );
    expect(EXAMPLES_FINE_PRINT).toContain("Example content, not real users.");
  });
});

describe("MILESTONES", () => {
  test("the ten from the spec, in order", () => {
    expect(MILESTONES.map((m) => m.title)).toEqual([
      "Foundations",
      "Ballot data for the S&P 100",
      "Review and vote results",
      "Public site with real ballot items",
      "Data-quality checks for vote disclosures",
      "Nonprofit ownership",
      "Ballot data for the S&P 500",
      "Launch for the 2027 proxy season",
      "2026 ballots for the S&P 500",
      "Discussion threads, sharing, and accounts",
    ]);
    expect(MILESTONES.map((m) => m.status)).toEqual([
      "done",
      "done",
      "done",
      "done",
      "in-progress",
      "in-progress",
      "in-progress",
      "next",
      "later",
      "later",
    ]);
  });

  test("new copy matches the spec", () => {
    // Spec update 2026-12-04, copy settled with Quinn.
    const why = (title: string) =>
      MILESTONES.find((m) => m.title === title)?.why;
    expect(why("Nonprofit ownership")).toBe(
      "The code, data and accounts move from Boardroom LLC to a nonprofit, so no private owner controls the platform.",
    );
    expect(why("Launch for the 2027 proxy season")).toBe(
      "Upcoming S&P 500 ballots appear as companies file their proxy statements, so shareholders can read them before they vote.",
    );
    expect(why("Ballot data for the S&P 500")).toBe(
      "Ballots for the rest of the S&P 500 are added as their proxy statements arrive.",
    );
    expect(why("2026 ballots for the S&P 500")).toBe(
      "Last season's ballots and results for each company, so this year's votes can be read against them.",
    );
    // Spec update 2026-12-21, copy settled with Quinn.
    expect(why("Discussion threads, sharing, and accounts")).toBe(
      "Discussion threads with replies on each ballot item, non-binding polls of what readers think, watchlists, and notifications, with an account to take part.",
    );
  });

  test("the public site is done in December 2026", () => {
    const site = MILESTONES.find(
      (m) => m.title === "Public site with real ballot items",
    );
    expect(site).toMatchObject({ status: "done", when: "December 2026" });
  });

  test("nonprofit copy claims no status it doesn't have", () => {
    // No filings have started (OpenBoardroom/architecture#10; handbook, Accuracy).
    for (const m of MILESTONES) {
      expect(m.why).not.toMatch(/501\(c\)\(3\)|tax-exempt|is a nonprofit/i);
    }
  });

  test("Foundations doesn't claim a nonprofit that doesn't exist yet", () => {
    // About says Boardroom LLC runs the site today and is moving it to a
    // nonprofit; a done milestone must agree (handbook, Accuracy).
    const foundations = MILESTONES.find((m) => m.title === "Foundations");
    expect(foundations?.why).not.toMatch(/^An independent nonprofit/);
    expect(foundations?.why).toMatch(/move .*to nonprofit ownership/);
    expect(ABOUT_TEXT).toContain("We're moving it to a nonprofit");
  });

  test("is in status order", () => {
    expect(orderProblem(MILESTONES)).toBeNull();
  });

  test("at least one is in progress", () => {
    expect(
      MILESTONES.filter((m) => m.status === "in-progress").length,
    ).toBeGreaterThan(0);
  });

  test("every milestone follows the timing rule", () => {
    for (const m of MILESTONES) expect(timingProblem(m)).toBeNull();
  });

  test("every milestone says why, briefly", () => {
    for (const m of MILESTONES) {
      expect(m.why.length).toBeGreaterThan(0);
      expect(m.why.length).toBeLessThan(200);
    }
  });

  test("names no company and recommends nothing", () => {
    const text = JSON.stringify(MILESTONES);
    for (const example of EXAMPLES) expect(text).not.toContain(example.company);
    // "the board's recommendation" is a fact on the ballot; the organization
    // itself never recommends a vote (handbook, Content neutrality).
    for (const banned of [
      /we recommend/i,
      /recommends? (a |that you )?vot/i,
      /vote (for|against)/i,
    ]) {
      expect(text).not.toMatch(banned);
    }
  });
});

describe("PAGES and navigation", () => {
  test("the bar links About, Ballot, Explore, and Roadmap, in order", () => {
    expect(NAV_LINKS).toEqual([
      { label: "About", to: "/" },
      { label: "Ballot", to: "/ballot" },
      { label: "Explore", to: "/explore" },
      { label: "Roadmap", to: "/roadmap" },
    ]);
    expect(SEARCH_LABEL).toBe(
      "Search companies, proposal titles, statuses, or filing types",
    );
    // Ballot has no status or filing-type tags (spec 2026-12-23).
    expect(BALLOT_SEARCH_LABEL).toBe("Search companies or proposal titles");
  });

  test("the page copy invents no counts", () => {
    for (const page of Object.values(PAGES)) {
      const numbers = page.description.match(/\d+/g) ?? [];
      expect(numbers.every((n) => n === "2026" || n === "100")).toBe(true);
    }
  });
});

describe("review copy", () => {
  test("doesn't promise review before publication", () => {
    const text = JSON.stringify([
      MILESTONES,
      EXAMPLES,
      EXAMPLE_NOTES,
      EXAMPLES_FINE_PRINT,
    ]);
    expect(text).not.toContain("before its summary is public");
    expect(text).not.toContain("before it's published");
    expect(text).not.toContain("before it\u2019s published");
  });
});

describe("coverage wording (spec 2026-12-18 §5)", () => {
  const description = (tags: unknown) =>
    (tags as { name?: string; content?: string }[]).find(
      (t) => t.name === "description",
    )?.content;

  test("Ballot and Explore describe S&P 500 coverage", () => {
    expect(description(ballotMeta({} as never))).toBe(
      "Upcoming shareholder meetings of S&P 500 companies, soonest first, with each company's ballot.",
    );
    expect(description(exploreMeta({} as never))).toBe(
      "S&P 500 companies (S&P 100 for 2026 meetings), ordered by their latest proxy or results filing. Filter by company, proposal title, status, or filing type.",
    );
  });

  test("the S&P 100 is named only for 2026", () => {
    const sources = import.meta.glob<string>("../app/**/*.{ts,tsx}", {
      query: "?raw",
      import: "default",
      eager: true,
    });
    const naming = Object.entries(sources)
      .filter(([, text]) => /S&(amp;)?P 100/.test(text))
      .map(([path]) => path)
      .sort();
    // The done 2026 milestone, and Explore's "(S&P 100 for 2026 meetings)".
    expect(naming).toEqual([
      "../app/content/milestones.ts",
      "../app/routes/explore.tsx",
    ]);
  });
});
