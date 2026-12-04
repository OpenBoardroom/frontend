# OpenBoardroom frontend

The public website for [OpenBoardroom](https://openboardroom.org): a React Router v7 app on Cloudflare Workers. Design and plan: see `docs/` and the [deploy spec](https://github.com/OpenBoardroom/architecture/blob/main/docs/specs/2026-11-21-frontend-deploy-and-holding-page-design.md).

## Pages

| Route      | What it shows                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- |
| `/`        | About: the mission, how it works, three example proposals, and the status panel (a progress strip and recent commits)  |
| `/ballot`  | Ballot: in development. It will show the items on S&P 100 companies' upcoming ballots                                  |
| `/explore` | Explore: in development. The search box in the bar sends `/explore?q=…`; the page echoes the query until search exists |
| `/roadmap` | Roadmap: every milestone, why it matters, and when, by proxy season                                                    |
| `/season`  | Redirects permanently to `/ballot`, the view's first address                                                           |

Every page has the bar (`app/components/SiteHeader.tsx`): About, Ballot, Explore, Roadmap, and search, with a `<details>` menu on phones. It works without JavaScript.

### Milestones

The roadmap and the status panel read one list, `app/content/milestones.ts`, edited by PR. Each milestone has a title, a status (`done`, `in-progress`, `next`, `later`), a sentence or two on why it matters to supporters and shareholders, and when. A done milestone gives its month and year ("November 2026"); a future one gives a proxy season ("before the 2027 proxy season", "during the 2027 season") or "later", never a date. `pnpm test` enforces that rule and that exactly one milestone is in progress. Copy is checked against the handbook's content-neutrality rules: it describes the organization's work and names no company. Page copy lives in `app/content/`. This season and Explore wait on pages that read the database ([Database](#database)).

## Commands

Node 24 (`.nvmrc`) and pnpm (`corepack enable`).

| Command        | What it does                                          |
| -------------- | ----------------------------------------------------- |
| `pnpm install` | Install dependencies and generate Worker types        |
| `pnpm dev`     | Dev server on localhost                               |
| `pnpm check`   | Biome, then `react-router typegen && tsc -b`          |
| `pnpm test`    | Vitest with coverage                                  |
| `pnpm build`   | Production build                                      |
| `pnpm preview` | Build, then serve the built Worker locally in workerd |
| `pnpm e2e`     | Build, then run the Playwright end-to-end tests       |

## Database

The Worker reads production Postgres (Crunchy Bridge) through the Hyperdrive binding `HYPERDRIVE` in `wrangler.jsonc`. It connects as `web_ro`, which can read only the public views (`published_*` and `public_corrections`). PR previews share the same binding. The database host never appears in this repository: the [infrastructure repo](https://github.com/OpenBoardroom/infrastructure) creates the Hyperdrive config, and its [runbooks](https://github.com/OpenBoardroom/infrastructure/tree/main/docs/runbooks) cover setup, backups, and moving hosts.

- **Locally,** `pnpm dev` connects instead to the backend's Compose database (`docker compose up -d` in `backend`) as `web_ro`.
- **`/healthz/db`** answers `ok` (200) or `unavailable` (503), never cached. Queries go through `query()` in `app/server/db/client.ts`: any database failure, or a query slower than 3 seconds, returns `{ ok: false, reason: "unavailable" }` rather than throwing.
- **Types** for the views are generated from the vendored `db/schema.sql` with `pnpm db:types`. CI fails if either drifts from the backend.

## Deploys

Only CI deploys. Do not run `wrangler deploy` by hand.

## CI and deploy credentials

Anyone with write access to the repo can open a same-repo PR whose code runs in CI with the preview token (`CLOUDFLARE_PREVIEW_TOKEN`). That token can upload Worker versions but has no DNS or route access. Fork PRs and Dependabot PRs get no preview. Only `main`, through the `production` environment, can reach the deploy token (`CLOUDFLARE_API_TOKEN`).

## Cutover (Quinn, after the PR merges)

1. Confirm the `deploy` job succeeded and openboardroom.org serves the new page.
2. In the old Pages project, remove the custom domains brdrmr.org and www.brdrmr.org. Merge the one-line PR that adds them to `wrangler.jsonc`; its deploy attaches them. brdrmr.org is unreachable for the minutes between these two steps.
3. Check every redirect host from §5.
4. Delete the old Pages project. Record the result on #19.

## License

| Paths                                                                                                                                   | License                                            | Text                                       |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------ |
| Code: everything not listed in another row                                                                                              | AGPL-3.0-only                                      | [`LICENSE`](LICENSE)                       |
| Docs: `docs/plans/`, `README.md`, `CLAUDE.md`                                                                                           | CC BY 4.0                                          | [`LICENSE-docs`](LICENSE-docs)             |
| Brand assets: `public/favicon.svg`, `public/favicon.png`, `public/og.png`, any apple-touch icon in `public/`, `app/components/Logo.tsx` | Not licensed; all rights reserved by Boardroom LLC | —                                          |
| Platform content: `app/content/`, `docs/design/`                                                                                        | CC BY-NC-SA 4.0 plus an additional permission      | [`LICENSE-content.md`](LICENSE-content.md) |

See [ADR-0002](https://github.com/OpenBoardroom/architecture/blob/main/docs/adr/0002-licensing.md) and the [licensing spec](https://github.com/OpenBoardroom/architecture/blob/main/docs/specs/2026-11-20-licensing-design.md).

Copyright is held by Boardroom LLC and will be assigned to the nonprofit.
