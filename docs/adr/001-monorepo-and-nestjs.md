# 001. pnpm monorepo with a NestJS 11 backend

- Status: Accepted
- Date: 2026-12-18

## Context

Liga Gimel has a React web app, a REST + Socket.IO API, and (from Milestone 2) a background worker. Web and API must agree on the same request and response shapes, and the same zod schemas validate web forms, API input and LLM output. One developer works on it about 3 hours a day, so tooling has to stay simple, and the architecture should be easy to explain in an interview.

## Decision

1. **One pnpm workspace monorepo**: `apps/web`, `apps/api`, `packages/shared`. Root scripts (`dev`, `lint`, `typecheck`, `test`, `build`) run across packages with `pnpm --recursive`. One ESLint flat config, one Prettier config and one strict `tsconfig.base.json` at the root.
2. **NestJS 11 for the API and the worker**: one codebase, two entry points (`main.ts`, later `worker.ts`), so domain logic is written once.
3. **NestJS 11, not 12.** NestJS 12 (current at the time of writing) ships as ESM only. NestJS 11 is CommonJS and still receives patch releases (11.2.14 on 2026-12-16). Staying on 11 keeps Jest + ts-jest working without Node's experimental ESM flag, and matches the stack in CLAUDE.md.
4. **`packages/shared` is compiled to CommonJS** (`tsc`, `module: NodeNext`) for the API, and also exposes its TypeScript source through a custom `source` export condition. The web app (Vite) resolves that condition, so it compiles shared from source and never depends on a stale build. The API uses `dist/`, so root scripts build shared first.
5. **Pinned toolchain**: pnpm 10.34.10 through Corepack (`packageManager` field), Node 22 or later, TypeScript 5.9.3. TypeScript 5.9 is the version NestJS CLI 11 bundles and that typescript-eslint and ts-jest support. Dependency versions are pinned exactly.

## Alternatives considered

- **Turborepo or Nx on top of the workspace**: build caching and task graphs. Not needed at this size; `pnpm --recursive` already runs scripts in dependency order. Can be added later without restructuring.
- **Separate repositories for web and API**: shared types would need a published package and coordinated releases. Too much overhead for one developer.
- **Express or Fastify without NestJS**: less framework to learn, but no built-in modules, dependency injection, guards or gateway, all of which the plan relies on (membership guard, Socket.IO gateway, worker entry point).
- **NestJS 12 with Vitest for API tests**: the newer stack, but it changes the agreed test runner, and Vitest's default compiler does not emit the decorator metadata NestJS dependency injection needs, so it would require SWC plugins as well.
- **NestJS 12 with Jest in ESM mode**: depends on `--experimental-vm-modules`, which is fragile.
- **TypeScript 6 or 7**: TypeScript 7 is not supported by typescript-eslint or ts-jest; TypeScript 6 is newer than what NestJS CLI 11 bundles.

## Consequences

- Shared types and schemas change in one commit together with their users.
- Root `lint`, `typecheck`, `test` and `dev` build `packages/shared` first, because the API reads its compiled output. This costs a few seconds per run.
- A future move to NestJS 12 is a separate migration (ESM, test runner), and should get its own ADR.
- pnpm 11 and later need a newer Corepack than the one bundled with Node 22.16; upgrading pnpm means updating Corepack too.
