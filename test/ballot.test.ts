import { describe, expect, test } from "vitest";
import {
  accessionLinks,
  cardResult,
  discussionFor,
  displayName,
  effectLabel,
  fieldLabel,
  filingLabel,
  formatCorrectionValue,
  formatCount,
  formatDate,
  formatDay,
  itemStatus,
  kindLabel,
  newYorkToday,
  proposerLine,
  proxyLabel,
  recommendationLabel,
  resultLine,
  sameWording,
  shareFor,
  sidePlaceholder,
  typeLabel,
  type VoteResult,
} from "../app/lib/ballot";
import companyNames from "./fixtures/company-names.json";

const NO_OUTCOME_NOTE =
  "The company's report gives the counts but doesn't state the outcome.";

describe("proposerLine", () => {
  const base = {
    type: "shareholder",
    lead_filer: null,
    representative: null,
    co_filers: null,
  };
  test("lead filer with co-filers", () => {
    expect(
      proposerLine({
        ...base,
        lead_filer: "Alpha Fund",
        co_filers: ["Beta Trust", "Gamma LP"],
      }),
    ).toBe("submitted by Alpha Fund, with Beta Trust and Gamma LP");
  });
  test("lead filer alone", () => {
    expect(proposerLine({ ...base, lead_filer: "Alpha Fund" })).toBe(
      "submitted by Alpha Fund",
    );
  });
  test("representative only", () => {
    expect(proposerLine({ ...base, representative: "John Doe" })).toBe(
      "submitted by John Doe on behalf of an unnamed client",
    );
  });
  test("nobody named", () => {
    expect(proposerLine(base)).toBe(
      "submitted by a shareholder the company did not name",
    );
  });
  test("management items have no proposer line", () => {
    expect(proposerLine({ ...base, type: "management" })).toBeNull();
  });
});

describe("shareFor", () => {
  test("Costco item 4 is 1.4 percent", () => {
    expect(shareFor({ votes_for: 4058782, votes_against: 279690631 })).toBe(
      1.4,
    );
  });
  test("no votes for or against gives null", () => {
    expect(shareFor({ votes_for: 0, votes_against: 0 })).toBeNull();
    expect(shareFor({ votes_for: null, votes_against: null })).toBeNull();
  });
});

const result = (outcome: string | null): VoteResult =>
  ({
    outcome,
  }) as VoteResult;

describe("resultLine", () => {
  test.each([
    ["passed", "Passed"],
    ["failed", "Failed"],
    ["elected", "Elected"],
    ["not_elected", "Not elected"],
    ["not_presented", "Not presented at the meeting"],
    ["one_year", "Every year"],
    ["two_years", "Every two years"],
    ["three_years", "Every three years"],
  ])("%s is labelled %s", (outcome, label) => {
    expect(resultLine(result(outcome))).toEqual({ outcome: label, note: null });
  });
  test("no stated outcome gives the note", () => {
    expect(resultLine(result(null))).toEqual({
      outcome: null,
      note: NO_OUTCOME_NOTE,
    });
  });
});

describe("discussionFor", () => {
  const t = (
    kind: string,
    body: string | null,
    origin = "model",
    reviewStatus = "approved",
  ) => ({
    kind,
    body,
    origin,
    reviewStatus,
  });
  const MODEL = "Drafted with AI from the proxy and checked by a person";
  test("shareholder with all texts", () => {
    const d = discussionFor("shareholder", [
      t("summary", "S"),
      t("proponent_argument", "P"),
      t("board_argument", "B"),
    ]);
    expect(d).toEqual({
      summary: { body: "S" },
      proponent: { state: "text", text: { body: "P" } },
      board: { state: "text", text: { body: "B" } },
      showSides: true,
      pendingNote: null,
      note: MODEL,
    });
  });
  test("shareholder with none is pending", () => {
    expect(discussionFor("shareholder", []).pendingNote).toBe(
      "The summary and each side's arguments are being reviewed and will appear here. Until then, read both sides in the proxy statement",
    );
  });
  test("management with empty arguments gives the summary only", () => {
    const d = discussionFor("management", [
      t("summary", "S"),
      t("proponent_argument", ""),
      t("board_argument", ""),
    ]);
    expect(d.summary?.body).toBe("S");
    expect(d.proponent).toBeNull();
    expect(d.board).toBeNull();
    expect(d.showSides).toBe(false);
    expect(d.pendingNote).toBeNull();
  });
  test("management never returns arguments even when present", () => {
    const d = discussionFor("management", [
      t("summary", "S"),
      t("board_argument", "B"),
    ]);
    expect(d.board).toBeNull();
    expect(d.showSides).toBe(false);
  });
  test("management with none is pending", () => {
    expect(discussionFor("management", []).pendingNote).toBe(
      "The summary is being reviewed and will appear here. Until then, read the item in the proxy statement",
    );
  });
  const PENDING =
    "Drafted with AI from the proxy · not yet checked by a person";
  test("labels follow origin and review status", () => {
    const note = (origin: string, status: string) =>
      discussionFor("management", [t("summary", "S", origin, status)]).note;
    expect(note("model", "pending")).toBe(PENDING);
    expect(note("model", "approved")).toBe(MODEL);
    expect(note("reviewer", "approved")).toBe("Written by a reviewer");
  });
  test("one pending text makes the whole section's label pending", () => {
    const d = discussionFor("shareholder", [
      t("summary", "S", "model", "approved"),
      t("proponent_argument", "P", "model", "pending"),
      t("board_argument", "B", "model", "approved"),
    ]);
    expect(d.note).toBe(PENDING);
  });
  test("a checked model text outranks a reviewer's text", () => {
    const d = discussionFor("shareholder", [
      t("summary", "S", "reviewer", "approved"),
      t("proponent_argument", "P", "model", "approved"),
      t("board_argument", "B", "model", "approved"),
    ]);
    expect(d.note).toBe(MODEL);
  });
  test("only shown texts count toward the label", () => {
    // A pending empty side shows a placeholder, so its status doesn't count.
    const d = discussionFor("shareholder", [
      t("summary", "S", "model", "approved"),
      t("proponent_argument", "P", "model", "approved"),
      t("board_argument", "", "model", "pending"),
    ]);
    expect(d.board).toEqual({ state: "pending" });
    expect(d.note).toBe(MODEL);
  });
  test("a section showing no text has no label", () => {
    expect(discussionFor("shareholder", []).note).toBe("");
    const none = discussionFor("shareholder", [
      t("proponent_argument", null, "model", "approved"),
      t("board_argument", null, "model", "approved"),
    ]);
    expect(none.showSides).toBe(true);
    expect(none.note).toBe("");
  });
  test("an unknown origin gives no label", () => {
    expect(
      discussionFor("management", [t("summary", "S", "import", "approved")])
        .note,
    ).toBe("");
  });
  test.each([
    ["proponent_argument", "proponent"],
    ["board_argument", "board"],
  ] as const)("an empty %s says no comment only when approved", (kind, who) => {
    const approved = discussionFor("shareholder", [
      t(kind, null, "model", "approved"),
    ]);
    expect(approved[who]).toEqual({ state: "none" });
    const pending = discussionFor("shareholder", [
      t(kind, null, "model", "pending"),
    ]);
    expect(pending[who]).toEqual({ state: "pending" });
    expect(pending.showSides).toBe(false);
    expect(pending.pendingNote).not.toBeNull();
  });
  test("an empty pending side doesn't hide the other side's text", () => {
    const d = discussionFor("shareholder", [
      t("proponent_argument", "P", "model", "pending"),
      t("board_argument", "", "model", "pending"),
    ]);
    expect(d.board).toEqual({ state: "pending" });
    expect(d.proponent?.state).toBe("text");
  });
  test("summary alone shows no sides and no pending note", () => {
    const d = discussionFor("shareholder", [t("summary", "S")]);
    expect(d.summary?.body).toBe("S");
    expect(d.showSides).toBe(false);
    expect(d.pendingNote).toBeNull();
  });
  test("a side approved with an empty body is none", () => {
    const d = discussionFor("shareholder", [
      t("summary", "S"),
      t("proponent_argument", "P"),
      t("board_argument", null),
    ]);
    expect(d.board).toEqual({ state: "none" });
    expect(d.showSides).toBe(true);
  });
  test("a whitespace-only body is none", () => {
    const d = discussionFor("shareholder", [
      t("proponent_argument", "P"),
      t("board_argument", "  "),
    ]);
    expect(d.board).toEqual({ state: "none" });
  });
  test("a side without an approved row is pending", () => {
    const d = discussionFor("shareholder", [
      t("summary", "S"),
      t("proponent_argument", "P"),
    ]);
    expect(d.board).toEqual({ state: "pending" });
    expect(d.showSides).toBe(true);
  });
  test("both sides none still shows the sides", () => {
    const d = discussionFor("shareholder", [
      t("proponent_argument", null),
      t("board_argument", null),
    ]);
    expect(d.proponent).toEqual({ state: "none" });
    expect(d.showSides).toBe(true);
    expect(d.pendingNote).toBeNull();
  });
});

describe("sidePlaceholder", () => {
  test.each([
    ["proponent", "none", "The proponent posted no comment."],
    ["board", "none", "The board posted no comment."],
    [
      "proponent",
      "pending",
      "The proponent's statement is still under review.",
    ],
    ["board", "pending", "The board's statement is still under review."],
  ] as const)("%s, %s", (who, state, text) => {
    expect(sidePlaceholder(who, state)).toBe(text);
  });
});

describe("fieldLabel", () => {
  test.each([
    ["vote_standard_text", "What it takes to pass"],
    ["status", "Status"],
    ["lead_filer", "Submitted by"],
    ["representative", "Represented by"],
    ["nominees", "Nominees"],
    ["summary", "Summary"],
    ["vote_base", "Votes counted toward the result"],
  ])("%s is labelled %s", (field, label) => {
    expect(fieldLabel(field)).toBe(label);
  });
  test("an unmapped field shows its name with spaces", () => {
    expect(fieldLabel("some_new_field")).toBe("some new field");
  });
});

describe("formatCorrectionValue", () => {
  test("strings as written", () => {
    expect(formatCorrectionValue("Majority of votes cast")).toBe(
      "Majority of votes cast",
    );
  });
  test("the JSON string active is shown without quotes", () => {
    expect(formatCorrectionValue("active")).toBe("active");
  });
  test("lists are joined with commas", () => {
    expect(formatCorrectionValue(["A", "B", "C"])).toBe("A, B, C");
  });
  test("a plain object is shown as JSON, never [object Object]", () => {
    expect(formatCorrectionValue({ a: 1 })).toBe('{"a":1}');
  });
  test("null and empty are (none)", () => {
    expect(formatCorrectionValue(null)).toBe("(none)");
    expect(formatCorrectionValue([])).toBe("(none)");
    expect(formatCorrectionValue("")).toBe("(none)");
  });
});

describe("accessionLinks", () => {
  test("links an accession number to the filing on EDGAR", () => {
    expect(
      accessionLinks("supplement 0001104659-26-055646", "0000753308"),
    ).toEqual([
      { text: "supplement " },
      {
        text: "0001104659-26-055646",
        href: "https://www.sec.gov/Archives/edgar/data/753308/000110465926055646/",
      },
    ]);
  });
  test("a reason without one is a single plain part", () => {
    expect(accessionLinks("typo", "0000753308")).toEqual([{ text: "typo" }]);
  });
  test("text after the number is kept", () => {
    const parts = accessionLinks("per 0001104659-26-055646 (DEFA14A)", "1");
    expect(parts.map((p) => p.text).join("")).toBe(
      "per 0001104659-26-055646 (DEFA14A)",
    );
  });
});

describe("displayName", () => {
  test.each([
    ["COSTCO WHOLESALE CORP /NEW", "COST", "Costco Wholesale"],
    ["APPLE INC.", "AAPL", "Apple"],
    ["MICROSOFT CORP", "MSFT", "Microsoft"],
    ["ABBVIE INC.", "ABBV", "AbbVie"],
    ["BOEING CO", "BA", "Boeing"],
    ["3M CO", "MMM", "3M"],
    ["ELI LILLY & Co", "LLY", "Eli Lilly"],
    ["ALPHABET INC.", "GOOGL", "Alphabet"],
    ["SOME CO /DE/", "ZZZ", "Some"],
    ["JPMORGAN CHASE & CO", "JPM", "JPMorgan Chase"],
    ["EXXON MOBIL CORP", "ZZZ", "Exxon Mobil"],
  ])("%s becomes %s", (name, ticker, shown) => {
    expect(displayName(name, ticker)).toBe(shown);
  });
});

describe("displayName over the S&P 500", () => {
  // Every company in backend/data/companies.csv (BR-76, list of 2026-12-17).
  test("has all 500 companies", () => {
    expect(companyNames).toHaveLength(500);
  });
  test.each(companyNames)("%s: %s shows as %s", (ticker, edgar, shown) => {
    expect(displayName(edgar, ticker)).toBe(shown);
  });
});

describe("filingLabel", () => {
  const NOW = new Date("2026-12-20T12:00:00Z");
  const proxy = new Date("2026-11-25T15:00:00Z");
  const results = new Date("2026-12-10T15:00:00Z");
  const base = {
    proxy_filed_at: proxy,
    results_filed_at: results,
    results_amended: false,
  };
  test("the later filing sets the label", () => {
    expect(filingLabel(base, ["proxy", "results"], NOW)).toEqual({
      text: "Results filed Dec 10",
      at: results,
    });
  });
  test("the proxy wins when it is later", () => {
    expect(
      filingLabel(
        { ...base, proxy_filed_at: new Date("2026-12-11T15:00:00Z") },
        ["proxy", "results"],
        NOW,
      )?.text,
    ).toBe("Proxy filed Dec 11");
  });
  test("a tie goes to results", () => {
    expect(
      filingLabel(
        { ...base, proxy_filed_at: results },
        ["proxy", "results"],
        NOW,
      )?.text,
    ).toBe("Results filed Dec 10");
  });
  test("an amendment says amended", () => {
    expect(
      filingLabel({ ...base, results_amended: true }, ["results"], NOW)?.text,
    ).toBe("Results amended Dec 10");
  });
  test("proxy only", () => {
    expect(filingLabel(base, ["proxy"], NOW)).toEqual({
      text: "Proxy filed Nov 25",
      at: proxy,
    });
  });
  test("results only with no results is null", () => {
    expect(
      filingLabel({ ...base, results_filed_at: null }, ["results"], NOW),
    ).toBeNull();
  });
  test("dates use New York time", () => {
    const late = new Date("2026-12-11T03:00:00Z"); // 10pm Dec 10 in New York
    expect(
      filingLabel({ ...base, results_filed_at: late }, ["results"], NOW)?.text,
    ).toBe("Results filed Dec 10");
  });
  test("a date outside the current year shows the year", () => {
    expect(
      filingLabel(
        { ...base, results_filed_at: new Date("2025-12-10T15:00:00Z") },
        ["results"],
        NOW,
      )?.text,
    ).toBe("Results filed Dec 10, 2025");
  });
});

describe("page formatting", () => {
  test("dates", () => {
    expect(formatDate("2026-01-15", "long")).toBe("January 15, 2026");
    expect(formatDate("2099-06-01", "short")).toBe("Jun 1");
    expect(formatDay(new Date("2026-12-01T15:00:00Z"))).toBe("Dec 1, 2026");
    // 02:00 UTC is still the evening before in New York.
    expect(newYorkToday(new Date("2026-12-05T02:00:00Z"))).toBe("2026-12-04");
  });

  test("labels", () => {
    expect(formatCount(4058782)).toBe("4,058,782");
    expect(kindLabel("annual")).toBe("Annual meeting");
    expect(kindLabel("special")).toBe("Special meeting");
    expect(typeLabel("management")).toBe("Management proposal");
    expect(typeLabel("shareholder")).toBe("Shareholder proposal");
    expect(effectLabel("binding")).toBe("Binding");
    expect(effectLabel("precatory")).toBe("Advisory (not binding)");
    expect(effectLabel("advisory")).toBe("Advisory (not binding)");
    expect(effectLabel(null)).toBeNull();
    expect(recommendationLabel("for_each_nominee")).toBe("For each nominee");
    expect(recommendationLabel("against")).toBe("Against");
    expect(recommendationLabel(null)).toBe("No recommendation");
    expect(recommendationLabel("new_value")).toBe("new value");
  });
});

describe("sameWording", () => {
  test("ignores case, quotes, trailing punctuation and spacing", () => {
    expect(
      sameWording(
        "\u201cMajority  of votes cast.\u201d",
        "majority of votes cast",
      ),
    ).toBe(true);
  });
  test("different words differ", () => {
    expect(
      sameWording("Majority of votes cast", "Majority of shares outstanding"),
    ).toBe(false);
  });
});

describe("cardResult", () => {
  const r = (over: Partial<VoteResult>): VoteResult =>
    ({
      nominee_name: null,
      outcome: null,
      votes_for: null,
      votes_against: null,
      ...over,
    }) as VoteResult;
  const PAST = "2026-01-15";
  const TODAY = "2026-12-05";
  test("withdrawn", () => {
    expect(cardResult("withdrawn", [], PAST, TODAY)).toEqual({
      text: "Withdrawn",
      share: null,
    });
  });
  test("an upcoming meeting gives its date", () => {
    expect(cardResult("active", [], "2099-06-01", TODAY)).toEqual({
      text: "Vote on Jun 1",
      share: null,
    });
  });
  test("a past meeting without results", () => {
    expect(cardResult("active", [], PAST, TODAY).text).toBe(
      "Results not published yet",
    );
  });
  test("all nominees elected", () => {
    const n = (name: string) => r({ nominee_name: name, outcome: "elected" });
    expect(cardResult("active", [n("A"), n("B")], PAST, TODAY)).toEqual({
      text: "All elected",
      share: null,
    });
  });
  test("some nominees not elected", () => {
    const rs = [
      r({ nominee_name: "A", outcome: "elected" }),
      r({ nominee_name: "B", outcome: "elected" }),
      r({ nominee_name: "C", outcome: "not_elected" }),
    ];
    expect(cardResult("active", rs, PAST, TODAY).text).toBe("2 of 3 elected");
  });
  test("no nominee outcomes stated", () => {
    const rs = [r({ nominee_name: "A" }), r({ nominee_name: "B" })];
    expect(cardResult("active", rs, PAST, TODAY).text).toBe(
      "Counts only; the company states no outcome",
    );
  });
  test("some nominee outcomes stated", () => {
    const rs = [
      r({ nominee_name: "A", outcome: "elected" }),
      r({ nominee_name: "B" }),
    ];
    expect(cardResult("active", rs, PAST, TODAY).text).toBe(
      "Outcome stated for 1 of 2 nominees",
    );
  });
  test("one for/against result gives the outcome, share, and bar", () => {
    const one = r({
      outcome: "failed",
      votes_for: 4058782,
      votes_against: 279690631,
    });
    expect(cardResult("active", [one], PAST, TODAY)).toEqual({
      text: "Failed · 1.4% for",
      share: 1.4,
    });
  });
  test("a frequency vote gives the frequency and no bar", () => {
    expect(
      cardResult("active", [r({ outcome: "one_year" })], PAST, TODAY),
    ).toEqual({ text: "Every year", share: null });
  });
  test("counts without a stated outcome", () => {
    const one = r({ votes_for: 4058782, votes_against: 279690631 });
    expect(cardResult("active", [one], PAST, TODAY)).toEqual({
      text: "Outcome not stated · 1.4% for",
      share: 1.4,
    });
  });
});

describe("itemStatus", () => {
  const T = "2026-12-06";
  const PAST = "2026-01-15";
  test("withdrawn wins over everything", () => {
    expect(itemStatus("withdrawn", true, PAST, T)).toBe("withdrawn");
    expect(itemStatus("withdrawn", false, "2099-06-01", T)).toBe("withdrawn");
  });
  test("a meeting today or later is active", () => {
    expect(itemStatus("active", false, T, T)).toBe("active");
    expect(itemStatus("active", false, "2099-06-01", T)).toBe("active");
  });
  test("a past meeting without a result is pending", () => {
    expect(itemStatus("active", false, PAST, T)).toBe("pending");
  });
  test("a published result closes it", () => {
    expect(itemStatus("active", true, PAST, T)).toBe("closed");
  });
});

describe("cardResult follows itemStatus", () => {
  const T = "2026-12-06";
  const PAST = "2026-01-15";
  const failed = {
    nominee_name: null,
    outcome: "failed",
    votes_for: 1,
    votes_against: 9,
  } as VoteResult;
  const lineFits = (status: string, text: string) => {
    switch (status) {
      case "withdrawn":
        return text === "Withdrawn";
      case "active":
        return text.startsWith("Vote on ");
      case "pending":
        return text === "Results not published yet";
      default:
        return (
          text !== "Withdrawn" &&
          !text.startsWith("Vote on ") &&
          text !== "Results not published yet"
        );
    }
  };
  test.each([
    ["withdrawn", [failed], PAST],
    ["withdrawn", [], "2099-06-01"],
    ["active", [], T],
    ["active", [], PAST],
    ["active", [failed], PAST],
  ] as const)("%s with %j results on %s", (status, results, date) => {
    const st = itemStatus(status, results.length > 0, date, T);
    const { text } = cardResult(status, [...results], date, T);
    expect(lineFits(st, text), `${st}: ${text}`).toBe(true);
  });
});

describe("proxyLabel", () => {
  test("words a proxy date as Explore does, and nothing without one", () => {
    const now = new Date("2026-12-04T12:00:00Z");
    expect(proxyLabel(new Date("2099-04-01T12:00:00Z"), now)).toBe(
      "Proxy filed Apr 1, 2099",
    );
    expect(proxyLabel(new Date("2026-03-10T12:00:00Z"), now)).toBe(
      "Proxy filed Mar 10",
    );
    expect(proxyLabel(null, now)).toBeNull();
  });
});
