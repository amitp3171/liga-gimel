# Architecture decision records

One file per decision, numbered in order: `NNN-short-title.md`. An accepted ADR is not edited to change its decision; write a new ADR that supersedes it.

| ADR                               | Title                                                        | Status   |
| --------------------------------- | ------------------------------------------------------------ | -------- |
| [001](001-monorepo-and-nestjs.md) | pnpm monorepo with a NestJS 11 backend                       | Accepted |
| [002](002-auth-tokens.md)         | Authentication: short-lived JWTs and rotating refresh tokens | Accepted |

## Template

```markdown
# NNN. Title

- Status: Proposed | Accepted | Superseded by NNN
- Date: YYYY-MM-DD

## Context

What problem or force makes a decision necessary.

## Decision

What we will do.

## Alternatives considered

What else we looked at, and why not.

## Consequences

What becomes easier, what becomes harder, and what we must now keep true.
```
