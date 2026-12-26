# Motherboard web application

See the [project guide](../README.md) for local setup and demo accounts. The [rollout checklist](../docs/pilot-readiness.md) covers the release checks.

The Next.js App Router renders the authenticated workspace. The browser sends a restricted operation and input to `app/api/cafe/route.ts`. Shared Zod schemas reject unknown operations and fields. Calls use the signed-in identity. PostgreSQL enforces the same permissions and performs the final loyalty calculation. The database migrations and private ledger are authoritative.

Use `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test:unit`, `npm.cmd run test:db` and `npm.cmd run build` for development verification. See the project guide for browser and restore tests. On Windows, an old Next.js build cache can interfere with a production rebuild. For a fresh output directory, set `$env:CAFE_NEXT_DIST='.checks/production'` before running the build and start commands in the same shell. Do not copy local keys or fictional passwords to a hosted project.
