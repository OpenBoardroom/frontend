#!/bin/sh
# Generate app/server/db/schema.ts from the vendored backend schema (db/schema.sql).
# Loads the schema into a throwaway postgres:17.12 (the backend's pinned version)
# and introspects only the public views the Worker may read (schema.ts). The
# report table goes to its own file as ReportDB (report-schema.ts), so the read
# client's DB type stays views-only. With DATABASE_URL
# set (CI's service database, already loaded), it uses that instead.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT="$ROOT/app/server/db/schema.ts"
REPORT_OUT="$ROOT/app/server/db/report-schema.ts"
INCLUDE='public.{published_*,public_corrections}'

if [ -z "${DATABASE_URL:-}" ]; then
  PORT=55433
  CONTAINER=$(docker run -d --rm -e POSTGRES_PASSWORD=postgres -p "127.0.0.1:$PORT:5432" postgres:17.12)
  trap 'docker stop "$CONTAINER" >/dev/null' EXIT
  until docker exec "$CONTAINER" pg_isready -q -U postgres; do sleep 1; done
  sleep 1
  docker exec -i "$CONTAINER" psql -q -v ON_ERROR_STOP=1 -U postgres \
    -c "create role pipeline_rw; create role web_ro; create role backup_ro; create role web_report;"
  docker exec -i "$CONTAINER" psql -q -v ON_ERROR_STOP=1 -U postgres < "$ROOT/db/schema.sql"
  DATABASE_URL="postgres://postgres:postgres@127.0.0.1:$PORT/postgres"
fi

pnpm exec kysely-codegen --dialect postgres --url "$DATABASE_URL" \
  --include-pattern "$INCLUDE" --out-file "$OUT"
pnpm exec biome format --write "$OUT" >/dev/null

pnpm exec kysely-codegen --dialect postgres --url "$DATABASE_URL" \
  --include-pattern "public.reader_reports" --out-file "$REPORT_OUT"
sed 's/^export interface DB {/export interface ReportDB {/' "$REPORT_OUT" > "$REPORT_OUT.tmp"
mv "$REPORT_OUT.tmp" "$REPORT_OUT"
pnpm exec biome format --write "$REPORT_OUT" >/dev/null
