# Maître

Founders use a [separate local website](docs/super-admin.md) at [founder.localhost:3341](http://founder.localhost:3341/). Customers use [their own site](http://customer.localhost:3351/) for rewards and table orders. Owners and staff sign in at [the team site](http://127.0.0.1:3000/auth/login).

Open **Marketing** in the owner workspace for loyalty cards, feedback, Google review links, referral vouchers, QR codes, messaging channels, automated offers and results. Run `npm.cmd run marketing -- --watch` from web alongside the local site for scheduled offers. See [marketing setup](docs/marketing.md). External messages stay local in preview.

Maître runs loyalty and table ordering alongside a café's POS. The owner sets up outlets, staff, menu items, table QR codes, earning and free food or coffee rewards. Signed-in customers can scan a table QR to order and pay at the counter. Staff can place orders for customers, manage the kitchen queue and record loyalty at the counter. Customers sign in with a verified email to see points and approve a reward. Owners review reversals, corrections and interrupted checkouts with an authenticator.

The current release is for local rehearsal with fictional records. See [pilot readiness](docs/pilot-readiness.md) before any real-customer use.

## Start the local demo in Windows

Install [Node.js](https://nodejs.org/) version 22, the version Maître is tested on, and open Docker Desktop. Use this private demo with fictional data only. It runs the database, sign-in, data service and local email inbox through Docker Compose. It uses a separate data volume from the original Supabase CLI project. It does not move your existing records.

If an older project is running, stop it first or choose unused ports in `web/supabase/config.jsonc` for api, db and local_smtp. Use a unique project_id for a second copy. Preserve any previous `web/.env.local` outside the repository before first setup. The launcher refuses to overwrite settings from another project.

From the project folder run

```powershell
Set-Location .\web
npm.cmd ci
npm.cmd run local:start
npm.cmd run demo:seed
npm.cmd run build
npm.cmd run start -- --hostname 127.0.0.1 --port 3000
```

In a second PowerShell window in the same web folder, run `npm.cmd run start:customer`. Both sites use the same build. See [local sites](docs/super-admin.md) for the founder launcher and custom addresses.

Startup checks the published addresses, applies outstanding database updates and creates the public app settings in `.env.local`. Keep the separate, ignored `.env.<project>-private.local` file private and together with its local volume. Losing it prevents reuse of that volume. The sample loader can be run again after interruption. It preserves existing users and sales. `npm.cmd run local:check` tells you if the database is missing an update or no longer matches this copy of the project. See [private setup checks](docs/pilot-readiness.md#check-the-local-environment) if startup fails.

Open [Maître](http://127.0.0.1:3000/auth/login). Use the fictional team password `LocalCafeDemo26!`. An owner sets up a two-step authenticator the first time. Open [Customer sign in](http://customer.localhost:3351/auth/login), enter the customer email and read the six-digit code from the [local mail inbox](http://127.0.0.1:54324).

| Email | Role |
|---|---|
| staff@cornercup.example.com | Market Road staff |
| owner@cornercup.example.com | Corner Cup owner with Market Road and Riverside |
| owner@dailydrip.example.com | Daily Drip owner with Station Road |
| aarav@cornercup.example.com | Corner Cup customer, mobile 9820011111 |

Aarav starts with 1,200 available points in a fresh demo. Enter ₹300 and choose Premium coffee to rehearse the 1,000-point reward. After the customer approves and the cashier saves the POS receipt, the expected balance is 200 available and 30 pending. The preset Meera number is 9820022222. The same Aarav number at Daily Drip belongs to a separate café record.

### Table ordering

The demo seed adds sample menu items and one table for each outlet. From the owner workspace:

- Open **Menu** to add items, categories, prices and availability. Menu prices are the final selling prices.
- Open **Tables & QR** to add tables per outlet and get a QR code and ordering link for each table.

Customers must be signed in and linked to the café to order from a table QR. The link preserves the table through customer sign-in, and the order reaches the staff **Orders** queue automatically. The customer pays at the counter.

From a staff login, open **Orders** to find or register the customer, choose a table or counter/takeaway, add menu items and send the order. Staff can move an order through **Received → Preparing → Ready → Served**, cancel an unpaid order with a reason, and mark payment received at the counter.

When an order is marked paid, Maître records a loyalty sale for the order total at the current earning rate, so the points become pending until the next day in India. Paid orders cannot be cancelled in the orders queue; handle payment or refund corrections in the café's POS and loyalty reversal flow. Table ordering does not take online payments.

### Invite an owner

Choose **Create your account** on the team site. Select **Owner**, enter your full name, email, mobile number and password, then choose **Email me a code**. Enter the six-digit code from the local inbox and select **Verify email code**. Set up your authenticator, name the café and outlet, confirm the rate, add a reward and activate loyalty.

### Run the checks

From the repository root, run `node checks/gate.mjs` with Docker Desktop running. The gate creates and removes its own fictional project for the clean setup and restart checks. It checks lint, security, the button names in these guides, types, a separate production build, unit and database tests, and locked acceptance cases. It does not run the browser tests, and its last message says so. Run those separately before a release, as described below. From the `web` directory, run the individual checks below for targeted verification.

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

Database and restore checks use disposable databases. Keep the private demo running for individual database and Chrome tests. Browser tests create fictional accounts, customers and sales. Run them only on a test copy. The cashier tests cover an interrupted reply, staff access removal, a changed earning rate in separate test cafés, and a rate change during a pending reward approval. The owner test covers both password reset routes and a return link; another test covers a signed-out staff onboarding link. The ordering tests cover customer table QR ordering, staff order placement and cancellation, and owner menu/table QR setup. Keep the development server at one worker. A cold development build can refresh pages during sign-in.

For parallel Chrome tests, use a seeded test copy. Stop its development server and build from `web` with the same local settings that will be used for the tests. In the first PowerShell window run

```powershell
npm.cmd run build
if ($LASTEXITCODE -eq 0) { npm.cmd run start -- --hostname 127.0.0.1 --port 3000 }
```

Start `npm.cmd run start:customer` and `npm.cmd run start:founder` in separate windows from the same `web` folder after building. Use the same build directory in all three windows. Once the sites are ready, run the following from `web` in another PowerShell window. Setting `CAFE_TEST_URL` tells Playwright where the team site runs. The founder tests use port 3341 by default.

```powershell
$env:CAFE_TEST_URL = 'http://127.0.0.1:3000'
try { npm.cmd run test:e2e -- --workers=2 } finally { Remove-Item Env:CAFE_TEST_URL }
```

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

## Commercial pilot

The root page now shows the public product demo, sample plans and enquiry form. See the [commercial rehearsal](docs/commerce.md) for the founder inbox, owner onboarding and simulated purchases. Use fictional information only.
