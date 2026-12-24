import { describe, expect, it } from "vitest";
import {
  addKeyword,
  addMatch,
  asSearch,
  BALLOT_SEARCH,
  ballotHref,
  exactMatch,
  exploreHref,
  filtersTitle,
  parseBallot,
  parseExplore,
  resolveQuery,
  suggestQuery,
  titlePattern,
} from "../app/lib/explore";
import type { ExploreFilters } from "../app/server/ballot";

const parse = (qs: string) =>
  parseExplore(new URL(`https://openboardroom.org/explore${qs}`));

const COMPANIES = [
  { ticker: "AAPL", name: "Apple" },
  { ticker: "BRK-B", name: "Berkshire Hathaway" },
  { ticker: "BRK-A", name: "Berkshire Hathaway" },
  { ticker: "MSFT", name: "Microsoft" },
  { ticker: "MS", name: "Morgan Stanley" },
  { ticker: "GOOG", name: "Alphabet" },
  { ticker: "T", name: "AT&T" },
];

describe("parseExplore", () => {
  it("defaults to everything, by latest filing", () => {
    expect(parse("")).toEqual({
      companies: [],
      forms: [],
      statuses: [],
      keywords: [],
      sort: "latest",
    });
  });

  it("upper-cases and deduplicates companies, in order", () => {
    expect(parse("?company=msft&company=AAPL&company=MSFT").companies).toEqual([
      "MSFT",
      "AAPL",
    ]);
  });

  it("accepts filing types and their aliases, in any case", () => {
    expect(
      parse("?form=Results&form=DEF%2014A&form=8-K&form=proxy").forms,
    ).toEqual(["results", "proxy"]);
    expect(parse("?form=def+14a").forms).toEqual(["proxy"]);
  });

  it("drops values it doesn't know", () => {
    expect(
      parse("?company=NOPE%20%3Cb%3E&company=&form=bogus&sort=weird"),
    ).toEqual({
      companies: [],
      forms: [],
      statuses: [],
      keywords: [],
      sort: "latest",
    });
    expect(parse(`?company=${"A".repeat(50)}`).companies).toEqual([]);
  });

  it("reads sort", () => {
    expect(parse("?sort=az").sort).toBe("az");
    expect(parse("?sort=AZ").sort).toBe("latest");
  });

  it("round-trips with exploreHref", () => {
    const f = {
      companies: ["MSFT", "BRK-B"],
      statuses: [] as ("withdrawn" | "active" | "pending" | "closed")[],
      keywords: [] as string[],
      forms: ["results", "proxy"] as ("proxy" | "results")[],
      sort: "az" as const,
    };
    expect(parse(exploreHref(f).replace("/explore", ""))).toEqual(f);
    expect(exploreHref(f)).toBe(
      "/explore?company=MSFT&company=BRK-B&form=results&form=proxy&sort=az",
    );
  });

  it("writes the bare address for no filters", () => {
    expect(
      exploreHref({
        companies: [],
        forms: [],
        statuses: [],
        keywords: [],
        sort: "latest",
      }),
    ).toBe("/explore");
  });
});

describe("exactMatch", () => {
  const m = (q: string) => exactMatch(q, COMPANIES);

  it("matches an exact ticker in any case, ahead of longer ones", () => {
    expect(m("msft")).toEqual({ kind: "company", ticker: "MSFT" });
    expect(m("ms")).toEqual({ kind: "company", ticker: "MS" });
  });
  it("matches a whole company name, ignoring case and spacing", () => {
    expect(m("  Microsoft  ")).toEqual({ kind: "company", ticker: "MSFT" });
    expect(m("morgan   STANLEY")).toEqual({ kind: "company", ticker: "MS" });
  });
  it("gives a shared name to the shorter ticker, then alphabetical", () => {
    expect(m("berkshire hathaway")).toEqual({
      kind: "company",
      ticker: "BRK-A",
    });
  });
  it("matches filing-type aliases", () => {
    expect(m("8-K")).toEqual({ kind: "form", form: "results" });
    expect(m("proxy")).toEqual({ kind: "form", form: "proxy" });
    expect(m("DEF 14A")).toEqual({ kind: "form", form: "proxy" });
    expect(m(" Results ")).toEqual({ kind: "form", form: "results" });
  });
  it("matches nothing partial", () => {
    for (const q of ["MSF", "App", "energy", "pay", "hathaway", "brk"]) {
      expect(m(q)).toBeNull();
    }
  });
  it("returns null for blank text", () => {
    expect(m("")).toBeNull();
    expect(m("   ")).toBeNull();
  });
});

describe("titlePattern", () => {
  it("anchors a keyword that starts with a letter or digit at a word start", () => {
    expect(titlePattern("clima")).toBe("\\mclima");
    expect(titlePattern("1b")).toBe("\\m1b");
    expect(titlePattern("élec")).toBe("\\mélec");
  });
  it("anchors only the first word of several", () => {
    expect(titlePattern("climate risk")).toBe("\\mclimate risk");
  });
  it("escapes every character that isn't a letter, digit or space", () => {
    expect(titlePattern("u.s.")).toBe("\\mu\\.s\\.");
    expect(titlePattern("a\\b")).toBe("\\ma\\\\b");
    expect(titlePattern("c*+?|^$")).toBe("\\mc\\*\\+\\?\\|\\^\\$");
    expect(titlePattern("x([{")).toBe("\\mx\\(\\[\\{");
    expect(titlePattern("50%_")).toBe("\\m50\\%\\_");
  });
  it("leaves a keyword that starts with a symbol unanchored", () => {
    expect(titlePattern("-pay")).toBe("\\-pay");
    expect(titlePattern("(a)")).toBe("\\(a\\)");
    expect(titlePattern("_x")).toBe("\\_x");
  });
});

describe("suggestQuery", () => {
  const s = (q: string, limit?: number) => suggestQuery(q, COMPANIES, limit);

  it("suggests MSFT first for MSF", () => {
    expect(s("MSF")[0]).toEqual({
      kind: "company",
      ticker: "MSFT",
      name: "Microsoft",
    });
  });

  it("puts a filing type first, then companies", () => {
    expect(s("results")).toEqual([{ kind: "form", form: "results" }]);
    expect(s("8-k")[0]).toEqual({ kind: "form", form: "results" });
  });

  it("orders exact ticker, ticker prefix, name prefix, name substring", () => {
    const tickers = (q: string, limit?: number) =>
      s(q, limit).flatMap((x) => (x.kind === "company" ? [x.ticker] : []));
    expect(tickers("ms")).toEqual(["MS", "MSFT"]);
    // "a" also suggests the Active status first; companies follow in order.
    expect(s("a")[0]).toEqual({ kind: "status", status: "active" });
    expect(tickers("a", 4)).toEqual(["AAPL", "T", "GOOG"]);
  });

  it("lists each company once, even when several tests match it", () => {
    const tickers = s("a").map((x) => (x.kind === "company" ? x.ticker : ""));
    expect(new Set(tickers).size).toBe(tickers.length);
  });

  it("returns nothing for blank text or no match, and respects the limit", () => {
    expect(s("")).toEqual([]);
    expect(s("   ")).toEqual([]);
    expect(s("zzz")).toEqual([]);
    expect(s("b", 1)).toHaveLength(1);
  });

  it("still suggests from partial text", () => {
    expect(s("App")[0]).toMatchObject({ kind: "company", ticker: "AAPL" });
    expect(s("hath")[0]).toMatchObject({ kind: "company", ticker: "BRK-A" });
  });
});

describe("addMatch", () => {
  const base: ExploreFilters = {
    companies: ["AAPL"],
    forms: [],
    statuses: [],
    keywords: [],
    sort: "az",
  };
  it("adds a company or filing type once and keeps the rest", () => {
    expect(addMatch(base, { kind: "company", ticker: "MSFT" })).toEqual({
      companies: ["AAPL", "MSFT"],
      forms: [],
      statuses: [],
      keywords: [],
      sort: "az",
    });
    expect(
      addMatch(base, { kind: "company", ticker: "AAPL" }).companies,
    ).toEqual(["AAPL"]);
    expect(addMatch(base, { kind: "form", form: "proxy" }).forms).toEqual([
      "proxy",
    ]);
  });
});

const NONE: ExploreFilters = {
  companies: [],
  forms: [],
  statuses: [],
  keywords: [],
  sort: "latest",
};

describe("statuses and keywords in the address", () => {
  it("keeps known statuses once, in any case", () => {
    expect(
      parse("?status=pending&status=bogus&status=PENDING").statuses,
    ).toEqual(["pending"]);
  });
  it("tidies keywords, drops short ones and repeats", () => {
    expect(
      parse("?keyword=%20Climate%20%20risk&keyword=climate%20RISK&keyword=a")
        .keywords,
    ).toEqual(["Climate risk"]);
  });
  it("keeps at most five keywords, each at most 200 characters", () => {
    const seven = ["aa", "bb", "cc", "dd", "ee", "ff", "gg"]
      .map((k) => `keyword=${k}`)
      .join("&");
    expect(parse(`?${seven}`).keywords).toEqual(["aa", "bb", "cc", "dd", "ee"]);
    expect(parse(`?keyword=${"x".repeat(300)}`).keywords[0]).toHaveLength(200);
  });
  it("writes every kind in order and round-trips", () => {
    const f: ExploreFilters = {
      companies: ["MSFT"],
      forms: ["results"],
      statuses: ["closed"],
      keywords: ["climate"],
      sort: "az",
    };
    expect(exploreHref(f)).toBe(
      "/explore?company=MSFT&form=results&status=closed&keyword=climate&sort=az",
    );
    expect(parse(exploreHref(f).replace("/explore", ""))).toEqual(f);
  });
});

describe("exact statuses and filing types", () => {
  const withActive = [...COMPANIES, { ticker: "ACTV", name: "Active" }];
  const m = (q: string) => exactMatch(q, withActive);
  it("matches status words, ahead of a company with the same name", () => {
    expect(m("Pending")).toEqual({ kind: "status", status: "pending" });
    expect(m(" closed ")).toEqual({ kind: "status", status: "closed" });
    expect(m("active")).toEqual({ kind: "status", status: "active" });
  });
  it("matches the wider filing-type aliases", () => {
    expect(m("def14a")).toEqual({ kind: "form", form: "proxy" });
    expect(m("proxy statement")).toEqual({ kind: "form", form: "proxy" });
    expect(m("vote results")).toEqual({ kind: "form", form: "results" });
    expect(m("8-K/A")).toEqual({ kind: "form", form: "results" });
  });
});

describe("suggestions for filing types and statuses", () => {
  const s = (q: string) => suggestQuery(q, COMPANIES);
  it("suggests filing types from a prefix of any alias", () => {
    expect(s("pro")[0]).toEqual({ kind: "form", form: "proxy" });
    expect(s("8-k/")[0]).toEqual({ kind: "form", form: "results" });
    expect(s("vote r")[0]).toEqual({ kind: "form", form: "results" });
  });
  it("suggests statuses after filing types and before companies", () => {
    const p = s("p");
    expect(p[0]).toEqual({ kind: "form", form: "proxy" });
    expect(p[1]).toEqual({ kind: "status", status: "pending" });
    expect(p.slice(2).every((x) => x.kind === "company")).toBe(true);
    expect(s("pe")[0]).toEqual({ kind: "status", status: "pending" });
  });
  it("suggests each filing type once", () => {
    expect(s("r").filter((x) => x.kind === "form")).toHaveLength(1);
  });
});

describe("addKeyword and status tags", () => {
  it("adds a tidy keyword once, and refuses short ones", () => {
    expect(addKeyword(NONE, "a")).toBe(NONE);
    const one = addKeyword(NONE, "  Climate ");
    expect(one.keywords).toEqual(["Climate"]);
    expect(addKeyword(one, "climate")).toBe(one);
  });
  it("stops at five keywords", () => {
    let f = NONE;
    for (const k of ["aa", "bb", "cc", "dd", "ee", "ff"]) f = addKeyword(f, k);
    expect(f.keywords).toEqual(["aa", "bb", "cc", "dd", "ee"]);
  });
  it("adds a status tag once", () => {
    const f = addMatch(NONE, { kind: "status", status: "pending" });
    expect(addMatch(f, { kind: "status", status: "pending" }).statuses).toEqual(
      ["pending"],
    );
  });
});

describe("keyword cleaning", () => {
  it("drops control characters", () => {
    expect(parse("?keyword=ab%00cd").keywords).toEqual(["abcd"]);
  });
  it("keeps tabs and newlines as spaces between words", () => {
    expect(parse("?keyword=say%09on%0Apay").keywords).toEqual(["say on pay"]);
  });
  it("never leaves a space where the 200-character cut lands", () => {
    const k = parse(`?keyword=${"x".repeat(199)}%20yy`).keywords[0] ?? "";
    expect(k).toBe("x".repeat(199));
  });
});

describe("Ballot filters", () => {
  const u = (qs: string) => new URL(`https://openboardroom.org/ballot${qs}`);
  it("keeps companies and keywords only", () => {
    expect(
      parseBallot(
        u(
          "?company=aapl&company=AAPL&keyword=Climate&form=proxy&status=active&sort=az&company=bad!",
        ),
      ),
    ).toEqual({ companies: ["AAPL"], keywords: ["Climate"] });
  });
  it("writes company, keyword, then page, leaving out page 1", () => {
    expect(ballotHref({ companies: [], keywords: [] })).toBe("/ballot");
    expect(ballotHref({ companies: [], keywords: [] }, 1)).toBe("/ballot");
    expect(
      ballotHref({ companies: ["AAPL"], keywords: ["Climate Risk"] }, 2),
    ).toBe("/ballot?company=AAPL&keyword=Climate+Risk&page=2");
  });
  it("round-trips", () => {
    const f = { companies: ["BRK-B", "AAPL"], keywords: ["report", "China"] };
    expect(parseBallot(u(ballotHref(f).slice("/ballot".length)))).toEqual(f);
  });
});

describe("company-only matching", () => {
  const cos = [{ ticker: "AAPL", name: "Apple" }];
  it("treats filing types and statuses as text", () => {
    expect(exactMatch("proxy", cos, ["company"])).toBeNull();
    expect(exactMatch("active", cos, ["company"])).toBeNull();
    expect(exactMatch("aapl", cos, ["company"])).toEqual({
      kind: "company",
      ticker: "AAPL",
    });
  });
  it("leaves companies out when the kinds do", () => {
    expect(exactMatch("aapl", cos, ["form", "status"])).toBeNull();
    expect(suggestQuery("a", cos, 8, ["status"])).toEqual([
      { kind: "status", status: "active" },
    ]);
  });
  it("suggests companies only", () => {
    expect(suggestQuery("a", cos, 8, ["company"]).map((s) => s.kind)).toEqual([
      "company",
    ]);
    // "active" is a status, so the default kinds suggest it.
    expect(suggestQuery("a", cos).map((s) => s.kind)).toContain("status");
  });
});

describe("resolveQuery", () => {
  const none = asSearch({ companies: [], keywords: [] });
  const cos = [{ ticker: "AAPL", name: "Apple" }];
  it("does nothing without text", () => {
    expect(resolveQuery(none, "", cos)).toEqual({
      redirect: null,
      keywordsFull: false,
      tooShort: false,
    });
  });
  it("turns a company name into a company tag", () => {
    expect(resolveQuery(none, "apple", cos, ["company"])).toEqual({
      redirect: { ...none, companies: ["AAPL"] },
    });
  });
  it("turns other text into a keyword", () => {
    expect(resolveQuery(none, "proxy", cos, ["company"])).toEqual({
      redirect: { ...none, keywords: ["proxy"] },
    });
  });
  it("stays, saying so, on too-short text or a sixth keyword", () => {
    expect(resolveQuery(none, "a", cos)).toEqual({
      redirect: null,
      keywordsFull: false,
      tooShort: true,
    });
    const five = { ...none, keywords: ["aa", "bb", "cc", "dd", "ee"] };
    expect(resolveQuery(five, "ff", cos)).toEqual({
      redirect: null,
      keywordsFull: true,
      tooShort: false,
    });
  });
  it("drops a repeated keyword by redirecting to the same filters", () => {
    const one = { ...none, keywords: ["report"] };
    expect(resolveQuery(one, "Report", cos)).toEqual({ redirect: one });
  });
});

describe("BALLOT_SEARCH", () => {
  it("writes Ballot addresses, leaving out what Ballot can't filter by", () => {
    expect(
      BALLOT_SEARCH.href({
        companies: ["AAPL"],
        forms: ["proxy"],
        statuses: ["active"],
        keywords: ["report"],
        sort: "az",
      }),
    ).toBe("/ballot?company=AAPL&keyword=report");
  });
  it("reads a Ballot address into the search box's shape", () => {
    expect(
      BALLOT_SEARCH.parse(
        new URL(
          "https://openboardroom.org/ballot?company=AAPL&status=active&page=2",
        ),
      ),
    ).toEqual({
      companies: ["AAPL"],
      forms: [],
      statuses: [],
      keywords: [],
      sort: "latest",
    });
  });
});

describe("filtersTitle", () => {
  it("names every tag in the order they show, keywords quoted", () => {
    expect(
      filtersTitle({
        companies: ["AAPL", "BRK-B"],
        forms: ["results"],
        statuses: ["active"],
        keywords: ["climate"],
        sort: "az",
      }),
    ).toBe("AAPL, BRK-B, Results, Active, “climate”");
    expect(filtersTitle(asSearch({ companies: [], keywords: [] }))).toBe("");
  });
});
