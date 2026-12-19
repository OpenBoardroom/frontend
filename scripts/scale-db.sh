#!/usr/bin/env bash
# Build the end-to-end database (scripts/e2e-db.sh), then add the synthetic
# S&P 500-scale rows (scripts/scale-seed.sql) for timing the page queries.
# Same server rules as e2e-db.sh: a fresh container, or DATABASE_URL's server.
set -euo pipefail
cd "$(dirname "$0")/.."
scripts/e2e-db.sh
if [ -n "${DATABASE_URL:-}" ]; then
  psql "${DATABASE_URL%/*}/openboardroom" -v ON_ERROR_STOP=1 -q -f scripts/scale-seed.sql
else
  docker exec -i openboardroom-e2e-db psql -U postgres -d openboardroom -v ON_ERROR_STOP=1 -q <scripts/scale-seed.sql
fi
echo "scale-db: added 500 companies and 2,800 items for 2027"
