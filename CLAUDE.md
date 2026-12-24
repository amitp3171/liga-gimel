# CLAUDE.md — Liga Gimel

Liga Gimel is a private soccer prediction league. Friends predict match scores before kickoff, matches settle automatically, and league leaderboards update live. It is a portfolio project built to production standards: code quality, tests and clear decisions matter more than speed.

- Full plan, day-by-day tasks and milestones: `docs/PLAN.md`
- Architecture decisions: `docs/adr/`
- Current status: **Day 3**: CI done; Docker images, EC2 deploy and billing alarm deferred while we work locally (issues #10–#12). **Day 4**: API auth done (ADR-002); web login/register pages and protected routes next. Project board: https://github.com/users/amitp3171/projects/2. Update this line as days complete.

## How to work with me

- **Plan before code.** For every task, first show a short plan (files to create or change, approach, tests). Wait for my approval before writing code.
- **One task at a time**, taken from `docs/PLAN.md`. Do not add features or scope that are not in the current task.
- **Ask before adding a dependency.** Say what it is for and what the alternative is.
- **When done:** run lint, typecheck and tests, then report what passed, what you could not verify, and anything you are unsure about.
- **Never claim something works without running it.** If you could not run it, say so.
- If a decision is architectural, suggest writing an ADR in `docs/adr/` (format: context, decision, alternatives, consequences).

## Agents

Project subagents live in `.claude/agents/`. Use them without being asked at these points:

- **`dependency-checker`:** before proposing any new dependency or major version bump. Include its verdict in the proposal.
- **`rules-reviewer`:** before opening a PR. Report its findings to me; fix only the ones I agree with.

Both are read-only and report back; their findings are input, not decisions. When one misses something or flags noise, improve its instructions in the same PR.

## Stack

- **Monorepo:** pnpm workspaces
- **Web:** React + Vite + TypeScript, MUI (with RTL), TanStack Query, React Router, i18next (Hebrew + English)
- **API:** NestJS 11 + TypeScript, REST + Socket.IO gateway (11, not 12: see ADR-001)
- **Worker:** the same NestJS codebase with a second entry point (`worker.ts`) running BullMQ processors (from Milestone 2; Milestone 1 uses `@nestjs/schedule`)
- **Data:** PostgreSQL + Prisma; Redis (BullMQ queues, cache, pub/sub)
- **Validation:** zod schemas in `packages/shared`, used by web forms, API input validation and LLM output validation
- **Auth:** JWT access token + rotating refresh token in an httpOnly cookie; passwords hashed with argon2
- **Tests:** Jest + Supertest (API), Vitest + Testing Library (web), Playwright (end-to-end)
- **Infra:** Docker Compose (local and production on one AWS EC2 instance), Caddy for HTTPS, GitHub Actions CI/CD, images in GitHub Container Registry
- **Observability:** pino structured logs with request IDs, Sentry, `/health` endpoint

## Repo layout

```
liga-gimel/
  apps/
    web/          React SPA
    api/          NestJS (main.ts = API, worker.ts = worker)
  packages/
    shared/       zod schemas + TS types shared by web and api
  docs/
    PLAN.md
    adr/
    ai-log.md     written by me (the human): AI mistakes caught
  docker-compose.yml
  docker-compose.prod.yml
  CLAUDE.md
```

## Commands

Keep them working and keep this list accurate. Requires Node 22.13+ and pnpm via Corepack (version pinned in `package.json`).

```
cp .env.example .env        # once; then adjust if needed
docker compose up -d        # Postgres + Redis
pnpm install                # also generates the Prisma client
pnpm db:migrate             # prisma migrate dev: apply/create migrations
pnpm db:seed                # upsert reference data (competitions); safe to rerun
pnpm dev                    # shared (tsc watch) + api (:3000) + web (:5173) in watch mode
pnpm lint                   # ESLint, zero warnings allowed
pnpm typecheck
pnpm test                   # all tests; API integration tests need docker compose running
pnpm test:unit              # unit tests only, no Docker needed
pnpm build
pnpm format                 # Prettier write; format:check to verify
pnpm db:generate            # regenerate the Prisma client after editing schema.prisma
```

`lint`, `typecheck`, `test` and `dev` build `packages/shared` first: the API imports its compiled output (see ADR-001).

API integration tests (`apps/api/test/*.int-spec.ts`) run against a separate `<db>_test` database, created and migrated automatically. The single `.env` lives at the repo root and is shared by docker-compose, the API and the Prisma CLI.

## Domain rules (non-negotiable)

1. **Kickoff lock is enforced on the server.** Reject any prediction write where `now >= match.kickoffAt`, checked inside the same transaction as the upsert. The UI lock is only a convenience.
2. **Other members' predictions are hidden until kickoff.** The API filters them out; the client never receives them early.
3. **Scoring is a pure function** `(prediction, finalScore) => points` with table-driven unit tests. Exact score = 3, correct goal difference = 2, correct result (win/draw/loss) = 1, otherwise 0.
4. **Settlement is idempotent.** Points are recomputed from the final score, never incremented. Re-running settlement, or a provider correcting a score, must give the same result. Queue jobs use `jobId = settle:{matchId}`.
5. **Postgres is the source of truth.** Redis leaderboards are a cache, rebuilt from SQL after settlement.
6. **Time:** store everything in UTC; display in `Asia/Jerusalem`. Test the day boundary.
7. **Football data only through `FootballDataProvider`.** Implementations: `FootballDataOrgProvider` (default), `ReplayProvider` (demos and e2e tests), later `ApiFootballProvider`. Providers return normalized DTOs; nothing outside the adapter sees provider-specific shapes.
8. **Respect provider limits.** football-data.org free tier allows 10 calls per minute; our limiter caps at 8. Record every sync in `SyncRun`, including calls used.
9. **First league's competitions:** Premier League and La Liga.

## Backend conventions

- One NestJS module per domain: `auth`, `users`, `leagues`, `matches`, `predictions`, `scoring`, `leaderboard`, `sync`, `ai`, `realtime`.
- Controllers are thin: parse input, call a service, return a DTO. Business logic lives in services.
- Every league-scoped route goes through the league membership guard. Authorization gets its own integration tests.
- Validate all input with zod schemas from `packages/shared`. Never trust the client.
- Read env only through the config module (validated with zod at startup), never `process.env` elsewhere.
- Throw NestJS HTTP exceptions; a global exception filter shapes error responses. Never leak stack traces or internal errors to clients.
- Log with pino, including the request ID. Never log passwords, tokens, cookies or full request bodies.
- Prisma: no raw SQL built by string concatenation. Never edit a migration that has already been applied; create a new one.
- LLM calls go through the `ai` module's provider interface. Validate LLM output with zod, cache results in the DB, and rate-limit per user.

## Frontend conventions

- Function components and hooks only. Server state lives in TanStack Query; no Redux.
- Every user-facing string goes through i18next (`he` and `en`). No hardcoded UI text.
- Must work in RTL (Hebrew) and LTR. Use MUI's RTL setup and logical CSS properties (`marginInlineStart`, not `marginLeft`).
- Mobile-first: most users will open the app on a phone.
- Every data view has loading, empty and error states.

## Code style

- TypeScript `strict`. No `any`; use `unknown` and narrow it. No non-null `!` without a comment explaining why it is safe.
- Prefer small, named functions and named exports.
- Do not disable lint rules to make something pass. Fix the cause, or ask.

## Testing

- Unit tests for scoring, kickoff lock, settlement and anything else with branching logic.
- Integration tests (Supertest) against a real Postgres, not mocks, for API routes and authorization.
- End-to-end (Playwright, Milestone 2) runs the core flow on `ReplayProvider`: sign up → create league → predict → replay match → leaderboard updates.
- A bug fix comes with a test that fails without the fix.

## Git

- Branches: `feat/...`, `fix/...`, `chore/...`, `docs/...`
- Conventional commits (`feat: add kickoff lock`)
- Small PRs. The PR description covers what changed, why, how it was tested, and anything the AI got wrong.
- `main` is protected; CI (lint, typecheck, test, build) must pass to merge. Merges to `main` deploy.

## Never

- Commit secrets or `.env` files (commit `.env.example` instead).
- Skip, weaken or delete tests to make CI pass.
- Change scope, add libraries or restructure folders without asking.
- Write code I have not approved a plan for.
