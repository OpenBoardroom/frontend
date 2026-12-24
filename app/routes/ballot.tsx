import { data, redirect } from "react-router";
import { BallotList } from "~/components/BallotList";
import { Pager } from "~/components/Pager";
import { ProposalList } from "~/components/ProposalList";
import { SearchFilters } from "~/components/SearchFilters";
import { Unavailable } from "~/components/Unavailable";
import { newYorkToday } from "~/lib/ballot";
import {
  asSearch,
  BALLOT_SEARCH,
  ballotHref,
  filtersTitle,
  parseBallot,
  resolveQuery,
} from "~/lib/explore";
import { canonicalUrl, searchQuery } from "~/lib/site";
import {
  BALLOT_PAGE_SIZE,
  type BallotFilters,
  type BallotRow,
  loadBallot,
  loadCompanies,
  loadUpcomingItems,
  pageHeaders,
  type UpcomingHit,
  withDb,
} from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import type { Route } from "./+types/ballot";

const NO_STORE = pageHeaders(false);
const NONE: BallotFilters = { companies: [], keywords: [] };

type Company = { ticker: string; name: string };
type Loaded = {
  rows: BallotRow[] | null;
  items: UpcomingHit[] | null;
  filters: BallotFilters;
  companies: Company[];
  tagged: Company[];
  page: number;
  pages: number;
  tooShort: boolean;
  keywordsFull: boolean;
};

const unavailable = (page: number) =>
  data<Loaded>(
    {
      rows: null,
      items: null,
      filters: NONE,
      companies: [],
      tagged: [],
      page,
      pages: 1,
      tooShort: false,
      keywordsFull: false,
    },
    { status: 503, headers: NO_STORE },
  );

/**
 * The tags (company, keyword) ride in the address with the page: the page
 * links, the canonical URL, the past-the-end redirect and the search form's
 * hidden inputs all build it with `ballotHref`. Page 1 with no tags is plain
 * /ballot, so the first page keeps one address.
 */
export async function loader({ context, request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  // Anything but a positive whole number means the first page. A huge one is
  // capped (it is past the end either way) to keep the query's offset sane.
  const asked = url.searchParams.get("page") ?? "";
  const page = /^[1-9][0-9]*$/.test(asked)
    ? Math.min(Number(asked), 1_000_000)
    : 1;
  const q = searchQuery(url);
  // One client for every read; a redirect thrown inside still closes it.
  return withDb(context.get(cloudflareContext), async (db) => {
    const parsed = parseBallot(url);
    const known = await loadCompanies(db);
    // Only company tags and typed text need the company list; without it the
    // plain list still shows, with no suggestions, for this visit only.
    if (!known.ok && (parsed.companies.length > 0 || q)) {
      return unavailable(page);
    }
    const companies = known.ok ? known.value : [];
    // A company tag that names no published company is dropped, not shown.
    const tagged = parsed.companies.flatMap((t) =>
      companies.filter((c) => c.ticker === t),
    );
    const filters: BallotFilters = {
      companies: tagged.map((c) => c.ticker),
      keywords: parsed.keywords,
    };

    // Typed text becomes a company or keyword tag, back on the first page.
    const resolved = resolveQuery(asSearch(filters), q, companies, ["company"]);
    if (resolved.redirect) {
      throw redirect(ballotHref(resolved.redirect), {
        status: 302,
        headers: NO_STORE,
      });
    }

    const today = newYorkToday();
    const found =
      filters.keywords.length > 0
        ? await loadUpcomingItems(db, filters, today, page).then((r) =>
            r.ok
              ? {
                  ok: true as const,
                  total: r.value.total,
                  rows: null,
                  items: r.value.rows,
                }
              : r,
          )
        : await loadBallot(db, today, page, filters.companies).then((r) =>
            r.ok
              ? {
                  ok: true as const,
                  total: r.value.total,
                  rows: r.value.rows,
                  items: null,
                }
              : r,
          );
    if (!found.ok) return unavailable(page);
    const pages = Math.max(1, Math.ceil(found.total / BALLOT_PAGE_SIZE));
    if (page > pages) {
      throw redirect(ballotHref(filters, pages), {
        status: 302,
        headers: NO_STORE,
      });
    }
    return data<Loaded>(
      {
        rows: found.rows,
        items: found.items,
        filters,
        companies,
        tagged,
        page,
        pages,
        tooShort: resolved.tooShort,
        keywordsFull: resolved.keywordsFull,
      },
      // Text that stayed here (too short, or a keyword past the limit) says so
      // for this visit only.
      { headers: q || !known.ok ? NO_STORE : pageHeaders(true) },
    );
  });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ data }: Route.MetaArgs) {
  const page = data?.page ?? 1;
  const filters = data?.filters ?? NONE;
  const filtered = filters.companies.length + filters.keywords.length > 0;
  const tags = filtersTitle(asSearch(filters));
  // Spec 2026-12-23 (Ballot search): a filtered page's canonical leaves out
  // the page; the unfiltered list keeps one per page.
  const canonical = canonicalUrl(
    filtered ? ballotHref(filters) : ballotHref(NONE, page),
  );
  return [
    // Each page's own title, so tabs, history and screen readers tell them apart.
    {
      title: `${[
        tags ? `Ballot: ${tags}` : "Ballot",
        ...(page === 1 ? [] : [`page ${page}`]),
      ].join(", ")} · OpenBoardroom`,
    },
    {
      name: "description",
      content:
        "Upcoming shareholder meetings of S&P 500 companies, soonest first, with each company's ballot.",
    },
    { property: "og:url", content: canonical },
    { tagName: "link", rel: "canonical", href: canonical },
  ];
}

export default function Ballot({ loaderData }: Route.ComponentProps) {
  const { rows, items, filters, companies, tagged, page, pages } = loaderData;
  if (!rows && !items) return <Unavailable heading="Ballot" />;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Ballot</h1>
        <p>Upcoming shareholder meetings, soonest first.</p>
        <SearchFilters
          config={BALLOT_SEARCH}
          filters={asSearch(filters)}
          companies={companies}
          listing={items ? "proposals" : "companies"}
        />
        {loaderData.keywordsFull ? (
          <p role="status">
            You can use up to 5 keywords. Remove one to add another.
          </p>
        ) : null}
        {loaderData.tooShort ? (
          <p role="status">
            Type at least 2 characters to search proposal titles.
          </p>
        ) : null}
        {items ? (
          <ProposalList
            rows={items}
            empty="No upcoming proposals match these filters."
          />
        ) : (
          <BallotList rows={rows ?? []} tagged={tagged} />
        )}
        <Pager page={page} pages={pages} href={(p) => ballotHref(filters, p)} />
      </div>
    </main>
  );
}
