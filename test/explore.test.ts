import { describe, expect, it } from "vitest";
import {
  addMatch,
  exploreHref,
  matchQuery,
  parseExplore,
  suggestQuery,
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
    expect(parse("")).toEqual({ companies: [], forms: [], sort: "latest" });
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
    ).toEqual({ companies: [], forms: [], sort: "latest" });
    expect(parse(`?company=${"A".repeat(50)}`).companies).toEqual([]);
  });

  it("reads sort", () => {
    expect(parse("?sort=az").sort).toBe("az");
    expect(parse("?sort=AZ").sort).toBe("latest");
  });

  it("round-trips with exploreHref", () => {
    const f = {
      companies: ["MSFT", "BRK-B"],
      forms: ["results", "proxy"] as ("proxy" | "results")[],
      sort: "az" as const,
    };
    expect(parse(exploreHref(f).replace("/explore", ""))).toEqual(f);
    expect(exploreHref(f)).toBe(
      "/explore?company=MSFT&company=BRK-B&form=results&form=proxy&sort=az",
    );
  });

  it("writes the bare address for no filters", () => {
    expect(exploreHref({ companies: [], forms: [], sort: "latest" })).toBe(
      "/explore",
    );
  });
});

describe("matchQuery", () => {
  const m = (q: string) => matchQuery(q, COMPANIES);

  it("completes a ticker prefix", () => {
    expect(m("MSF")).toEqual({ kind: "company", ticker: "MSFT" });
  });
  it("matches an exact ticker in any case, ahead of longer ones", () => {
    expect(m("msft")).toEqual({ kind: "company", ticker: "MSFT" });
    expect(m("ms")).toEqual({ kind: "company", ticker: "MS" });
  });
  it("matches filing-type aliases before tickers", () => {
    expect(m("8-K")).toEqual({ kind: "form", form: "results" });
    expect(m("proxy")).toEqual({ kind: "form", form: "proxy" });
    expect(m("def 14a")).toEqual({ kind: "form", form: "proxy" });
    expect(m(" Results ")).toEqual({ kind: "form", form: "results" });
  });
  it("gives a prefix tie to the shorter ticker, then alphabetical", () => {
    expect(m("brk")).toEqual({ kind: "company", ticker: "BRK-A" });
  });
  it("matches a name prefix, then a name substring", () => {
    expect(m("apple")).toEqual({ kind: "company", ticker: "AAPL" });
    expect(m("hathaway")).toEqual({ kind: "company", ticker: "BRK-A" });
    expect(m("stanley")).toEqual({ kind: "company", ticker: "MS" });
  });
  it("returns null for nothing, and for blank text", () => {
    expect(m("zzz")).toBeNull();
    expect(m("   ")).toBeNull();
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
    expect(
      s("ms").map((x) => (x.kind === "company" ? x.ticker : x.form)),
    ).toEqual(["MS", "MSFT"]);
    expect(
      s("a", 3).map((x) => (x.kind === "company" ? x.ticker : x.form)),
    ).toEqual(["AAPL", "T", "GOOG"]);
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

  it("always starts with what matchQuery would add", () => {
    for (const q of [
      "MSF",
      "ms",
      "a",
      "apple",
      "BRK",
      "berk",
      "hath",
      "8-K",
      "DEF 14A",
      "Proxy",
      "t",
      "zzz",
      "",
    ]) {
      const first = s(q)[0] ?? null;
      const match = matchQuery(q, COMPANIES);
      if (!match) expect(first).toBeNull();
      else if (match.kind === "form")
        expect(first).toEqual({ kind: "form", form: match.form });
      else
        expect(first).toMatchObject({ kind: "company", ticker: match.ticker });
    }
  });
});

describe("addMatch", () => {
  const base: ExploreFilters = { companies: ["AAPL"], forms: [], sort: "az" };
  it("adds a company or filing type once and keeps the rest", () => {
    expect(addMatch(base, { kind: "company", ticker: "MSFT" })).toEqual({
      companies: ["AAPL", "MSFT"],
      forms: [],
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
