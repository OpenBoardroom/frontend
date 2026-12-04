import { Link } from "react-router";
import { exploreHref } from "~/lib/explore";
import type { ExploreFilters as Filters } from "~/server/ballot";

const FORM_LABEL = { proxy: "Proxy", results: "Results" } as const;

function Tag({
  kind,
  label,
  removeHref,
}: {
  kind: "company" | "form";
  label: string;
  removeHref: string;
}) {
  return (
    <li className={`tag tag-${kind}`}>
      <span>{label}</span>
      <Link to={removeHref} aria-label={`Remove filter ${label}`}>
        <span aria-hidden="true">✕</span>
      </Link>
    </li>
  );
}

/**
 * The filter tags, the search box, and the sort links. All of it works
 * without JavaScript: the tags are links, the box is a GET form that carries
 * the current filters, and the server turns its text into a tag.
 */
export function ExploreFilters({ filters }: { filters: Filters }) {
  return (
    <>
      <form method="get" action="/explore" className="explore-form">
        <ul className="tags" aria-label="Filters">
          {filters.companies.map((c) => (
            <Tag
              key={`c-${c}`}
              kind="company"
              label={c}
              removeHref={exploreHref({
                ...filters,
                companies: filters.companies.filter((x) => x !== c),
              })}
            />
          ))}
          {filters.forms.map((f) => (
            <Tag
              key={`f-${f}`}
              kind="form"
              label={FORM_LABEL[f]}
              removeHref={exploreHref({
                ...filters,
                forms: filters.forms.filter((x) => x !== f),
              })}
            />
          ))}
        </ul>
        {filters.companies.map((c) => (
          <input key={`c-${c}`} type="hidden" name="company" value={c} />
        ))}
        {filters.forms.map((f) => (
          <input key={`f-${f}`} type="hidden" name="form" value={f} />
        ))}
        {filters.sort === "az" && (
          <input type="hidden" name="sort" value="az" />
        )}
        <label className="visually-hidden" htmlFor="explore-search">
          Search companies or filing types
        </label>
        <input
          id="explore-search"
          name="q"
          type="search"
          placeholder="Search companies or filing types…"
          maxLength={200}
          autoComplete="off"
        />
        <button type="submit">Add filter</button>
      </form>
      <p>
        Sorted by:{" "}
        {filters.sort === "latest" ? (
          <b aria-current="true">Latest filing</b>
        ) : (
          <Link to={exploreHref({ ...filters, sort: "latest" })}>
            Latest filing
          </Link>
        )}{" "}
        ·{" "}
        {filters.sort === "az" ? (
          <b aria-current="true">A–Z</b>
        ) : (
          <Link to={exploreHref({ ...filters, sort: "az" })}>A–Z</Link>
        )}
      </p>
    </>
  );
}
