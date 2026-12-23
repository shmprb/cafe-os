# Café OS engineering lessons

- Run new migrations against the disposable test database via `npm --prefix web run test:db`. It checks role and outlet access, pgTAP assertions and checkout consistency without resetting the demo database.
- Use the session-bound client for app RPCs. Owner UI visibility does not replace MFA and membership checks in the database.
- Keep the original receipt, request ID and rule version when reconciling interrupted checkouts. Check the recorded result before reissuing a mutation.
- Run the full gate from the repo root. Its `.checks/gate` build is separate from the `.checks/production` preview.
- DeepSeek Executor v2 detects changed Python test files automatically. For TypeScript changes the adapter runs all fast unit tests, and a sprint can name a single file with `node checks/gate.mjs --unit web/tests/unit/loyalty.test.ts`.
