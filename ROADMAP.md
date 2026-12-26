# Café OS development roadmap

## Current Phase 1

The current implementation uses item redemption, next-day availability in Indian time, verified customer approval and one reward per receipt. The cashier enters the paid pre-tax subtotal. Points are shared within a café and each café has its own membership and access boundary. The archived proposal below describes the original prototype and some superseded cash-discount assumptions. Follow the [loyalty rules](docs/loyalty-rules.md) for implementation details and the [founder rehearsal](docs/founder-acceptance-tests.md) for verification.

Local milestones cover invitation-only setup, checkout, a customer portal, staff permissions, receipt corrections and owner recovery. The [release checklist](docs/pilot-readiness.md) tracks hosted staging, real POS validation, live email configuration and sign-offs. [Member marketing](docs/marketing.md) is available for local rehearsal. External SMS and WhatsApp delivery and the expanded financial dashboard remain pending.

## Archived initial proposal


## Phase 1 scope

Build a browser-based loyalty and customer management service that works alongside a café's POS. Start with one shared loyalty program across each organisation's outlets, one currency (INR), and one checkout and reversal workflow. Seed two fictional organisations, including one with two outlets, so isolation tests cover both business and outlet boundaries.

The Phase 1 product includes owner and staff accounts, outlet assignments, customer registration and exact phone lookup, a customer balance and history portal, checkout, full loyalty reversals, a lightweight owner dashboard, and privacy and audit workflows. The café's POS remains the source for payment collection, receipts, taxes, and any actual refund.

## Corner Cup prototype review

The source is [cafe-loyalty-prototype.html](<C:/Users/Saanv/Downloads/cafe-loyalty-prototype.html>). The workspace had Obsidian notes and instructions, with no application source tree or Git repository. The prototype combines HTML, responsive CSS, and vanilla JavaScript. Its page-level state `S` contains the active role, customer and staff records, a reward rate, and a transaction array. Each interaction renders a template into the same page. The review found no backend, database, browser storage, or business API. The page loads fonts from Google Fonts.

| View | Current flow worth preserving |
| --- | --- |
| Customer | Sign in, see point balance and its rupee equivalent, read earning, redemption, and correction history. Customer registration happens at the counter. |
| Staff | Sign in, look up a mobile number, register a customer when needed, preview bill and reward figures, confirm a checkout, and see recent entries. |
| Owner | See recorded payment totals and repeat visits, inspect transactions, reverse an entry, change the earn rate for future bills, and manage staff access. |

The demo values one point at ₹1, redeems at most the customer's balance and the bill amount, then floors the points earned on the remaining amount. A reversal adds a compensating transaction and refuses the reversal if it would drive the balance below zero. Preserve these behaviours as explicit, tested rules and confirm the policy choices below.

| Priority | Finding and effect | Phase 1 design response |
| --- | --- | --- |
| Blocker | The customer code is fixed. Staff and owner PINs and café data are delivered in client-side code. Role state and permission checks live in the same browser as the records. A real sign-in service, session revocation and tenant isolation are missing. | Individual Supabase Auth accounts, database-checked memberships and outlet assignments, scoped reads, and verified customer identities. |
| Blocker | All data resets on reload. Checkout has neither an atomic commit nor a persistent receipt identifier. The reversal handler relies on the rendered table to hide already reversed rows and has no durable uniqueness check. | Commit sales, points and audit history together. Lock the loyalty account for every mutation, deduplicate receipts and retries, and enforce one reversal per sale. |
| High | An invalid phone search leaves the previous customer selected. Staff can still see that customer's checkout form. | Clear the checkout selection on any changed or invalid phone search. Show the selected customer in the confirmation and bind the request to the selected customer ID. |
| High | Amounts round to whole rupees, a negative redemption is silently treated as zero, and an empty rate saves as 0%. The demo uses a pre-GST field to calculate a figure presented as what the customer pays. | Parse decimal money into integer paise, validate values explicitly, and separate the eligible subtotal from the amount actually collected in the POS. |
| High | Staff history is keyed by display name. Duplicate names mix records, and disabling a staff member is checked only at sign-in. A reversal uses a generic owner label and stores no reason. | Use stable user IDs, check active access on every operation, and log actor, outlet, action, reason, and time. |
| Medium | New sales use the fixture helper, which randomly backdates them by up to about 50 minutes. Dashboard totals cover only loyalty records and can be mistaken for total café revenue. The UI has no visible network, retry, or loading states. | Use database timestamps, label metrics as recorded loyalty activity, and add explicit saving, success, retry, and empty states. |

I ran the inline JavaScript in a local Node harness with a minimal fake DOM and fictional data. Earning, redemption, and a normal reversal produced the expected demo results. The harness also confirmed whole-rupee rounding in pay() (line 163), the stale customer after an invalid search in find() (lines 145–150), and a blank rate saving as zero in setRate() (line 201). These checks exercised JavaScript behaviour. Browser rendering, styling, accessibility, and multi-user operation still need their own tests.

## Project structure and technical choices

Use one Next.js App Router project with TypeScript and Tailwind. Keep a few shared form, status, navigation, and table components. Adapt the prototype's workflow and labels into responsive owner, staff, and customer pages. Deploy a single app when a pilot hosting option is approved.

```text
cafe-os/
  README.md
  ROADMAP.md
  web/
    app/
      auth/
      owner/
      staff/
      customer/
      api/
    components/
    features/
      customers/
      loyalty/
      outlets/
    lib/
      supabase/
      validation/
    supabase/
      config.jsonc
      migrations/
      seed.sql
      tests/
    tests/
      unit/
      integration/
      e2e/
    .env.example
```

- **Identity and reads.** Use Supabase Auth with individual, invited email accounts for owners and staff. Verify the server session using the supported Next.js SSR flow. Read through user-scoped database access with row-level security (RLS), which limits the rows a signed-in user can see. Owner access covers their organisation's outlets. Staff access covers explicitly assigned outlets, their own entries, and access to minimum customer fields through a rate-limited exact-match lookup. Use a scoped lookup function or restricted projection to enforce which fields staff can receive. The pilot starts with one café roster per organisation so points travel between that café's outlets. [Supabase SSR guidance](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs&queryGroups=framework) · [RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security)
- **Customer access.** Keep mobile-number lookup for staff. For Phase 1, offer customers an optional verified email invitation for the browser portal. An invitation is time-limited, single-use and bound to its café, customer record and verified email. A verified sign-in with no link has no access to customer records. Keep invitation metadata private, let only authorised staff issue invites for unlinked customer records, and audit owner-approved recovery. This avoids an SMS provider during local development. Revisit phone OTP with café feedback. [Supabase phone sign-in](https://supabase.com/docs/guides/auth/phone-login)
- **Writes.** Next.js server routes validate input and enforce rate limits. The database also verifies the actor and scope inside narrow PostgreSQL functions for checkout, reversing, and other sensitive writes. RLS and database grants cover every exposed table. Revoke direct writes to transactions, ledgers, and audit tables from browser roles. Grant execute only on intended functions. If a function requires elevated privileges, give it a tightly scoped owner, use a fixed empty search path with qualified object names, and require explicit permission checks. Enforce critical throttling on any callable database path so API route limits cannot be bypassed. [Supabase database functions](https://supabase.com/docs/guides/database/functions)
- **Secrets.** Only the Supabase project URL and publishable key belong in browser configuration. Use the caller's verified session for routine operations. Restrict any admin key used for invitations to the server and minimise its use. Store secrets in local ignored environment files or the deployment secret store. Use per-environment values and publish only placeholders in `.env.example`. [Supabase data security](https://supabase.com/docs/guides/database/secure-data)

## Proposed Phase 1 PostgreSQL schema

Use UUID identifiers and database-generated UTC timestamps. Store Indian mobile numbers in canonical E.164 format. Record sales, conversions and reward rules in integer paise, integer points, and integer basis points. Each relevant row carries `organisation_id`, with `outlet_id` required for outlet-specific activity. Tenant-qualified foreign keys enforce that referenced outlets, customers, transactions and programmes belong to the same organisation. Add indexes for receipt lookup, outlet/date queries, active memberships, and customer ledger history.

| Table | Main fields and invariants |
| --- | --- |
| `organisations`, `outlets` | Organisation and outlet names, active status, and outlet timezone. Use Asia/Kolkata as the initial display and business-day timezone. |
| `organisation_memberships`, `outlet_assignments` | Supabase auth user ID, organisation, role (`owner` or `staff`), active status, and staff's allowed outlets. Unique membership per person and organisation, unique assignment per person and outlet. Permissions come from the role and active access rows. |
| `customers` | Organisation, customer ID, name, canonical phone, registration outlet, privacy status and creation date. A live phone is unique within a café. Keep contact fields nullable for anonymised records. |
| `customer_portal_links`, `customer_portal_invites` | Private link from customer to verified Auth user. At most one active link per customer and per Auth user within an organisation. Invites store a hashed token, expiry, target verified email, issuer and consumption time. |
| `customer_consent_events`, `privacy_requests` | Customer, purpose or channel, opt-in or withdrawal, source, notice version, and timestamp. Privacy requests record export or erasure type, status, responsible actor, and completion. Enrolment and marketing permission are distinct. |
| `loyalty_programs`, `loyalty_rule_versions` | One active programme per organisation. Versioned earn-rate basis points, effective time, point value, and owner actor. Store the applied version with each sale. |
| `loyalty_accounts` | Unique customer and programme account within the organisation. All point-changing operations lock this row. The signed ledger sum is the balance. |
| `loyalty_transactions` | Immutable checkout or reversal, organisation, outlet, account, actor, timestamp, origin receipt key for checkouts, applied rule version, eligible subtotal, redeemed points, earned points and recorded POS payment. Reversals reference the original sale and carry an owner reason. A partial unique constraint allows one reversal per original sale. |
| `loyalty_ledger` | Account, transaction, outlet, signed points delta, event kind (`earn`, `redeem`, or their reversal), and creation time. Unique event kind per transaction, append-only, and no zero-delta rows. |
| `idempotency_requests` | Unique key scoped by organisation, outlet and action, normalised request fingerprint, and result reference. The request, result, and related records commit together. The same key and payload return the saved result. A changed payload returns a conflict. |
| `audit_events` | Organisation, optional outlet, actor ID, action, target record, reason or allowlisted change details, request ID and timestamp. Record changes to access, programme rules, portal identity and customer data, along with loyalty writes. Exclude credentials, full phone numbers, and raw request bodies. |

POS transaction items, reward catalogue, menu, feedback, campaigns, memberships, and integration configuration can be added when their workflows are implemented. The existing organisation and outlet keys will also support later orders, stock movements, recipes, suppliers, expenses, and subscriptions.

### Checkout and reversal contract

1. **Identify the sale.** Require a stable external POS receipt key, unique per outlet and receipt source. When a POS restarts receipt numbering, the key includes the series or business date needed to identify the actual receipt. Reserve the key for the lifetime of the recorded sale. Each UI submission also carries an idempotency key that is reused when a response is lost or a submission is retried.
2. **Calculate the benefit.** Start with the loyalty-eligible pre-tax subtotal after non-loyalty discounts. Redeem at ₹1 per whole point, capped at the whole-rupee subtotal and existing balance. Subtract the redemption from that subtotal, and earn whole points by flooring `netEligiblePaise × earnRateBasisPoints ÷ 1,000,000`, using exact arithmetic. At 10%, a ₹100 eligible subtotal with 10 points redeemed earns 9 points. The actual amount collected in the POS is recorded separately. Restrict eligible amounts and rates to explicit bounds and require an explicit zero to set a 0% rate.
3. **Confirm and commit.** Show the customer, receipt, quoted redemption and earn rate. If a change to the quote invalidates what staff confirmed, ask them to review again. In one database transaction, verify access and input, resolve the receipt and idempotency constraints, lock the customer's loyalty account, recalculate the maximum redemption, and write the sale, ledger, audit and request result. If anything fails, the writes roll back together. The customer balance may be shared across outlets, so both outlets use the same account lock. [PostgreSQL row locking](https://www.postgresql.org/docs/current/explicit-locking.html)
4. **Reverse the sale.** An owner supplies a reason. The database locks the same account and validates the original sale and the one-reversal constraint. The new record reverses the original points at the original values without changing the original sale or ledger. If it would make the balance negative, return a clear denial and leave the balance intact. Audit the reason and actor. A loyalty reversal does not trigger a POS or payment refund.

### Product decisions to confirm

- Confirm the eligible subtotal with a café, especially when its POS applies discounts or tax differently. Keep ₹1 per point, a 0–30% earn-rate range, and a full reversal rule as proposed defaults. There are no partial reversals or point expiry in this design.
- Confirm that the first pilot's POS or manual receipt book provides a reliable receipt key. Phase 1 can reverse a sale; rebooking against the same receipt would need an explicit audited correction flow. Record any replacement only against a genuine replacement POS receipt. Test this with a café before going live.
- Start with shared balances across outlets of a single café and visit-based reporting from tracked loyalty checkouts. Confirm whether owners need separate programmes per outlet and whether customers will use email invitations.

## Step-by-step migration

| Milestone | Work | Finish condition |
| --- | --- | --- |
| 0. Prototype review and plan | Inspect the HTML, document behaviours and agree on Phase 1 product rules. | Source review and proposed plan are ready for review. |
| 1. Local foundation | Create the Next.js starter in `cafe-os/web`, initialise Git at the project root, configure local Supabase and verify the starter runs. Add the first migrations and fictional seed data before the tenant isolation tests. | A fresh checkout can build and initialise the local database with the documented steps. |
| 2. Identity, access and customers | Implement verified sessions, owner bootstrapping, invitations, outlet assignments, revocation, exact phone lookup and registration. Add and test RLS and scoped functions before connecting real UI flows. | Two seed cafés are isolated and staff only see permitted records. |
| 3. Loyalty and audit | Implement a checkout and full reversal as database operations. Add receipt deduplication, request idempotency, account locking, validation, rule snapshots and audit events. Reconcile seeded balances. | Database and integration tests pass, including retry, simultaneous checkout, and rollback. |
| 4. Responsive role flows | Build staff lookup and checkout, customer balance/history, and owner rate setup, audit and reversal. Show recorded payments, points and repeat visits for an explicit date range, with clear status and recovery guidance in checkout. | Each role completes its primary flow in a mobile and desktop browser with accessible feedback. |
| 5. Readiness and handoff | Complete privacy export and erasure procedures, operational monitoring, and a backup/restore drill. Document known limits. Run fictional-data rehearsals and arrange an experienced security review. | Release checks pass and the review and data-handling decisions are recorded before any live-customer pilot. |

The HTML remains a workflow reference. Its page-memory state and randomly dated fixtures are replaced by new, deterministic fictional seed records. There is no persistent dataset to migrate from this file. Before the first implementation commit, document the agreed reward contract and check the fictional fixtures against it.

## Local tools and accounts

| When | What to configure |
| --- | --- |
| Before implementation | Install or verify a supported Node.js LTS release with npm, Git, and Docker or another compatible container runtime for local Supabase. In a fresh PowerShell window, run `node --version`, `npm.cmd --version`, `git --version`, and `docker --version`. The local setup found Node v26.15.0, npm 11.21.3, Git and Docker Desktop. Follow the README to reproduce the starter setup. [Next.js installation requirements](https://nextjs.org/docs/app/getting-started/installation) · [Supabase local development](https://supabase.com/docs/guides/local-development) |
| After scaffolding | Use a pinned Supabase CLI dependency with npm and a local test mail inbox for fictional sign-ins and invitations. Use local Git immediately and a private GitHub repository when collaboration or CI is needed. Keep cloud credentials and real data out of the repo. |
| Before hosted staging | Create a project-controlled Supabase development project and select hosting whose terms permit the intended use. Vercel Hobby is limited to personal, non-commercial use. Review commercial hosting and backup costs before onboarding cafés or enabling billing. [Vercel Hobby terms](https://vercel.com/docs/plans/hobby) · [Supabase pricing](https://supabase.com/pricing) |
| Before a real pilot | Configure a domain and appropriate auth email delivery, monitoring, access owners, backups and restores. Supabase's default email service has recipient and rate restrictions; configure custom SMTP for production. Set a recovery target and test restoring into an isolated environment. [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp) · [Supabase production checklist](https://supabase.com/docs/guides/deployment/going-into-prod) |
| Later phases | Configure official WhatsApp services and an SMS provider when messaging is needed, Razorpay when subscription billing is needed, and an AI API when the analytics and approval workflow is ready. Confirm eligibility, account ownership and spend before signing up. |

## Acceptance criteria and testing

| Area | Acceptance criteria | Verification |
| --- | --- | --- |
| Setup and persistence | One documented setup creates both fictional cafés. Records and balances survive app reload, fresh login, and a database restart with its data volume intact. | Clean setup and persistence smoke test. |
| Role and tenant boundaries | Guests cannot see private data. Owners access their own café only. Staff use assigned outlets only and lose access after revocation. Customers see only explicitly linked history and balance. | Database policy tests and signed-in integration tests with separate identities for two cafés, two outlets and two customers. |
| Customer lookup | Equivalent phone formats resolve to a single café customer. Identical phone numbers are allowed across unrelated cafés. An invalid or changed lookup clears the prior checkout selection. | Unit, database and UI tests. |
| Checkout calculation | Standard, fractional-rupee, zero-rate and exact balance boundary cases produce expected values. Blank, negative, over-range and insufficient-balance submissions receive clear errors. | Unit tests for validation and database tests against the same business-rule examples. |
| Idempotency and concurrency | Retrying one request returns one result. Changing a payload under the same key returns a conflict. A receipt submitted with a second key cannot create a second sale. If both concurrent requests need the same points, only the permitted redemption commits. | Integration tests with two independent clients and database reconciliation. |
| Reversal and atomicity | One owner reversal nets the original ledger deltas to zero. A duplicate, a staff reversal, and a reversal that would make the balance negative leave balances intact. An unsuccessful checkout leaves no sale, ledger, or audit fragments. Earn-rate changes affect future sales only. | Database and integration tests that assert the recorded rows and resulting balance. |
| Portal and privacy | Invitation expiry, single use, and verified identity are enforced. Customer exports are scoped. Erasure revokes portal access and removes or anonymises contact data consistent with the approved retention policy. Opt-outs remain effective. | Auth integration tests and a fictional privacy-request rehearsal. |
| Browser and accessibility | Customer, staff and owner flows work on a phone viewport and desktop. The checkout has labelled fields, keyboard support, visible focus, accessible status messages, duplicate-submit protection, and meaningful loading and failure states. | Playwright role journeys plus keyboard, mobile and accessibility checks. |
| Operations | Failed operations can be investigated with request IDs. Logs exclude raw customer contact details and secrets. A restore drill reconciles customer-point balances and audit entries. A qualified reviewer signs off before any real customer data. | Log inspection, backup/restore drill, and documented review. |

Use a small TypeScript unit suite for validation and shared examples, Supabase SQL tests for constraints, permissions and database functions, integration tests against a local database for end-to-end writes and concurrent checkout, and Playwright for browser flows. Keep the database authoritative for the reward calculation. CI should run formatting or lint, type checking, build, and the test suites against disposable fictional environments. [Supabase database testing](https://supabase.com/docs/guides/local-development/cli/testing-and-linting)

## Gates for later phases

- **Phase 2 — Retention MVP.** Extend CRM, segmentation, feedback, QR digital menus, CSV import/export and daily owner summaries. Rehearse with fictional data before a small pilot, then aim to learn from about five cafés in Panvel, Kharghar and Navi Mumbai. Measure staff checkout time, repeat usage, and willingness to pay.
- **Phase 3 — Messaging and integrations.** Add marketing permissions, official WhatsApp messaging, campaigns, referrals, memberships and commercially available POS integrations. Keep consent and opt-outs by purpose and channel. Verify current provider rules and Indian bulk-message obligations before sending any SMS or marketing messages. [TRAI sender guidance](https://trai.gov.in/advice-to-senders) · [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/)
- **Phase 4 — Business intelligence.** Start with SQL and deterministic metrics. Add controlled experiments for incremental contribution profit with costs and uncertainty shown. Authorise AI reads by tenant and role, show supporting data with recommendations, and require owner approval for consequential actions.
- **Phase 5 — Café OS.** Consider ordering, kitchen workflows, POS, offline billing, inventory, staff operations, finance and branded café sites after demand and reliability are established. Review applicable GST requirements with a qualified adviser before issuing tax invoices. [CBIC invoice rules](https://cbic-gst.gov.in/gst-invoice-rules.html)

Before a real pilot, document what data is collected, each processing purpose, the café and SaaS provider's responsibilities, notice and consent flows, access and erasure handling, retention, and incident response. Confirm which Indian DPDP provisions and rules apply at the time of launch with a qualified adviser. Plan how erasures are honoured after restoring a backup. [DPDP Act](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf) · [DPDP Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)
