# Café OS

Café OS runs loyalty alongside a café's POS. The owner sets up outlets, staff, earning and free food or coffee rewards. Staff look up customers by mobile and record the eligible subtotal against the printed receipt. Customers sign in with a verified email to see points and approve a reward. Owners review reversals, corrections and interrupted checkouts with an authenticator.

The current release is for local rehearsal with fictional records. See [pilot readiness](docs/pilot-readiness.md) before any real-customer use.

## Start the local demo in Windows

Open Docker Desktop. Use this private demo with fictional data only. It runs the database, sign-in, data service and local email inbox through Docker Compose. It uses a separate data volume from the original Supabase CLI project. It does not move your existing records.

If an older project is running, stop it first or choose unused ports in `web/supabase/config.jsonc` for api, db and local_smtp. Use a unique project_id for a second copy. Preserve any previous `web/.env.local` outside the repository before first setup. The launcher refuses to overwrite settings from another project.

From the project folder run

```powershell
Set-Location .\web
npm.cmd ci
npm.cmd run local:start
npm.cmd run demo:seed
npm.cmd run dev -- --hostname 127.0.0.1
```

Startup checks the published addresses, applies outstanding database updates and creates the public app settings in `.env.local`. Keep the separate, ignored `.env.<project>-private.local` file private and together with its local volume. Losing it prevents reuse of that volume. The sample loader can be run again after interruption. It preserves existing users and sales. See [private setup checks](docs/pilot-readiness.md#check-the-local-environment) if startup fails.

Open [Café OS](http://127.0.0.1:3000/auth/login). Use the fictional team password `LocalCafeDemo26!`. An owner sets up a two-step authenticator the first time. From the **Customer** tab, enter the customer email and read the six-digit code from the [local mail inbox](http://127.0.0.1:54324).

| Email | Role |
|---|---|
| staff@cornercup.example.com | Market Road staff |
| owner@cornercup.example.com | Corner Cup owner with Market Road and Riverside |
| owner@dailydrip.example.com | Daily Drip owner with Station Road |
| aarav@cornercup.example.com | Corner Cup customer, mobile 9820011111 |

Aarav starts with 1,200 available points in a fresh demo. Enter ₹300 and choose Premium coffee to rehearse the 1,000-point reward. After the customer approves and the cashier saves the POS receipt, the expected balance is 200 available and 30 pending. The preset Meera number is 9820022222. The same Aarav number at Daily Drip belongs to a separate café record.

### Invite an owner

From the web directory, run `npm.cmd run pilot:invite -- new.owner@example.com` on the local fictional stack. Treat the returned 48-hour code as private. Open **Create your account**, choose Café owner, paste the code and verify the account through the local inbox. The owner chooses the café and outlet, confirms the rate, sets a reward and enables checkout.

### Run the checks

From the repository root, run `node checks/gate.mjs` with Docker Desktop running. The gate creates and removes its own fictional project for the clean setup and restart checks. It checks lint, security, types, a separate production build, unit and database tests, and locked acceptance cases. From the `web` directory, run the individual checks below for targeted verification.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test:unit
npm.cmd run test:install -- --partial
npm.cmd run test:db
npm.cmd run test:tenant-isolation
npm.cmd run test:restore
npm.cmd run reconcile
npm.cmd run build
npm.cmd run test:e2e
```

Database and restore checks use disposable databases. Keep the private demo running for individual database and Chrome tests. Browser tests create fictional accounts, customers and sales. Run them only on a test copy. The cashier tests cover an interrupted reply, staff access removal and a changed earning rate in separate test cafés. The owner test covers both password reset routes and a return link. Repeat with `npm.cmd run test:e2e -- --workers=2` for overlapping journeys.

Stop the app with Ctrl+C. From `web`, use `npm.cmd run local:stop` to stop this private project and retain its data. Restart with `npm.cmd run local:start`.

## Product and operations

- [December audit repairs and remaining checks](docs/local-audit-repairs.md)
- [Loyalty rules](docs/loyalty-rules.md)
- [Founder rehearsal](docs/founder-acceptance-tests.md)
- [Permission boundaries](docs/permissions.md)
- [Pilot readiness](docs/pilot-readiness.md)
- [Privacy operations](docs/privacy-operations.md)
- [Backup and recovery](docs/backup-and-recovery.md)
- [Development roadmap](ROADMAP.md)
