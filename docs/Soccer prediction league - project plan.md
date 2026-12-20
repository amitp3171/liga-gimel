# Soccer prediction league — project plan

Dec 18, 2026 · @Amit

## Overview

Liga Gimel is a private soccer prediction league: friends predict scores before kickoff, matches settle automatically, and leaderboards update live. Milestone 1 (day 14) is a deployed app with real users. Milestone 2 (day 28) adds live updates, background jobs, full test coverage of the core flow and an agentic AI feature. After that, features plug in as self-contained modules.

Pace assumed: about 3 hours a day, 7 days a week, with buffer days built in.

### The core loop

1. A user signs up, creates a league, picks competitions and shares an invite link.
2. Members predict upcoming matches. Predictions lock at kickoff, enforced by the server.
3. A sync job pulls fixtures and results from a football data provider.
4. When a match ends, settlement awards points: exact score 3, correct goal difference 2, correct result 1.
5. The league leaderboard updates, and an AI pundit writes match previews.

### What it proves to employers

| What the 15 postings ask for | Where Liga Gimel shows it |
| --- | --- |
| React, TypeScript, Node.js, SQL (12, 10, 7 and 9 of 15) | React + TS frontend, NestJS backend, PostgreSQL with Prisma |
| REST APIs and third-party integrations | Own REST API, football data provider behind an adapter, outgoing webhooks |
| Daily AI coding tools, with verification (8 of 15) | CLAUDE.md, ADRs, tests as merge gates, an AI log of mistakes caught |
| Building LLM features, agents, MCP (4 of 15) | AI pundit, “ask the league” tool-calling agent, MCP server |
| AWS, Docker, CI/CD (8, 6 and 3 of 15) | Docker Compose, GitHub Actions, deployed to AWS from day 3 |
| Testing (5 of 15) | Unit, integration and Playwright end-to-end tests in CI |
| Redis, real-time, scale | BullMQ jobs, Redis leaderboards, Socket.IO, k6 load test at kickoff |
| Monitoring and production support | Structured logs, Sentry, health checks, sync-run history |
| Ownership and real users | A live league with real friends, usage metrics, feedback-driven changes |

## Tech stack and architecture

One TypeScript monorepo with three deployables: the web app, the API, and a worker for background jobs. API and worker share one NestJS codebase with two entry points, so domain logic is written once.

```
liga-gimel/
  apps/
    web/        React + Vite SPA
    api/        NestJS: REST + Socket.IO (entry: main.ts)
                worker entry: worker.ts (BullMQ processors)
  packages/
    shared/     zod schemas + TS types used by web and api
  docs/
    adr/        architecture decision records
    ai-log.md   AI mistakes caught, by date
  docker-compose.yml, docker-compose.prod.yml
  CLAUDE.md
```

| Layer | Choice | Why |
| --- | --- | --- |
| Monorepo | pnpm workspaces | Shared types between web and API, one CI pipeline |
| Frontend | React + Vite + TypeScript, MUI, TanStack Query, React Router, i18next | You are fast in MUI, and it supports RTL well |
| Backend | NestJS | Named in 3 postings; modules and DI give you architecture to discuss |
| Validation | zod schemas in packages/shared | One contract for forms, API input and LLM output |
| Database | PostgreSQL + Prisma | Prisma is named by the algo-trading posting; migrations tell a schema story |
| Jobs and cache | Redis + BullMQ | Scheduled syncs, settlement, reminders, rate limiting |
| Real-time | Socket.IO through a NestJS gateway, Redis pub/sub | Live scores and leaderboards; works across instances |
| Auth | JWT access token + rotating refresh token in an httpOnly cookie, argon2 | Standard, and every step is explainable |
| AI | LLM API behind a small provider interface | Swap Anthropic or OpenAI without touching features |
| Tests | Jest + Supertest (API), Vitest + Testing Library (web), Playwright (e2e) | Jest is the NestJS default and named by Taboola |
| Infra | Docker Compose on one AWS EC2 instance, Caddy for HTTPS, images in GitHub Container Registry | Cheap and simple; managed AWS services come later as a module |
| CI/CD | GitHub Actions: lint, typecheck, test, build on every PR; deploy on merge to main | Every merge goes live |
| Observability | pino structured logs with request IDs, Sentry, health endpoints | Enough to debug production from day one |

*Diagram: API and worker share one codebase; Postgres is the source of truth (Matchday architecture · 3 deployables, 2 data stores, 2 external APIs)*

The worker writes results to Postgres and publishes events through Redis; the API pushes them to browsers over Socket.IO.

## Data model

Nine tables cover Milestone 1. A prediction belongs to a user and a match, and a league leaderboard sums its members’ points over the league’s competitions. Per-league custom scoring is a later module, which gives you a real schema-migration story.

| Table | Key fields | Constraints and notes |
| --- | --- | --- |
| User | id, email, displayName, passwordHash, locale (he/en), createdAt | unique email |
| League | id, name, ownerId, inviteCode, createdAt | unique inviteCode; rotate code on demand |
| LeagueMember | leagueId, userId, role (OWNER, ADMIN, MEMBER), joinedAt | unique (leagueId, userId) |
| LeagueCompetition | leagueId, competitionId | which competitions a league plays |
| Competition | id, provider, externalId, name, season | unique (provider, externalId) |
| Team | id, provider, externalId, name, shortName, crestUrl | unique (provider, externalId) |
| Match | id, provider, externalId, competitionId, homeTeamId, awayTeamId, kickoffAt (UTC), status, homeScore, awayScore, settledAt | status: SCHEDULED, LIVE, FINISHED, POSTPONED, CANCELLED |
| Prediction | id, userId, matchId, homeGoals, awayGoals, points (null until settled), updatedAt | unique (userId, matchId) |
| SyncRun | id, provider, kind, startedAt, finishedAt, callsUsed, status, error | quota tracking and an ops view |

Added in Milestone 2 and later: AiGeneration (matchId, kind, model, promptVersion, output, tokens, cost), Notification, and PredictionScore (per-league points).

### Rules that interviewers will poke at

- **Kickoff lock lives on the server.** The API rejects any write where now ≥ kickoffAt, inside the same transaction as the upsert. The UI lock is only a convenience.
- **Others’ predictions stay hidden until kickoff.** The API filters them out; the frontend never receives them early.
- **Settlement is idempotent.** Points are recomputed from the final score, never incremented, so re-running settlement or a provider score correction gives the same result.
- **Postgres is the source of truth.** The Redis leaderboard (Milestone 2) is a cache, rebuilt from SQL after each settlement.
- **Scoring is a pure function** with table-driven unit tests: (prediction, final score) → points.
- **Time:** store UTC, display Asia/Jerusalem, and test the day boundary.

## Football data strategy

Start on the football-data.org free tier, behind a provider interface, and build a replay simulator so a demo never depends on a live match. Delayed scores are fine for settling predictions; live scores are a paid upgrade you can add later without code changes outside one adapter.

| Provider | Free tier | Paid step up | Role in Liga Gimel |
| --- | --- | --- | --- |
| [football-data.org](https://www.football-data.org/pricing) | 12 competitions (Premier League, La Liga, Bundesliga, Serie A, Ligue 1, Champions League and others), 10 calls per minute, delayed scores and schedules | €12/month adds live scores and 20 calls per minute | Default provider from day 5 |
| [API-Football](https://www.api-football.com/pricing) | 100 requests per day, all endpoints; third-party comparisons report that free access covers past seasons only | $19/month for 7,500 requests per day | Add-on module for the Israeli Premier League and minute-by-minute events |

The Israeli Premier League is not in football-data.org’s free 12, so the first leagues should use European competitions.

### The adapter

```ts
interface FootballDataProvider {
  listCompetitions(): Promise<CompetitionDto[]>;
  listMatches(q: { competitionId: string; from: Date; to: Date }): Promise<MatchDto[]>;
  getMatch(externalId: string): Promise<MatchDto>;
}
// FootballDataOrgProvider | ApiFootballProvider | ReplayProvider, chosen by env
```

Every provider returns the same normalized DTOs, so sync, settlement and the UI never see provider-specific shapes. This is ADR-002.

### Sync schedule and quota budget

- **Fixtures:** every 6 hours per competition. With 4 competitions that is 16 calls a day.
- **Near kickoff:** every 2 minutes, one call per competition that has a match between kickoff and kickoff + 150 minutes.
- **Rate limit:** a BullMQ limiter caps calls at 8 per minute, under the provider’s 10. Every run is written to SyncRun with calls used.

### Replay simulator

Record one real finished match as a JSON timeline (status changes and goals with minutes). ReplayProvider plays it back at 1 match minute per 2 seconds, through the same sync and settlement path as real data. It serves three jobs:

- **Interviews:** start a match from the admin page and watch scores and leaderboards move, any day of the week.
- **End-to-end tests:** deterministic results for Playwright.
- **Load tests:** a repeatable kickoff spike for k6.

## Milestone 1: days 1–14, presentable

By day 14 Liga Gimel runs at a public HTTPS address, you and at least 5 friends are predicting real matches in one league, CI is green, and the README and a 2-minute demo video are done. Days 7 and 14 carry slack on purpose.

### Week 1: foundation

**Day 1 — Repo and tooling**

- [x] pnpm monorepo: apps/web, apps/api, packages/shared; TypeScript strict, ESLint, Prettier
- [x] docker-compose.yml with Postgres and Redis
- [ ] GitHub repo (public), branch protection on main, issue board with this plan’s tasks (repo, protection and issues done; project board pending, #4)
- [x] CLAUDE.md v1 and ADR-001 (monorepo + NestJS)

**Day 2 — API skeleton**

- [x] NestJS app with a config module that validates env with zod
- [x] Prisma schema for the nine tables, first migration, seed script
- [x] /health endpoint (DB + Redis), pino logger with request IDs, global exception filter

**Day 3 — CI/CD and first deploy**

- [x] GitHub Actions: lint, typecheck, test, build on every PR
- [ ] Multi-stage Dockerfiles; images pushed to GitHub Container Registry (deferred: working locally for now)
- [ ] EC2 instance with Docker Compose and Caddy; deploy on merge to main (deferred)
- [ ] AWS billing alarm; a “hello” page live on HTTPS (deferred)

**Day 4 — Auth**

- [ ] Register and login, argon2 hashing, JWT access token + rotating refresh cookie, /me
- [ ] Auth guard; login and register pages; protected routes in the web app
- [ ] Unit tests for the auth service

**Day 5 — Football data**

- [ ] FootballDataProvider interface and the football-data.org implementation
- [ ] Sync service that upserts competitions, teams and matches; admin-only trigger endpoint
- [ ] Real fixtures in the production database

**Day 6 — Leagues**

- [ ] Create league, pick competitions, invite link, join, members list, roles
- [ ] Guard that checks league membership on every league route, with tests

**Day 7 — Buffer and review**

- [ ] Catch up on anything that slipped; refactor what you are not proud of
- [ ] ADR-002 (provider adapter); README skeleton

### Week 2: the product

**Day 8 — Predictions**

- [ ] Upcoming matches page grouped by day in Israel time, with team crests
- [ ] Prediction form with optimistic updates (TanStack Query)
- [ ] Server-side kickoff lock + tests for the edge cases (1 second before and after)

**Day 9 — Scoring and settlement**

- [ ] Scoring as a pure function with table-driven tests
- [ ] Idempotent settlement service; scheduled result sync (@nestjs/schedule for now, BullMQ in Milestone 2)

**Day 10 — Leaderboard**

- [ ] SQL aggregation per league; leaderboard page
- [ ] Match page that reveals everyone’s predictions only after kickoff

**Day 11 — First AI feature: match preview**

- [ ] Build context from your own DB: last 5 results of each team, head-to-head, league table position
- [ ] Ask the LLM for a short preview as JSON, validated with zod; Hebrew and English
- [ ] Cache one preview per match in the DB; per-user rate limit

**Day 12 — Hebrew, RTL and mobile**

- [ ] i18next with he/en, MUI RTL, language switch
- [ ] Mobile-first layout (your users will be on phones), loading skeletons, empty states

**Day 13 — Replay simulator and demo data**

- [ ] ReplayProvider with one recorded match; admin “replay match” button
- [ ] Seeded demo league with fake users, for interviews

**Day 14 — Ship v0.1.0**

- [ ] README: problem, screenshots or GIF, architecture diagram, how to run, decisions
- [ ] Record a 2-minute demo video
- [ ] Invite your friends’ group to a real league; tag v0.1.0

## Milestone 2: days 15–28, production-grade

By day 28 leaderboards move live during a real match, all scheduled work runs on BullMQ, the core flow has end-to-end tests in CI, errors reach Sentry, and the “ask the league” agent works. You also have at least 10 active users and a week of usage data.

### Week 3: jobs and real-time

**Days 15–16 — Worker and queues**

- [ ] Worker entry point in the same NestJS codebase, deployed as its own container
- [ ] Repeatable jobs: fixtures sync, near-kickoff polling; settlement jobs with jobId = settle:{matchId}
- [ ] Provider rate limiter (8 calls per minute); Bull Board admin page

**Days 17–18 — Real-time**

- [ ] Socket.IO gateway with rooms per league and per match, authenticated on connect
- [ ] Worker publishes score and settlement events over Redis pub/sub; API pushes them to clients
- [ ] Redis sorted-set leaderboard, rebuilt from SQL after each settlement

**Day 19 — Reminders**

- [ ] Delayed job 2 hours before kickoff: email members who have not predicted (Resend or similar)
- [ ] User setting to turn reminders off

**Day 20 — Buffer and review**

- [ ] ADR-003 (worker and queues), ADR-004 (real-time design)
- [ ] Fix what real users reported in week 2

### Week 4: quality, AI, security

**Days 21–22 — Tests that gate merges**

- [ ] Supertest integration tests against a real Postgres in CI (Testcontainers or a compose service)
- [ ] Authorization tests: a user can never read another league’s data
- [ ] Playwright e2e on the replay provider: sign up → create league → predict → replay match → leaderboard updates

**Day 23 — Observability**

- [ ] Sentry in web and API, request IDs across logs and jobs
- [ ] Free uptime monitor on /health; admin page listing recent SyncRuns and failures

**Days 24–25 — Agentic AI: “ask the league”**

- [ ] Chat where the LLM calls typed, read-only tools: getLeaderboard, getPredictions, getMatchStats
- [ ] Tools are scoped to the asking user’s leagues; every tool call is logged
- [ ] Streaming answers; per-user rate limit and a daily token budget

**Day 26 — Security pass**

- [ ] Rate limiting (@nestjs/throttler), helmet, strict CORS, validation on every input
- [ ] Secrets out of the repo; dependency audit in CI

**Day 27 — Users and metrics**

- [ ] Event table for key actions; weekly active users, predictions per matchday
- [ ] Ask your users for feedback; fix the top 3 issues

**Day 28 — Ship v0.2.0**

- [ ] Update README, architecture diagram and demo video; tag v0.2.0
- [ ] Post a short write-up on LinkedIn with the demo video

## Add-on modules: week 5 onward

Each module is 2–5 days, ships on its own, and adds one interview story. Suggested order: MCP server, evals and tracing, load test, managed AWS, then whatever your users ask for.

| Module | Days | What you build | Which postings it answers |
| --- | --- | --- | --- |
| MCP server | 3–4 | Read tools (fixtures, leaderboard, my predictions) and one authenticated write tool (submit prediction), used from Claude Desktop or Claude Code | Taboola, Adte |
| LLM evals + Langfuse tracing | 3–4 | A set of 30 saved match contexts; checks for valid JSON, facts that match your DB, correct language; cost and latency per call | Taboola, Cover |
| Kickoff load test | 2–3 | k6 script: 1,000 virtual users predicting in the last minute plus socket fan-out; fix one bottleneck and publish before/after numbers | Adte, Taboola |
| Managed AWS | 4–5 | RDS Postgres, ECS Fargate, S3 + CloudFront for the web app, infrastructure as code (CDK or Terraform) | 8 of 15 mention AWS |
| Custom league scoring | 3 | Per-league rules (derby double points, underdog bonus), PredictionScore table, migration with backfill | CRM company (data modeling, evolving systems) |
| Admin and ops dashboard | 3 | MUI DataGrid views of sync runs, queue health, quota use, errors | Ivory and Signalz (data-heavy UIs) |
| Public API + webhooks | 3 | OpenAPI docs from NestJS, API keys, signed outgoing webhooks on settlement with retries | Algo-trading company (webhooks), CRM company |
| Second data provider | 2–3 | ApiFootballProvider for the Israeli Premier League; failover between providers | Integration skills in most postings |
| PWA + web push | 2–3 | Installable app, push reminders instead of email | ZEDGE (consumer products) |
| Telegram bot | 3 | Predict and check the table from a bot, through the same API | Navan, Cover (automations) |
| Seasons and achievements | 3 | Streaks and badges computed by jobs, season archive | Product sense |

## AI-native workflow and repo standards

Every posting that mentions AI tools asks how you check their output, so the repo shows the workflow openly. One rule above all: never merge code you can’t explain line by line.

### What lives in the repo

- **CLAUDE.md:** stack, commands, folder conventions, error handling, naming, and hard rules (no `any`, no logic in controllers, every league route behind the membership guard). Update it whenever the agent repeats a mistake.
- **docs/adr/:** one page per decision: context, decision, alternatives, consequences. Aim for 6–8 by day 28.
- **docs/ai-log.md:** dated entries of agent mistakes you caught and how (a missing auth check, a timezone bug, an N+1 query). This becomes interview material.
- **Conventional commits, small PRs** with a template: what, why, how it was tested, what the AI got wrong.

### The loop for each feature

1. Write the issue with acceptance criteria.
2. Ask the agent for a plan; edit the plan before any code is written.
3. For domain logic (scoring, locking, settlement), have tests written first and read them yourself.
4. Let the agent implement on a branch.
5. Review the diff yourself, run everything locally, click through the feature.
6. Open the PR; CI must be green to merge.

Once the base is stable, run two agents in parallel on separate git worktrees, for example a page and its endpoint. Taboola names coordinating several agents as a skill.

### Merge gates

- TypeScript strict, lint, and build pass
- Unit tests for scoring, locking and settlement
- Integration tests for authorization
- Playwright e2e for the core flow (from Milestone 2)

## Presenting it in interviews

One of the postings spells out what interviewers probe: a system you built, its architecture decisions, the challenges, real-world use and your own contribution. Liga Gimel should give you a prepared answer for each.

### 5-minute demo script

1. **The problem and the users (30 s):** a real league, how many people, how many predictions.
2. **The core loop, live (90 s):** predict a match, start a replay from the admin page, watch scores and the leaderboard move in two browser windows.
3. **AI (60 s):** a match preview, then “ask the league” with its tool calls visible in logs or Langfuse.
4. **Engineering (90 s):** the architecture diagram, the CI pipeline, the tests, one ADR.
5. **What’s next (30 s):** the next module and why.

### Stories to prepare

| Topic | Story from Liga Gimel |
| --- | --- |
| Hardest bug | A double settlement or a kickoff-lock edge case, and how idempotency fixed it |
| A tradeoff | Free delayed data vs paid live data; Postgres as truth vs Redis for speed |
| Scale | The kickoff spike: k6 numbers before and after your fix |
| Working with AI | A mistake from ai-log.md and the test that caught it |
| Product sense | Something users asked for, and what you changed |

### Numbers to collect from day 14

- Active users per week and predictions per matchday
- Matches settled automatically, and failed syncs
- p95 API latency, CI duration, number of tests
- LLM cost per preview and per chat answer

CV line template: “Built and run Liga Gimel, a real-time soccer prediction platform (React, NestJS, PostgreSQL, Redis, AWS) used by N people, with LLM match previews and a tool-calling assistant.”

## Risks and open decisions

The biggest risk is scope: the milestone definitions above are fixed, and every new idea goes into the modules table instead.

| Risk | Mitigation |
| --- | --- |
| Scope creep | Fixed definitions of done for days 14 and 28; new ideas become modules |
| Learning NestJS slows week 1 | Read the NestJS fundamentals docs before day 2; day 7 is a buffer |
| Free data is delayed or limited | Adapter pattern; €12/month for live scores only if users want it |
| No live match during an interview | Replay simulator and the seeded demo league |
| Users stop predicting | Reminder emails, start with one active group, launch before a busy matchday |
| AWS bill surprises | Billing alarm on day 3, one small instance until the managed-AWS module |
| LLM costs | Cache previews per match, per-user rate limits, a cheaper model for previews |

### Decide before day 1

- [x] Name: Liga Gimel
- [x] First league’s competitions: Premier League + La Liga (both in the free 12)
- [ ] LLM provider for match previews: decide by day 10 (it sits behind an interface, so this is reversible)
- [x] Repo: one public monorepo, liga-gimel, from day 1

### Sources

- [football-data.org pricing](https://www.football-data.org/pricing)
- [API-Football pricing](https://www.api-football.com/pricing)
