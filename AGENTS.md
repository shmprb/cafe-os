# Café OS engineering guide

When this repository sits inside the Obsidian workspace, follow the parent `../AGENTS.md` for workspace memory. Read [README.md](README.md) and [handoff_state.json](handoff_state.json) for setup and current work.

## Plain-English communication

- Write all owner-facing updates, reports, plans, and handoffs in plain English. Assume the project owner has no prior technical background. Avoid unnecessary jargon and acronyms. Briefly explain any technical term the owner needs to understand when it first appears.
- After each major step, explain what was done, what happened, and what it means for the app. In reports, lead with the bottom line. For each issue, say who is affected, what they would experience, what needs to change, and how we will know it works. Keep exact file names, commands, and error messages in a short evidence section where useful.

## Repo map

| Path | Purpose |
| --- | --- |
| `web/app`, `web/features`, `web/components` | Next.js App Router and React interfaces for owners, staff and customers |
| `web/lib` | Request schemas, shared API client, workspace reads and session-scoped Supabase clients |
| `web/supabase/migrations`, `web/supabase/tests` | PostgreSQL authorization, loyalty transactions and pgTAP tests |
| `web/tests`, `checks` | App tests, static checks and locked acceptance cases |
| `.agents`, `progress.txt`, `feature_list.json`, `handoff_state.json` | Executor adapter, engineering lessons and current work |

## Architecture invariants

- PostgreSQL enforces café, outlet, role and owner MFA authorization. Apply RLS and RPC grants in forward migrations. UI visibility and request validation supplement database authorization.
- Café data writes go through the `web/app/api/cafe/route.ts` operation allowlist and session-scoped RPCs. Browser Supabase access is for authentication. Keep privileged clients in local tooling outside the application runtime.
- Amounts travel as integer paise and points as integers. Checkout, loyalty ledger entries, and audit history commit together. Preserve receipt deduplication, request idempotency and the original rule version on retries and corrections.
- Use fictional records for local tools and tests. Keep environment files, provider secrets and customer records outside Git and executor plans.

## Triage and verification

1. Address tenant or role leaks, broken sessions, duplicate or partial transactions, then crashes.
2. Fix deterministic behavior at its owning layer and cover the affected boundary. Update forward migrations and database tests together.
3. Refine the interface or capture unresolved pilot work in the handoff. Update `feature_list.json`, append to `progress.txt`, and align the handoff date when advancing work.

Run these commands from the repo root after installing dependencies with `npm --prefix web ci`.

| Command | Use |
| --- | --- |
| `node checks/gate.mjs --fast` | ESLint security rules, secret scanner, Supabase AST sensor and handoff validation |
| `node checks/gate.mjs --unit web/tests/unit/loyalty.test.ts` | Targeted app unit tests. Omit the file to run the app and harness unit suites. |
| `node checks/gate.mjs --eval --regression-lock` | Verify offline acceptance cases against committed outcomes |
| `node checks/gate.mjs` | Full gate with type checking, isolated production build, unit and database tests, and locked evals. Start local Supabase first. |

Run `npm --prefix web run test:e2e` with the local stack for changed browser flows. Review [permissions](docs/permissions.md) and [loyalty rules](docs/loyalty-rules.md) when touching those areas.
