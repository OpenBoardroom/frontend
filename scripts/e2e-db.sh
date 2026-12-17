#!/bin/sh
# Build and seed the database the end-to-end tests read: database openboardroom,
# the roles production has, db/schema.sql, then e2e/fixtures/ballot-seed.sql.
#
# With DATABASE_URL set (an owner connection such as CI's service container,
# postgres://user:pass@host:port/db, no query string), it uses that server and
# the host's psql. Without it, it starts a postgres:17.12 container on
# 127.0.0.1:5432 and refuses to run if something already listens there, because
# seeding whatever that is (a dev database) would be wrong.
# web_ro's password matches wrangler.jsonc's localConnectionString.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)

if [ -n "${DATABASE_URL:-}" ]; then
  # psql DB [args]: connect to database DB on the given server.
  psql_db() { db=$1; shift; psql "${DATABASE_URL%/*}/$db" -v ON_ERROR_STOP=1 -q "$@"; }
else
  if nc -z 127.0.0.1 5432 2>/dev/null; then
    echo "e2e-db: 127.0.0.1:5432 is already in use. Stop that database, or set DATABASE_URL to an owner connection for an empty server." >&2
    exit 1
  fi
  docker run -d --rm --name openboardroom-e2e-db -e POSTGRES_PASSWORD=postgres \
    -p 127.0.0.1:5432:5432 postgres:17.12 >/dev/null
  until docker exec openboardroom-e2e-db pg_isready -q -U postgres; do sleep 1; done
  sleep 1
  echo "e2e-db: started container openboardroom-e2e-db (stop it with: docker stop openboardroom-e2e-db)"
  psql_db() { db=$1; shift; docker exec -i openboardroom-e2e-db psql -U postgres -d "$db" -v ON_ERROR_STOP=1 -q "$@"; }
fi

psql_db postgres -c "create role pipeline_rw" -c "create role backup_ro" -c "create role web_ro login password 'web_ro_local'" -c "create role web_report login password 'web_report_local'" -c "create database openboardroom"
# schema.sql carries no grants (the backend dumps it without privileges). web_ro
# reads the public views and nothing else, as in production. web_report may insert
# four columns of reader_reports and nothing else, as the backend grants.
# Drop pg_dump's \restrict lines: older psql clients reject them.
grep -v '^\\\(un\)\{0,1\}restrict ' "$ROOT/db/schema.sql" | psql_db openboardroom -o /dev/null
psql_db openboardroom -c "
  grant select on public.public_corrections to web_ro;
  grant usage on schema public to web_report;
  grant insert (ballot_item_id, part, body, source_url) on public.reader_reports to web_report;
  do \$\$ declare v text; begin
    for v in select viewname from pg_views where schemaname = 'public' and viewname like 'published\\_%' loop
      execute format('grant select on public.%I to web_ro', v);
    end loop;
  end \$\$;"
psql_db openboardroom < "$ROOT/e2e/fixtures/ballot-seed.sql"
echo "e2e-db: seeded postgres://web_ro:web_ro_local@127.0.0.1:5432/openboardroom"
