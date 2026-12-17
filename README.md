# Café OS

Café OS runs loyalty alongside a café's POS. The owner sets up outlets, staff, earning and free food or coffee rewards. Staff look up customers by mobile and record the eligible subtotal against the printed receipt. Customers sign in with a verified email to see points and approve a reward. Owners review reversals, corrections and interrupted checkouts with an authenticator.

The current release is for local rehearsal with fictional records. See [pilot readiness](docs/pilot-readiness.md) before any real-customer use.

## Start the local demo in Windows

Open Docker Desktop. From the project folder, run the following commands.

```powershell
Set-Location .\web
npm.cmd ci
if (-not (docker network ls --filter 'name=^cafe-os-local$' --format '{{.Name}}')) {
  docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 cafe-os-local
}
npx.cmd supabase start --network-id cafe-os-local
npx.cmd supabase migration up
```

For a fresh checkout, copy `.env.example` to `.env.local`. Set the application URL to the local Supabase Project URL and use its publishable key. Keep the admin key out of the app and version control.

```powershell
npm.cmd run demo:seed
npm.cmd run dev -- --hostname 127.0.0.1
```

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

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test:unit
npm.cmd run test:db
npm.cmd run test:tenant-isolation
npm.cmd run test:restore
npm.cmd run reconcile
npm.cmd run build
npm.cmd run test:e2e
```

Database and restore tests use disposable fictional databases. Browser tests use Chrome by default. Keep Supabase running while testing. On this Windows installation the CLI reports wildcard listeners even on the loopback-configured bridge. Use a private local environment with fictional records and consult the [listener check](docs/pilot-readiness.md#check-the-local-environment). To stop the stack while keeping the database volume, run `npx.cmd supabase stop` from the web directory. Stop Next.js with Ctrl+C.

## Product and operations

- [Loyalty rules](docs/loyalty-rules.md)
- [Founder rehearsal](docs/founder-acceptance-tests.md)
- [Permission boundaries](docs/permissions.md)
- [Pilot readiness](docs/pilot-readiness.md)
- [Privacy operations](docs/privacy-operations.md)
- [Backup and recovery](docs/backup-and-recovery.md)
- [Development roadmap](ROADMAP.md)
