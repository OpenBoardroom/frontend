import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useNavigation } from "react-router";
import {
  addMatch,
  type SearchConfig,
  STATUS_NAME,
  type Suggestion,
  suggestQuery,
} from "~/lib/explore";
import type { ExploreFilters as Filters } from "~/server/ballot";

const FORM_LABEL = { proxy: "Proxy", results: "Results" } as const;

function Tag({
  kind,
  label,
  removeHref,
  enhanced,
  onRemove,
}: {
  kind: "company" | "form" | "status" | "keyword";
  label: string;
  removeHref: string;
  enhanced: boolean;
  onRemove: (href: string) => void;
}) {
  return (
    <li className={`tag tag-${kind}`}>
      {/* A keyword is the reader's own text: quoted, and isolated in <bdi>. */}
      {kind === "keyword" ? (
        <span>
          “<bdi>{label}</bdi>”
        </span>
      ) : (
        <span>{label}</span>
      )}
      {enhanced ? (
        <button
          type="button"
          aria-label={`Remove filter ${label}`}
          onClick={() => onRemove(removeHref)}
        >
          <span aria-hidden="true">✕</span>
        </button>
      ) : (
        <Link to={removeHref} aria-label={`Remove filter ${label}`}>
          <span aria-hidden="true">✕</span>
        </Link>
      )}
    </li>
  );
}

const FORM_NAME = { proxy: "Proxy", results: "Results" } as const;

function optionText(s: Suggestion) {
  switch (s.kind) {
    case "company":
      return (
        <>
          <b>{s.ticker}</b> {s.name}
        </>
      );
    case "form":
      return (
        <>
          <b>{FORM_NAME[s.form]}</b>{" "}
          <span className="opt-kind">filing type</span>
        </>
      );
    case "status":
      return (
        <>
          <b>{STATUS_NAME[s.status]}</b>{" "}
          <span className="opt-kind">status</span>
        </>
      );
  }
}

const suggestionKey = (s: Suggestion) =>
  s.kind === "company" ? s.ticker : s.kind === "form" ? s.form : s.status;

/**
 * The filter tags, the search box, and (on Explore) the sort links, set up
 * per page by a `SearchConfig`. All of it works
 * without JavaScript: the tags are links, the box is a GET form that carries
 * the current filters, and the server turns its text into a tag.
 *
 * After hydration the box becomes an ARIA combobox (suggestions as you type,
 * Enter adds the highlighted one) and the tag links become buttons. Both
 * navigate client-side to the same addresses the plain form would reach. The
 * server renders the plain form, so the first client render must match it.
 */
export function SearchFilters({
  config,
  filters: loaded,
  companies,
  listing,
}: {
  config: SearchConfig;
  filters: Filters;
  companies: { ticker: string; name: string }[];
  /** Proposals have a fixed order, so sort links show only for companies. */
  listing: "companies" | "proposals";
}) {
  const navigate = useNavigate();
  // While a filter change loads, show (and build on) where it is heading, so
  // tags appear at once and two quick additions both land.
  const heading = useNavigation().location;
  const filters =
    heading?.pathname === config.action
      ? config.parse(new URL(heading.search, "https://openboardroom.org"))
      : loaded;
  const listId = useId();
  const [enhanced, setEnhanced] = useState(false);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  // -1: nothing highlighted. Enter adds only an option the reader arrowed to.
  const [active, setActive] = useState(-1);
  const search = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => setEnhanced(true), []);

  const suggestions = enhanced
    ? suggestQuery(text, companies, 8, config.kinds)
    : [];
  const query = text.trim();
  // The last option searches proposal titles for the text as typed.
  const count = suggestions.length + (query ? 1 : 0);
  const shown = open && count > 0;
  const optionId = (i: number) => `${listId}-opt-${i}`;

  function add(s: Suggestion) {
    navigate(config.href(addMatch(filters, s)));
    setText("");
    setOpen(false);
    setActive(-1);
  }

  // submit(), not requestSubmit(): it skips onSubmit, which would otherwise
  // still see a suggestion highlighted before the click and add that instead.
  function searchTitles() {
    setOpen(false);
    form.current?.submit();
  }

  // A removed tag's button leaves the page, so focus moves to the search box.
  function removeTag(href: string) {
    navigate(href);
    search.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const n = count;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (n === 0) return;
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      // From nothing, Down goes to the first option and Up to the last;
      // moving past either end wraps around.
      setActive((a) =>
        e.key === "ArrowDown" ? (a + 1) % n : a <= 0 ? n - 1 : a - 1,
      );
    } else if (e.key === "Escape" && open) {
      // Closes the list but keeps the text (the browser would clear a search box).
      e.preventDefault();
      setOpen(false);
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    // Unless the reader highlighted a suggestion, the form submits as it does
    // without JavaScript, and the server adds a tag only on an exact match.
    const pick = open && active >= 0 ? suggestions[active] : undefined;
    if (!enhanced || !pick) return;
    e.preventDefault();
    add(pick);
  }

  return (
    <>
      <form
        method="get"
        action={config.action}
        className="explore-form"
        onSubmit={onSubmit}
        ref={form}
      >
        {/* biome-ignore lint/a11y/noRedundantRoles: `display: contents` drops the list role in Safari. */}
        <ul className="tags" role="list" aria-label="Filters">
          {filters.companies.map((c) => (
            <Tag
              key={`c-${c}`}
              kind="company"
              label={c}
              removeHref={config.href({
                ...filters,
                companies: filters.companies.filter((x) => x !== c),
              })}
              enhanced={enhanced}
              onRemove={removeTag}
            />
          ))}
          {filters.forms.map((f) => (
            <Tag
              key={`f-${f}`}
              kind="form"
              label={FORM_LABEL[f]}
              removeHref={config.href({
                ...filters,
                forms: filters.forms.filter((x) => x !== f),
              })}
              enhanced={enhanced}
              onRemove={removeTag}
            />
          ))}
          {filters.statuses.map((st) => (
            <Tag
              key={`s-${st}`}
              kind="status"
              label={STATUS_NAME[st]}
              removeHref={config.href({
                ...filters,
                statuses: filters.statuses.filter((x) => x !== st),
              })}
              enhanced={enhanced}
              onRemove={removeTag}
            />
          ))}
          {filters.keywords.map((k) => (
            <Tag
              key={`k-${k}`}
              kind="keyword"
              label={k}
              removeHref={config.href({
                ...filters,
                keywords: filters.keywords.filter((x) => x !== k),
              })}
              enhanced={enhanced}
              onRemove={removeTag}
            />
          ))}
        </ul>
        {filters.companies.map((c) => (
          <input key={`c-${c}`} type="hidden" name="company" value={c} />
        ))}
        {filters.forms.map((f) => (
          <input key={`f-${f}`} type="hidden" name="form" value={f} />
        ))}
        {filters.statuses.map((st) => (
          <input key={`s-${st}`} type="hidden" name="status" value={st} />
        ))}
        {filters.keywords.map((k) => (
          <input key={`k-${k}`} type="hidden" name="keyword" value={k} />
        ))}
        {filters.sort === "az" && (
          <input type="hidden" name="sort" value="az" />
        )}
        <label className="visually-hidden" htmlFor={config.inputId}>
          {config.label}
        </label>
        <div className="combobox">
          <input
            id={config.inputId}
            ref={search}
            name="q"
            type="search"
            placeholder={`${config.label}…`}
            maxLength={200}
            autoComplete="off"
            {...(enhanced && {
              role: "combobox",
              "aria-expanded": shown,
              "aria-controls": listId,
              "aria-autocomplete": "list" as const,
              "aria-activedescendant":
                shown && active >= 0 ? optionId(active) : undefined,
              value: text,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                setText(e.target.value);
                setOpen(true);
                setActive(-1);
              },
              onKeyDown,
              onBlur: () => setOpen(false),
            })}
          />
          {enhanced && (
            <div
              id={listId}
              role="listbox"
              aria-label="Suggestions"
              className="suggestions"
              hidden={!shown}
            >
              {suggestions.map((s, i) => (
                // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: APG combobox; the input keeps focus and handles every key.
                <div
                  key={suggestionKey(s)}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  // Keeps focus in the box so a click adds before blur closes the list.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => add(s)}
                >
                  {optionText(s)}
                </div>
              ))}
              {query ? (
                // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: APG combobox; the input keeps focus and handles every key.
                <div
                  id={optionId(suggestions.length)}
                  role="option"
                  aria-selected={active === suggestions.length}
                  className="opt-search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={searchTitles}
                >
                  {config.titleOption} '<bdi>{query}</bdi>'
                </div>
              ) : null}
            </div>
          )}
        </div>
        <button type="submit">Add filter</button>
      </form>
      {config.sortLinks && listing === "companies" ? (
        <p>
          Sorted by:{" "}
          {filters.sort === "latest" ? (
            <b aria-current="true">Latest filing</b>
          ) : (
            <Link to={config.href({ ...filters, sort: "latest" })}>
              Latest filing
            </Link>
          )}{" "}
          ·{" "}
          {filters.sort === "az" ? (
            <b aria-current="true">A–Z</b>
          ) : (
            <Link to={config.href({ ...filters, sort: "az" })}>A–Z</Link>
          )}
        </p>
      ) : null}
    </>
  );
}
