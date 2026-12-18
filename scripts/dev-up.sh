#!/usr/bin/env bash
#
# One-command local bring-up:
#   1. ensure .env exists
#   2. start PostgreSQL
#   3. wait for readiness
#   4. apply Prisma client generation, migrations, and RLS policies/grants
#
# Afterwards run `pnpm dev` for Next.js + Inngest dev in watch mode.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

info() { printf '\033[1;36m[dev:up]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[dev:up]\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m[dev:up]\033[0m %s\n' "$*" >&2; exit 1; }

if [ ! -f .env ]; then
  info "creating .env from .env.example"
  cp .env.example .env
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

info "starting LessonCloud database (postgres)"
docker compose up -d postgres

wait_for_service() {
  local service="$1" probe="$2" attempts="${3:-60}"
  info "waiting for ${service} to become ready"
  for _ in $(seq 1 "${attempts}"); do
    if docker compose exec -T "${service}" sh -c "${probe}" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  docker compose logs --tail=40 "${service}" || true
  fail "${service} did not become ready in time"
}

wait_for_service postgres "pg_isready -U ${POSTGRES_USER:-voidspace} -d ${POSTGRES_DB:-voidspace}"

info "generating LessonCloud Prisma client"
pnpm --silent db:generate

info "applying LessonCloud database migrations"
pnpm --silent db:migrate

info "applying LessonCloud Row-Level Security policies and grants"
pnpm --silent db:rls

if [ -z "${CHAIN_RPC_URL:-}" ] || [ -z "${CONTRACT_ADDRESS:-}" ]; then
  warn "Avalanche Fuji contract is not configured. Set CHAIN_RPC_URL and CONTRACT_ADDRESS in .env."
  warn "Deploy once with: pnpm contracts:deploy:fuji"
else
  info "using AssetLicenseRegistry on Avalanche Fuji at ${CONTRACT_ADDRESS}"
fi

cat <<'EOF'

  ✔ local database is up (LessonCloud).

    next:  pnpm dev         # starts Next.js (:3000) + Inngest dev (:8288)
           pnpm db:seed     # demo tenant, users and sample assets

    LessonCloud:
      web:   http://localhost:3000

EOF
