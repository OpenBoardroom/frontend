-- Seed for the ballot pages' tests: rows in the base tables, loaded as the
-- database owner after db/schema.sql, so the public views expose them.
-- Public facts (names, dates, accession numbers, vote counts) come from the 2026
-- Costco and Apple filings. Not in the dev database: the Costco 8-K date, the Apple
-- proxy date, and Apple's 8-K and 8-K/A accessions and dates (verify). The rest is
-- invented to cover a case (BRK-B, Fixture Upcoming Co, Apple's results amendment).
-- Ids are explicit so tests can name them; identity columns need OVERRIDING.
begin;

insert into companies (id, cik, ticker, name) overriding system value values
  (1, '0000909832', 'COST', 'COSTCO WHOLESALE CORP /NEW'),
  (2, '0000320193', 'AAPL', 'Apple Inc.'),
  (3, '0001067983', 'BRK-B', 'BERKSHIRE HATHAWAY INC'),
  (4, '0009999901', 'FIXT', 'Fixture Upcoming Co');

insert into company_ciks (company_id, cik, valid_from)
  select id, cik, date '1900-01-01' from companies;

insert into filings (id, accession, company_id, form, filed_at, source_url, cik, stage) overriding system value values
  (1, '0000909832-25-000159', 1, 'DEF 14A', '2025-12-04T12:00:00Z', 'https://www.sec.gov/Archives/edgar/data/909832/000090983225000159/cost-20251204.htm', '0000909832', 'published'),
  -- (verify) Costco 8-K filing date
  (2, '0000909832-26-000016', 1, '8-K', '2026-01-16T12:00:00Z', 'https://www.sec.gov/Archives/edgar/data/909832/000090983226000016/cost-20260115.htm', '0000909832', 'published'),
  -- (verify) Apple proxy filing date
  (3, '0001308179-26-000008', 2, 'DEF 14A', '2026-01-08T12:00:00Z', 'https://www.sec.gov/Archives/edgar/data/320193/000130817926000008/aapl014016-def14a.htm', '0000320193', 'published'),
  -- (verify) Apple results accessions and dates
  (4, '0000320193-26-000012', 2, '8-K', '2026-02-25T12:00:00Z', 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000012/aapl-20260224.htm', '0000320193', 'published'),
  (5, '0000320193-26-000015', 2, '8-K/A', '2026-03-03T12:00:00Z', 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000015/aapl-20260224a.htm', '0000320193', 'published'),
  (6, '0001193125-26-100001', 3, 'DEF 14A', '2026-03-10T12:00:00Z', 'https://www.sec.gov/Archives/edgar/data/1067983/000119312526100001/brka-def14a.htm', '0001067983', 'published'),
  (7, '0001193125-26-200002', 3, '8-K/A', '2026-05-08T12:00:00Z', 'https://www.sec.gov/Archives/edgar/data/1067983/000119312526200002/brka-8ka.htm', '0001067983', 'published'),
  (8, '0009999901-99-000001', 4, 'DEF 14A', '2099-04-01T12:00:00Z', 'https://www.sec.gov/Archives/edgar/data/9999901/000999990199000001/fixt-def14a.htm', '0009999901', 'published');

insert into extraction_runs (id, filing_id, kind, status) overriding system value values
  (1, 1, 'llm', 'succeeded'),
  (2, 3, 'llm', 'succeeded'),
  (3, 6, 'llm', 'succeeded'),
  (4, 8, 'llm', 'succeeded');

insert into meetings (id, company_id, proxy_filing_id, kind, meeting_date, meeting_time, format, record_date, shares_outstanding, date_quote) overriding system value values
  (1, 1, 1, 'annual', '2026-01-15', '2:00 p.m. Pacific time', 'virtual', '2025-11-07', 443957682,
    'will be held by live webcast, on Thursday, January 15, 2026, at 2:00 p.m. Pacific time'),
  (2, 2, 3, 'annual', '2026-02-24', '8:00 A.M. Pacific Time', 'virtual', null, null,
    'We are pleased to welcome shareholders to the 2026 Annual Meeting, to be held virtually on February 24, 2026, at 8:00 A.M. Pacific Time.'),
  (3, 3, 6, 'annual', '2026-05-02', null, 'in_person', null, null, 'The annual meeting will be held on May 2, 2026.'),
  (4, 4, 8, 'annual', '2099-06-01', null, 'virtual', null, null, 'The annual meeting will be held on June 1, 2099.');

-- Costco 2026-01-15, items 1-4.
insert into ballot_items (id, meeting_id, number, title, type, category, effect, lead_filer, board_recommendation, recommendation_quote, vote_base, vote_threshold_pct, abstentions_count_against, vote_standard_text, vote_standard_quote, request, status, source_quote, extraction_run_id, published_at) overriding system value values
  (1, 1, '1', 'Election of Directors', 'management', 'director_election', 'binding', null, 'for_each_nominee',
    'The Board of Directors unanimously recommends that you vote FOR Proposal 1.', 'votes_cast', 50, false,
    'in an uncontested election for directors, as at this meeting, a nominee will be elected if the number of votes cast for the nominee''s election exceeds the number of votes cast against the nominee''s election',
    'a nominee will be elected if the number of votes cast for the nominee''s election exceeds the number of votes cast against the nominee''s election', null, 'active',
    'the ten directors nominated by the Board of Directors to hold office until the 2027 Annual Meeting of Shareholders', 1, now()),
  (2, 1, '2', 'Ratification of Selection of Independent Public Accountants', 'management', 'auditor_ratification', 'advisory', null, 'for',
    'The Board of Directors unanimously recommends a vote FOR this proposal.', 'votes_cast', 50, false,
    'to approve each proposal the votes that shareholders cast "for" must exceed the votes cast "against."',
    'to approve each proposal the votes that shareholders cast "for" must exceed the votes cast "against."', null, 'active',
    'ratify the selection of KPMG LLP as the Company''s independent registered public accounting firm', 1, now()),
  (3, 1, '3', 'Advisory Vote to Approve Named Executive Officer Compensation', 'management', 'say_on_pay', 'advisory', null, 'for',
    'The Board of Directors unanimously recommends a vote FOR this proposal.', 'votes_cast', 50, false,
    'to approve each proposal the votes that shareholders cast "for" must exceed the votes cast "against."',
    'to approve each proposal the votes that shareholders cast "for" must exceed the votes cast "against."', null, 'active',
    'approve, on an advisory basis, the compensation of the Company''s named executive officers', 1, now()),
  (4, 1, '4', 'Report on Financial Risks and Costs of Climate Commitments', 'shareholder', 'shareholder_proposal', 'precatory', 'National Center for Public Policy Research', 'against',
    'The Board of Directors unanimously recommends a vote AGAINST this proposal.', 'votes_cast', 50, false,
    'With respect to proposals 2 through 4, to approve each proposal the votes that shareholders cast "for" must exceed the votes cast "against."',
    'With respect to proposals 2 through 4, to approve each proposal the votes that shareholders cast "for" must exceed the votes cast "against."',
    'That the Board of Directors conduct an evaluation and issue a report within the next year, at a reasonable cost and excluding confidential information, assessing financial risks and costs associated with the Company''s climate commitments.', 'active',
    'Shareholders request that the Board of Directors of Costco conduct an evaluation and issue a report within the next year, at a reasonable cost and excluding confidential information, assessing financial risks and costs associated with the Company''s climate commitments.', 1, now()),

-- Apple 2026-02-24: item 1 (3 nominees) and item 5 (no texts).
  (5, 2, '1', 'Election of Directors', 'management', 'director_election', 'binding', null, 'for_each_nominee',
    'The Board of Directors recommends a vote FOR all the listed nominees.', 'shares_present_and_voting', 50, false,
    'the affirmative vote of (i) a majority of the shares present or represented by proxy and voting at the Annual Meeting and (ii) a majority of the shares required to constitute a quorum is required to elect a director',
    'the affirmative vote of (i) a majority of the shares present or represented by proxy and voting at the Annual Meeting and (ii) a majority of the shares required to constitute a quorum is required to elect a director.', null, 'active',
    'The Board has nominated Wanda Austin, Tim Cook, Alex Gorsky, Andrea Jung, Art Levinson, Monica Lozano, Ron Sugar, and Sue Wagner to be elected to serve on our Board', 2, now()),
  (6, 2, '5', 'Report on Risks and Costs Related to Operations in China', 'shareholder', 'shareholder_proposal', 'precatory', 'National Center for Public Policy Research', 'against',
    'The Board recommends a vote AGAINST Proposal No. 5 because:', 'shares_present_and_voting', 50, false,
    'the affirmative vote of (i) a majority of the shares present or represented by proxy and voting at the Annual Meeting and (ii) a majority of the shares required to constitute a quorum',
    'Approval of Proposal No. 5 requires the affirmative vote of (i) a majority of the shares present or represented by proxy and voting at the Annual Meeting and (ii) a majority of the shares required to constitute a quorum.',
    'That the board conduct an evaluation and issue a report within the next year, at reasonable cost and excluding confidential information, assessing risks and costs associated with what the proponent calls the company''s "continued entanglement" with the People''s Republic of China.', 'active',
    'conduct an evaluation and issue a report within the next year, at reasonable cost and excluding confidential information, assessing risks and costs associated with the company’s continued entanglement with the People’s Republic of China.', 2, now()),

-- BRK-B 2026-05-02: a director election, a withdrawn proposal, an item with a
-- pending change, a proposal not presented, and a say-on-frequency item.
  (7, 3, '1', 'Election of Directors', 'management', 'director_election', 'binding', null, 'for_each_nominee',
    'The Board recommends a vote FOR each nominee.', 'plurality', null, null, null, null, null, 'active', 'Nominees for election as directors', 3, now()),
  (8, 3, '2', 'Report on Political Contributions', 'shareholder', 'shareholder_proposal', 'precatory', 'Fixture Proponent Fund', 'against',
    'The Board recommends a vote AGAINST this proposal.', 'votes_cast', 50, false, null, null,
    'That the company report on its political contributions.', 'withdrawn', 'The proponent withdrew this proposal.', 3, now()),
  (9, 3, '3', 'Advisory Vote on Executive Compensation', 'management', 'say_on_pay', 'advisory', null, 'for',
    'The Board recommends a vote FOR this proposal.', 'votes_cast', 50, false, null, null, null, 'active',
    'approve, on an advisory basis, the compensation of the named executive officers', 3, now()),
  (10, 3, '4', 'Report on Workforce Demographics', 'shareholder', 'shareholder_proposal', 'precatory', 'Fixture Proponent Fund', 'against',
    'The Board recommends a vote AGAINST this proposal.', 'votes_cast', 50, false, null, null,
    'That the company report on workforce demographics.', 'active', 'The proponent did not present this proposal.', 3, now()),
  (11, 3, '5', 'Advisory Vote on the Frequency of Say-on-Pay Votes', 'management', 'say_on_pay_frequency', 'advisory', null, 'one_year',
    'The Board recommends a vote for ONE YEAR.', 'votes_cast', null, null, null, null, null, 'active',
    'the frequency of future advisory votes on executive compensation', 3, now()),

-- Fixture Upcoming Co 2099-06-01: two items, no results.
  (12, 4, '1', 'Election of Directors', 'management', 'director_election', 'binding', null, 'for_each_nominee',
    'The Board recommends a vote FOR each nominee.', 'plurality', null, null, null, null, null, 'active', 'Nominees for election as directors', 4, now()),
  (13, 4, '2', 'Ratification of Auditor', 'management', 'auditor_ratification', 'advisory', null, 'for',
    'The Board recommends a vote FOR this proposal.', 'votes_cast', 50, false, null, null, null, 'active', 'ratify the selection of the independent auditor', 4, now());

insert into nominees (id, ballot_item_id, name, "position") overriding system value values
  (1, 5, 'Wanda Austin', 1),
  (2, 5, 'Tim Cook', 2),
  (3, 5, 'Alex Gorsky', 3),
  (4, 7, 'Fixture Director One', 1),
  (5, 7, 'Fixture Director Two', 2),
  (6, 12, 'Fixture Director Three', 1);

-- Item 4 has all three texts (model), plus a pending revision that must not hide the
-- approved summary. Item 2 has a reviewer summary and a pending board argument (a
-- management item never shows arguments). Item 10 mixes an approved summary with a pending argument on each side.
-- Apple item 5 has none.
insert into item_texts (ballot_item_id, kind, version, body, origin, extraction_run_id, review_status) values
  (4, 'summary', 1, 'Shareholders are asked to vote on a shareholder proposal requesting that the Board evaluate and report on financial risks and costs associated with the Company''s climate commitments.', 'model', 1, 'approved'),
  (4, 'proponent_argument', 1, 'The proponent argues that the Company has committed to emissions targets under its Climate Action Plan, including a 39% reduction by 2030 and 100% clean energy by 2035, without disclosing how much it spends or the return on those investments; that this absence of financial metrics could expose the Company to greenwashing enforcement, citing SEC penalties against other firms; and that differing views on climate change and net zero policy make cost information more important for shareholders.', 'model', 1, 'approved'),
  (4, 'board_argument', 1, 'The board argues that the Company already discloses multiple factors relating to its Climate Action Plan and has stated that incremental spending has been immaterial to financial results; that the plan supports supply chain resiliency, brand, and customer loyalty and is not a net zero commitment for all emissions; that some climate initiatives are required by business and legal conditions; and that a similar proposal from the same proponent received 1.94% of votes cast two years ago.', 'model', 1, 'approved'),
  (2, 'summary', 1, 'Model draft, superseded.', 'model', 1, 'approved'),
  (2, 'summary', 2, 'Shareholders are asked to ratify the Board''s selection of the independent registered public accounting firm.', 'reviewer', null, 'approved'),
  (4, 'summary', 2, 'Pending revision hidden behind the approved text.', 'model', 1, 'pending'),
  (2, 'board_argument', 1, 'Not yet checked: shown with its status.', 'model', 1, 'pending'),
  (10, 'summary', 1, 'Approved summary beside pending arguments.', 'model', 3, 'approved'),
  (10, 'proponent_argument', 1, 'Pending proponent text, shown with its status.', 'model', 3, 'pending'),
  (10, 'board_argument', 1, 'Pending board text, shown with its status.', 'model', 3, 'pending');

-- Results. Costco item 4 (real, from the 8-K); Apple's director results from the
-- 8-K (Gorsky's outcome is null) and item 5 from the 8-K/A; BRK-B from its only
-- results filing, an 8-K/A.
insert into vote_results (ballot_item_id, nominee_id, votes_for, votes_against, abstentions, broker_non_votes, votes_one_year, votes_two_years, votes_three_years, outcome, outcome_quote, source_filing_id, published_at) values
  (4, null, 4058782, 279690631, 3242464, 65311704, null, null, null, 'failed', 'All items except item 4 were approved. The results of the votes are set forth below:', 2, now()),
  (5, 1, 9077916399, 40654561, null, null, null, null, null, 'elected', null, 4, now()),
  (5, 2, 9022191821, 101386531, null, null, null, null, null, 'elected', null, 4, now()),
  (5, 3, 9001470972, 117520533, null, null, null, null, null, null, null, 4, now()),
  (6, null, 100000000, 9000000000, 1000000, 2000000, null, null, null, 'failed', null, 5, now()),
  (10, null, null, null, null, null, null, null, null, 'not_presented', 'The proposal was not presented at the meeting.', 7, now()),
  (11, null, null, null, 300000, 400000, 5000000000, 100000000, 200000000, 'one_year', null, 7, now());

-- A pending change on BRK-B item 3 (reason 'rerun', field 'title').
insert into pending_changes (ballot_item_id, field, proposed, source_quote, extraction_run_id, reason, status, meeting_id) values
  (9, 'title', to_jsonb('Advisory Vote to Approve Executive Compensation'::text), 'Advisory vote to approve executive compensation', 3, 'rerun', 'pending', 3);

-- Corrections: reasons name the accession number of the filing they were checked against.
insert into corrections (ballot_item_id, field, before, after, reason, corrected_at) values
  (4, 'lead_filer', null, to_jsonb('National Center for Public Policy Research'::text),
    'The lead filer was missing; the proponent is named in the proxy statement, accession 0000909832-25-000159.', '2026-12-01T15:00:00Z'),
  (5, 'nominees', to_jsonb(array['Wanda Austin', 'Tim Cook']), to_jsonb(array['Wanda Austin', 'Tim Cook', 'Alex Gorsky']),
    'Alex Gorsky was left out of the nominee list; the proxy statement, accession 0001308179-26-000008, names him.', '2026-12-02T15:00:00Z');

commit;
