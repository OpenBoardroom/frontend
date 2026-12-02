# Database Connection: Frontend Part (BR-47) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Worker a read-only, typed database client through Hyperdrive. When the database can't be reached it gives a typed "unavailable" result rather than an error. A `/healthz/db` endpoint proves the connection.

**Architecture:**
- The backend's `schema.sql` is vendored with its source commit, and CI checks it against the backend.
- Kysely types are generated from it, limited to the public views, and checked for drift in CI.
- A small `query()` wrapper turns any failure or timeout into `{ ok: false, reason: "unavailable" }`.

**Tech Stack:**
- React Router v7 on Cloudflare Workers
- Kysely with `kysely-postgres-js` and `postgres` (postgres.js) over Hyperdrive, with `nodejs_compat`
- `kysely-codegen`
- Vitest, Biome, pnpm, and GitHub Actions with a `postgres:17` service

**Spec:** `architecture/docs/specs/2026-12-01-production-database-design.md` (approved 2026-12-01); ADR-0005. Sibling plans: `infrastructure/docs/plans/2026-12-01-production-database.md` (produces the Hyperdrive ID; Task 4 here waits for it) and `backend/docs/plans/2026-12-01-production-database.md`.

## Global Constraints

- **The Worker reads only the public views** (`published_*` and `public_corrections`), as `web_ro`. It never writes.
- **The database host never appears in this repo.** Production reaches it through the Hyperdrive binding `HYPERDRIVE`; development uses a `localConnectionString` pointing at the local Compose database as `web_ro`.
- **Failure handling:**
  - Any database failure, or a timeout over 3,000 ms **[Claude's call]**, becomes `{ ok: false, reason: "unavailable" }`.
  - Only the error's class is logged, never a message that could hold a connection string.
- **`/healthz/db`** returns only `ok` (200) or `unavailable` (503), with `Cache-Control: no-store`.
- **PR previews share production** through the same binding.
- **Commits:** `[BR-47] TYPE: message`, on `task/BR-47`. Dependencies are pinned exactly, as the repo already does.

## Review Focus

1. **A slow database** (Crunchy Bridge reachable but slow, or a Hyperdrive cold connection): the page returns within about 3 seconds with "unavailable", not after the Worker's own limit. Test in Task 2.
2. **An error carrying a connection string:** nothing past the error's class reaches the logs. Test in Task 2.
3. **The backend changes a view:** CI fails until `db/schema.sql`, its source commit and the generated types are updated together. Test in Task 1.
4. **`web_ro` reaching a base table:** refused, proved against a real `postgres:17`. Test in Task 3.
5. **`/healthz/db` cached by Cloudflare or a browser:** it never is. Test in Task 3.

---

### Task 1: Vendored schema, drift check, and generated types

**Files:**
- Create:
  - `db/schema.sql`: copied from `backend/db/schema.sql` at the backend's `main` head after the backend BR-47 PR merges
  - `db/schema.source`: that commit's 40-character SHA
  - `scripts/db-types.sh`: starts `postgres:17` in Docker, creates `pipeline_rw` and `web_ro`, loads `db/schema.sql`, then runs `kysely-codegen --dialect postgres --include-pattern "public.(published_*|public_corrections)" --out-file app/server/db/schema.ts`
  - `app/server/db/schema.ts` (generated, committed)
- Modify:
  - `package.json`: add `db:types` and the dependencies
  - `.github/workflows/ci.yml`: a `schema` job with a `postgres:17` service
- Test: `test/schema.test.ts`

**Interfaces:**
- **Produces:** the type `DB` from `app/server/db/schema.ts`, with keys for every public view only (e.g. `published_ballot_items`).

- [ ] **Step 1: Write the failing tests:**
  - `schema.source is a commit SHA`: it matches `/^[0-9a-f]{40}\n?$/`.
  - `schema copy defines the public views`: `db/schema.sql` contains `CREATE VIEW public.published_ballot_items`.
  - `generated types cover only public views` (Review Focus 3): every key of `DB`, read from `schema.ts` text, starts with `published_` or is `public_corrections`.
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL.
- [ ] **Step 3: Implement the files.** The CI `schema` job:
  1. `curl -fsSL https://raw.githubusercontent.com/OpenBoardroom/backend/$(cat db/schema.source)/db/schema.sql | diff - db/schema.sql`
  2. Run `scripts/db-types.sh` against the service.
  3. `git diff --exit-code app/server/db/schema.ts`
- [ ] **Step 4: Run** `pnpm test && pnpm check`, and `pnpm db:types` locally to confirm the output is unchanged. Expected: PASS.
- [ ] **Step 5: Commit** `[BR-47] NEW: vendor the backend schema and generate view types`.

### Task 2: The database client and the unavailable result

**Files:**
- Create: `app/server/db/client.ts`
- Modify: `wrangler.jsonc`: add `"compatibility_flags": ["nodejs_compat"]` (no binding yet; Task 4 adds it)
- Test: `test/db-client.test.ts`

**Interfaces:**
- **Produces:**
  - `type DbResult<T> = { ok: true; value: T } | { ok: false; reason: "unavailable" }`
  - `createDb(connectionString: string): Kysely<DB>`: postgres.js with `max: 5`, `fetch_types: false`, and `prepare: false` for Hyperdrive **(verify against the Hyperdrive docs)**
  - `query<T>(db: Kysely<DB>, run: (db: Kysely<DB>) => Promise<T>, timeoutMs = 3000, log: (cls: string) => void = console.error): Promise<DbResult<T>>`
  - `dbFromEnv(env: Env): Kysely<DB>`, which uses `env.HYPERDRIVE.connectionString`

- [ ] **Step 1: Write the failing tests:**
  - `returns ok with the value`
  - `turns a thrown error into unavailable`
  - `times out after timeoutMs` (Review Focus 1): `run` never resolves, `timeoutMs = 50`, and the result is unavailable within 200 ms (fake timers allowed).
  - `logs only the error class` (Review Focus 2): with an error message containing `postgres://web_ro:secret@host/db`, `log` is called with `"Error"` and nothing containing `secret`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** `client.ts`.
- [ ] **Step 4: Run** `pnpm test && pnpm check`. Expected: PASS, with coverage of `app/server/**` at 80% or more.
- [ ] **Step 5: Commit** `[BR-47] NEW: add a read-only database client that fails soft`.

### Task 3: `/healthz/db`, and proof of the role's limits

**Files:**
- Create:
  - `app/server/healthz.ts`
  - `test/db.integration.test.ts`, which runs only when `TEST_DATABASE_URL` is set (CI's `schema` job sets it)
- Modify: `app/server/dispatch.ts`: route `GET /healthz/db` before React Router
- Test: `test/healthz.test.ts`

**Interfaces:**
- **Consumes:** `query`, `dbFromEnv` (Task 2).
- **Produces:**
  - `healthz(env: Env, deps?: { query?: typeof query; db?: (env: Env) => Kysely<DB> }): Promise<Response>`
  - It runs `select 1 as one from published_meetings limit 1`, then returns `"ok"` with 200, or `"unavailable"` with 503.
  - Both carry `Cache-Control: no-store` and `content-type: text/plain`.

- [ ] **Step 1: Write the failing tests:**
  - `healthz ok` and `healthz unavailable` (with injected `query`).
  - `healthz is never cached` (Review Focus 5): both responses carry `Cache-Control: no-store`.
  - `dispatch routes /healthz/db`.
  - Integration, as `web_ro` against the service database (Review Focus 4):
    - `select` from `published_ballot_items` succeeds.
    - `select` from `ballot_items` fails with code `42501`.
    - An `insert` into `published_ballot_items` fails.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** `healthz.ts` and the dispatch route.
- [ ] **Step 4: Run** `pnpm test && pnpm check && pnpm e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `[BR-47] NEW: add a database health check and prove web_ro's limits`.

### Task 4: The Hyperdrive binding (after the infrastructure plan's first apply)

**Files:**
- Modify:
  - `wrangler.jsonc`: add `"hyperdrive": [{ "binding": "HYPERDRIVE", "id": "<hyperdrive_id from the Pulumi output>", "localConnectionString": "postgres://web_ro:web_ro_local@127.0.0.1:5432/openboardroom?sslmode=disable" }]`
  - `worker-configuration.d.ts` (regenerated by `wrangler types`)
  - `README.md`: the connection, and the runbooks link

- [ ] **Step 1:** Confirm the infrastructure PR is merged and `pulumi up` has run, and take `hyperdrive_id` from its output. Stop and ask Quinn if it isn't available.
- [ ] **Step 2:** Add the binding, then run `pnpm typecheck && pnpm test`. Expected: PASS.
- [ ] **Step 3:** Run `pnpm dev`, with the local Compose database up, and check that `curl localhost:5173/healthz/db` prints `ok`. Stop the database and check that it prints `unavailable` with 503.
- [ ] **Step 4: Commit** `[BR-47] NEW: bind the Worker to production Postgres through Hyperdrive`.
- [ ] **Step 5:** After Quinn merges and CI deploys, check that `https://openboardroom.org/healthz/db` prints `ok`, and record it in the PR.
