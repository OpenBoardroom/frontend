import { data, redirect } from "react-router";
import { BallotList } from "~/components/BallotList";
import { Pager } from "~/components/Pager";
import { Unavailable } from "~/components/Unavailable";
import { newYorkToday } from "~/lib/ballot";
import { canonicalUrl } from "~/lib/site";
import {
  BALLOT_PAGE_SIZE,
  loadBallot,
  pageHeaders,
  withDb,
} from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import type { Route } from "./+types/ballot";

/** Page 1 is plain /ballot, so the first page keeps one address. */
const pageHref = (page: number) =>
  page === 1 ? "/ballot" : `/ballot?page=${page}`;

export async function loader({ context, request }: Route.LoaderArgs) {
  // Anything but a positive whole number means the first page.
  const asked = new URL(request.url).searchParams.get("page") ?? "";
  const page = /^[1-9][0-9]{0,5}$/.test(asked) ? Number(asked) : 1;
  const result = await withDb(context.get(cloudflareContext), (db) =>
    loadBallot(db, newYorkToday(), page),
  );
  if (!result.ok) {
    return data(
      { rows: null, page, pages: 1 },
      { status: 503, headers: pageHeaders(false) },
    );
  }
  const pages = Math.max(1, Math.ceil(result.value.total / BALLOT_PAGE_SIZE));
  if (page > pages) {
    throw redirect(pageHref(pages), {
      status: 302,
      headers: pageHeaders(false),
    });
  }
  return data(
    { rows: result.value.rows, page, pages },
    { headers: pageHeaders(true) },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ data }: Route.MetaArgs) {
  const canonical = canonicalUrl(pageHref(data?.page ?? 1));
  return [
    { title: "Ballot · OpenBoardroom" },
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
  if (!loaderData.rows) return <Unavailable heading="Ballot" />;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Ballot</h1>
        <p>Upcoming shareholder meetings, soonest first.</p>
        <BallotList rows={loaderData.rows} />
        <Pager
          page={loaderData.page}
          pages={loaderData.pages}
          href={pageHref}
        />
      </div>
    </main>
  );
}
