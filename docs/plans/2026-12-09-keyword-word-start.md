# Keywords Match at the Start of a Word (BR-73) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Explore keyword matches a proposal title only where a word starts, so "ai" stops finding "chair" and "climate" stops finding "acclimate".

**Architecture:** A pure function in `app/lib/explore.ts` turns a keyword into a Postgres regular expression, either anchored at a word start (`\m`) or, for a keyword that starts with a symbol, unanchored. It replaces `likePattern`. `loadItems` (`app/server/ballot.ts`) filters with `title ~* <pattern>` in place of `title ilike <pattern>`.

**Tech Stack:** React Router v7, TypeScript strict, Kysely `sql` template (bound parameters), Postgres 17 regular expressions (ARE), Vitest, pnpm.

**Spec:** `architecture/docs/specs/2026-12-09-keyword-word-start-design.md` (approved 2026-12-09). Issue: OpenBoardroom/architecture#73.

## Global Constraints

- **Word start:** the start of the title, or after any character that isn't a letter, digit or underscore. Matching ignores case (`~*`), and prefixes count.
- **Escaping:** every character but a Unicode letter, digit or white space gets a backslash before it. In a Postgres ARE, a backslash before a non-alphanumeric character makes that character literal.
- **The anchor:** `\m` is added only when the keyword's first character is a Unicode letter or digit (`/^[\p{L}\p{N}]/u`). Otherwise the keyword matches anywhere (spec goal 3, including a leading `_`).
- **The keyword is a bound parameter,** never spliced into SQL text.
- **No other changes:** the AND of keywords, the company, status and filing-type filters, the ordering, the 2-character minimum, the 5-keyword limit and all copy stay as they are.

## Review Focus

1. **Regex characters typed by a reader** (`.`, `*`, `+`, `?`, `|`, `[`, `(`, `{`, `^`, `$`, `\`) must match only themselves and never make the query fail. Covered by Task 1's escaping tests and Task 2's "regex characters are literal" test.
2. **A keyword starting with a symbol** ("-pay") must still find titles, and must not return nothing. Covered by Task 2.
3. **A multi-word keyword** must anchor only its first word. Covered by Tasks 1 and 2 ("s and costs" finds nothing, "costs of" still finds COST 4).
4. **A 200-character keyword** must not error. Covered by Task 2.
5. **Accented letters** ("élec" finding "Électricité") depend on the production database's locale. The seed has no such title, so this is checked by hand on production (Task 3).

---

### Task 1: `titlePattern`

**Files:**
- Modify: `app/lib/explore.ts:159-162` (replace `likePattern`)
- Test: `test/explore.test.ts:130-137` (replace the `likePattern` block)

**Interfaces:**
- Produces: `export function titlePattern(text: string): string`, a Postgres ARE for `title ~* …`.

- [ ] **Step 1: Write the failing tests.** Replace the `likePattern` import and its `describe` block with:

```ts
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
```

- [ ] **Step 2: Run it.** `pnpm vitest run test/explore.test.ts`. Expected: FAIL, `titlePattern` is not exported.

- [ ] **Step 3: Implement `titlePattern(text: string): string`** in `app/lib/explore.ts`, per the Escaping and Anchor constraints. Replace `likePattern` and its doc comment. The new doc comment says why the escape is safe: in an ARE, a backslash before a non-alphanumeric character is a literal.

- [ ] **Step 4: Run it.** `pnpm vitest run test/explore.test.ts`. Expected: PASS. `pnpm tsc -b` will fail in `app/server/ballot.ts` until Task 2, which is expected.

- [ ] **Step 5: Commit** together with Task 2. Don't commit a branch that doesn't typecheck.

### Task 2: `loadItems` matches at word starts

**Files:**
- Modify: `app/server/ballot.ts:3` (import), `:426-431` (doc comment: "every keyword at the start of a word in the title"), `:442-444`
- Test: `test/ballot.integration.test.ts:212-237`

**Interfaces:**
- Consumes: `titlePattern` from Task 1.

- [ ] **Step 1: Write the failing integration tests.** Rename "finds titles containing the text…" to "finds titles with a word starting with the text, newest meeting first". Its assertions stay. Add the following, using the seeded titles:

```ts
it("matches only where a word starts", async () => {
  // "Climate", "Related": inside words, so no longer found.
  expect((await items({ keywords: ["limate"] })).rows).toEqual([]);
  expect((await items({ keywords: ["elated"] })).rows).toEqual([]);
  // "s and costs" starts inside "Risks".
  expect((await items({ keywords: ["s and costs"] })).rows).toEqual([]);
  expect(ids(await items({ keywords: ["costs of"] }))).toEqual(["COST 4"]);
});

it("treats a hyphen as a word break", async () => {
  // "Advisory Vote on the Frequency of Say-on-Pay Votes"
  const pay = ids(await items({ keywords: ["pay"] }));
  expect(pay.length).toBeGreaterThan(0);
  expect(ids(await items({ keywords: ["-pay"] }))).toEqual(pay);
});

it("treats regular-expression characters literally", async () => {
  for (const k of ["c.imate", "clim.*", "costs?", "risks|china", "[c]limate", "^report", "report$", "\\mreport", "(report)", "re{1}port"]) {
    expect((await items({ keywords: [k] })).rows, k).toEqual([]);
  }
});

it("handles a 200-character keyword", async () => {
  expect((await items({ keywords: ["r".repeat(200)] })).rows).toEqual([]);
});
```

Keep "searches wildcards literally" (`"__"`, `"%%"`) as it is.

- [ ] **Step 2: Run it.** `pnpm exec sh scripts/e2e-db.sh`, then `BALLOT_TEST_DATABASE_URL=postgres://web_ro:web_ro_local@127.0.0.1:5432/openboardroom?sslmode=disable pnpm vitest run test/ballot.integration.test.ts`. Expected: FAIL on "limate", "elated" and "s and costs", which `ilike` still finds. The suite must actually run, not be skipped.

- [ ] **Step 3: Implement.** In `loadItems`, replace the `ilike … escape` condition with ``sql<boolean>`title ~* ${titlePattern(k)}` ``, and update the import and the doc comment.

- [ ] **Step 4: Run it.** Same command as Step 2. Expected: PASS, every test in the file. Then run `pnpm test`, `pnpm typecheck` and `pnpm biome check`. Expected: all green, with coverage no lower than on `main`.

- [ ] **Step 5: Commit** (Tasks 1 and 2):

```bash
git add app/lib/explore.ts app/server/ballot.ts test/explore.test.ts test/ballot.integration.test.ts
git commit -m "[BR-73] NEW: Match Explore keywords at the start of a word"
```

### Task 3: Production check (by hand, recorded in the PR)

No code. Quinn runs this read-only `select`, connected to production as `web_ro`, because the production URL never enters the transcript:

```sql
select 'Électricité' ~* '\mélec' as accented,
       'chair' ~* '\mai' as inside_word,
       'Say-on-Pay' ~* '\mpay' as after_hyphen;
```

Expected: `t | f | t`. Record the result in the PR. If `accented` is `f`, add a note to the issue. It doesn't block the PR, because current titles are English.
