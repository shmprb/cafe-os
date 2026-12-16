# Café OS

Café OS is a planned loyalty and customer management tool for independent cafés and small restaurant chains in India. The first release will let a café keep its existing POS, look up a customer by phone, record a loyalty checkout, and track rewards and corrections. The initial development budget is ₹5,000–15,000. Local development uses fictional data.

## Where development stands

Phase 1 has a Next.js app in [web](web) and a [local database migration](web/supabase/migrations/20261217000100_cafe_tenant_foundation.sql). The migration adds cafés, outlets, staff assignments, and basic customer records. Supabase restricts reads using the signed-in user's café and outlet assignments. The [Phase 1 roadmap](ROADMAP.md) records the prototype review and upcoming milestones.

The Corner Cup prototype is [in Downloads](<C:/Users/Saanv/Downloads/cafe-loyalty-prototype.html>). To view it, open the HTML file in a browser. Its sample transactions and changes live in page memory and reset on reload. The code review and local JavaScript checks are documented in the roadmap.

## Run the starter locally

Open Docker Desktop. In PowerShell, run these commands from the project folder to install the locked dependencies and start Supabase. The Docker network creation only runs when the network is absent.

```powershell
Set-Location .\web
npm.cmd ci
if (-not (docker network ls --filter 'name=^cafe-os-local$' --format '{{.Name}}')) {
  docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 cafe-os-local
}
npx.cmd supabase start --network-id cafe-os-local
```

On a fresh checkout, create `.env.local` next to `package.json`. Use the Project URL and Publishable key printed by the local Supabase CLI. Keep the secret key out of the app and version control.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=replace_with_the_local_publishable_key
```

Start Next.js and open the [local app](http://127.0.0.1:3000) and [Supabase Studio](http://127.0.0.1:54323).

```powershell
npm.cmd run dev -- --hostname 127.0.0.1
```

### Try the two café demo

From `web`, run these commands once the local Supabase stack is running. They add the tables and fictional records and check permissions with the demo logins.

```powershell
npx.cmd supabase migration up --local
npm.cmd run demo:seed
npm.cmd run test:tenant-isolation
```

Open the [login page](http://127.0.0.1:3000/auth/login) and try each account. The sample password is `LocalCafeDemo26!` for these fictional local accounts. Sign out before switching accounts.

| Demo email | What the account can see |
| --- | --- |
| `owner@cornercup.example.com` | Corner Cup, both outlets, Aarav Rao and Meera Shah |
| `staff@cornercup.example.com` | Corner Cup, Market Road only, Aarav Rao |
| `owner@dailydrip.example.com` | Daily Drip, Station Road, Kabir Das |

The seed command is restricted to a local Supabase stack. Run `npm.cmd run lint` and `npm.cmd run build` from `web` to check the app. Optional Supabase analytics is disabled locally. Stop Next.js with Ctrl+C and stop the database stack with `npx.cmd supabase stop` from the same folder.

## How Phase 1 will work

Staff look up or register a customer, associate the checkout with a POS receipt, and record points earned or redeemed. Each staff member gets an individual account with access to assigned outlets. Owners can change future earn rates, see loyalty activity, and reverse a mistaken entry with a recorded reason. Customers can use an optional browser portal to see their own balance and history.

The proposed stack is Next.js, TypeScript, Tailwind CSS, and Supabase Auth and PostgreSQL. One application and one database will support multiple cafés. The database will enforce access by café and outlet, and it will commit each balance change together with its transaction record.

## Next milestone

The next planned milestone is the POS-side checkout and loyalty transaction flow. Confirm the amount eligible for points, receipt identifiers, and reversals before implementing the checkout rules. The expanded dashboard and campaign work is on hold. Its [schema draft](docs/paused-cafe-management-schema.sql) is outside the migrations folder and would need to be reconciled with the café foundation before use.
