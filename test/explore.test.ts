import { describe, expect, it } from "vitest";
import { exploreHref, matchQuery, parseExplore } from "../app/lib/explore";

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
