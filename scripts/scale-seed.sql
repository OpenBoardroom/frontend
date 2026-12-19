-- Synthetic S&P 500-scale rows for timing the page queries (BR-76; spec
-- 2026-12-18 §5). Loaded as the owner after e2e/fixtures/ballot-seed.sql, whose
-- rows it clones as templates: item 4 (shareholder), item 2 (management), their
-- texts, and vote result 1. Not used by any test that runs in CI.
--
-- Sizes: 500 companies, each with one published 2027 annual meeting between
-- 2027-02-01 and 2027-06-30; 2,800 published 2027 items, exactly 950 of them
-- shareholder proposals; every item's texts at the latest version, half pending
-- and half approved. The first 100 companies also have a 2026 meeting with
-- results. Ids start at 10001 so they never meet the fixture's.
begin;

insert into companies (id, cik, ticker, name) overriding system value
select 10000 + i, lpad((8000000 + i)::text, 10, '0'), 'S' || lpad(i::text, 3, '0'),
       'SCALE COMPANY ' || i || ' INC'
from generate_series(1, 500) i;

insert into company_ciks (company_id, cik, valid_from)
select id, cik, date '1900-01-01' from companies where id > 10000;

-- 2027 proxies: ids 10001..10500. 2026 proxies: 20001..20100; their results
-- 8-Ks: 30001..30100.
insert into filings (id, accession, company_id, form, filed_at, source_url, cik, stage) overriding system value
select 10000 + i, lpad((8000000 + i)::text, 10, '0') || '-26-' || lpad(i::text, 6, '0'), 10000 + i,
       'DEF 14A', timestamptz '2026-12-01 12:00Z' + ((i % 90) || ' days')::interval,
       'https://www.sec.gov/Archives/edgar/data/' || (8000000 + i) || '/scale-2027.htm',
       lpad((8000000 + i)::text, 10, '0'), 'published'
from generate_series(1, 500) i
union all
select 20000 + i, lpad((8000000 + i)::text, 10, '0') || '-25-' || lpad(i::text, 6, '0'), 10000 + i,
       'DEF 14A', timestamptz '2026-03-01 12:00Z',
       'https://www.sec.gov/Archives/edgar/data/' || (8000000 + i) || '/scale-2026.htm',
       lpad((8000000 + i)::text, 10, '0'), 'published'
from generate_series(1, 100) i
union all
select 30000 + i, lpad((8000000 + i)::text, 10, '0') || '-26-9' || lpad(i::text, 5, '0'), 10000 + i,
       '8-K', timestamptz '2026-05-10 12:00Z',
       'https://www.sec.gov/Archives/edgar/data/' || (8000000 + i) || '/scale-8k.htm',
       lpad((8000000 + i)::text, 10, '0'), 'published'
from generate_series(1, 100) i;

insert into extraction_runs (id, filing_id, kind, status) overriding system value
select id, id, 'llm', 'succeeded' from filings where id > 10000 and form = 'DEF 14A';

insert into meetings (id, company_id, proxy_filing_id, kind, meeting_date, format, date_quote) overriding system value
select 10000 + i, 10000 + i, 10000 + i, 'annual', date '2027-02-01' + ((i - 1) * 149 / 499),
       'virtual', 'The annual meeting will be held in 2027.'
from generate_series(1, 500) i
union all
select 20000 + i, 10000 + i, 20000 + i, 'annual', date '2026-05-01', 'virtual',
       'The annual meeting will be held in 2026.'
from generate_series(1, 100) i;

-- 2,800 items for 2027: item k goes to meeting ((k - 1) % 500) + 1 as number
-- ((k - 1) / 500) + 1. Item k is a shareholder proposal when floor(k * 950 / 2800)
-- steps up, which spreads exactly 950 of them.
create temporary table scale_items as
select k, 100000 + k as id, 10000 + ((k - 1) % 500) + 1 as meeting_id,
       ((k - 1) / 500) + 1 as number,
       (k * 950 / 2800) > ((k - 1) * 950 / 2800) as shareholder
from generate_series(1, 2800) k;

insert into ballot_items (id, meeting_id, number, title, type, category, effect, lead_filer, representative,
    co_filers, board_recommendation, recommendation_quote, vote_base, vote_threshold_pct,
    abstentions_count_against, vote_standard_text, vote_standard_quote, request, status, source_quote,
    extraction_run_id, published_at) overriding system value
select s.id, s.meeting_id, s.number::text,
       case when s.shareholder then (array['Report on Climate Transition Planning',
             'Report on Political Contributions', 'Adopt an Independent Board Chair Policy',
             'Report on Workforce Demographics', 'Report on Lobbying Activities'])[1 + s.k % 5]
            else t.title end,
       t.type, t.category, t.effect, t.lead_filer, t.representative, t.co_filers, t.board_recommendation,
       t.recommendation_quote, t.vote_base, t.vote_threshold_pct, t.abstentions_count_against,
       t.vote_standard_text, t.vote_standard_quote, t.request, t.status, t.source_quote,
       s.meeting_id, now()
from scale_items s
join ballot_items t on t.id = case when s.shareholder then 4 else 2 end;

-- Shareholder items get a summary and both arguments, management items a
-- summary; each at version 1, alternately pending and approved.
insert into item_texts (ballot_item_id, kind, version, body, origin, extraction_run_id, review_status)
select s.id, kind, 1, 'Synthetic ' || replace(kind, '_', ' ') || ' for scale item ' || s.k || '.',
       'model', s.meeting_id, case when s.k % 2 = 0 then 'approved' else 'pending' end
from scale_items s
cross join lateral unnest(case when s.shareholder
    then array['summary', 'proponent_argument', 'board_argument']
    else array['summary'] end) kind;

-- 2026: two items per meeting (management, then a shareholder proposal with
-- the template's result).
insert into ballot_items (id, meeting_id, number, title, type, category, effect, lead_filer, representative,
    co_filers, board_recommendation, recommendation_quote, vote_base, vote_threshold_pct,
    abstentions_count_against, vote_standard_text, vote_standard_quote, request, status, source_quote,
    extraction_run_id, published_at) overriding system value
select 200000 + i * 2 + n, 20000 + i, (n + 1)::text, t.title, t.type, t.category, t.effect, t.lead_filer,
       t.representative, t.co_filers, t.board_recommendation, t.recommendation_quote, t.vote_base,
       t.vote_threshold_pct, t.abstentions_count_against, t.vote_standard_text, t.vote_standard_quote,
       t.request, t.status, t.source_quote, 20000 + i, now()
from generate_series(1, 100) i
cross join generate_series(0, 1) n
join ballot_items t on t.id = case when n = 0 then 2 else 4 end;

insert into vote_results (ballot_item_id, votes_for, votes_against, abstentions, broker_non_votes, outcome,
    source_filing_id, published_at, outcome_quote)
select 200000 + i * 2 + 1, vr.votes_for, vr.votes_against, vr.abstentions, vr.broker_non_votes,
       vr.outcome, 30000 + i, now(), vr.outcome_quote
from generate_series(1, 100) i
cross join vote_results vr
where vr.id = 1;

analyze;
commit;
