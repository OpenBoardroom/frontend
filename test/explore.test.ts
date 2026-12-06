import { describe, expect, it } from "vitest";
import {
  addMatch,
  exactMatch,
  exploreHref,
  likePattern,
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

describe("likePattern", () => {
  it("wraps the text for a contains match", () => {
    expect(likePattern("clima")).toBe("%clima%");
  });
  it("escapes the backslash and both wildcards", () => {
    expect(likePattern("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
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

  it("still suggests from partial text", () => {
    expect(s("App")[0]).toMatchObject({ kind: "company", ticker: "AAPL" });
    expect(s("hath")[0]).toMatchObject({ kind: "company", ticker: "BRK-A" });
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
