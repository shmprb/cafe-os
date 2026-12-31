# Maître Super Admin

Open [Founder sign in](http://founder.localhost:3341/) with your approved email, password and authenticator. The founder console opens on **Overview**. Choose **Businesses** to browse the directory or **Inbox** to manage enquiries, reviews and permission to simulate purchases. A customer or café team login does not open these pages.

## Run the local sites

With the [private demo](../README.md) running, build once from `web` with `npm.cmd run build`. Start each site from the same folder in its own PowerShell window.

| Site | Start command | Address |
| --- | --- | --- |
| Café owners and staff | `npm.cmd run start -- --hostname 127.0.0.1 --port 3000` | [Team sign in](http://127.0.0.1:3000/auth/login) |
| Customers | `npm.cmd run start:customer` | [Customer sign in](http://customer.localhost:3351/) |
| Founder | `npm.cmd run start:founder` | [Founder site](http://founder.localhost:3341/) |

Use the exact founder hostname in the browser. It points to this computer and needs no domain registration. The three processes use separate host-only browser cookies and share the same local Supabase sign-in service and business records. You can keep all three sites open in one browser. The founder site has no public sign-up or password reset page. An approved account without an authenticator must enrol one before opening the dashboard.

Use the exact customer hostname. Old team links under `/my` and `/auth/login?area=customer` send visitors to the customer site. New table, loyalty and feedback QR codes use that address directly. If you change the ports, set `CAFE_TEAM_ORIGIN` and `CAFE_CUSTOMER_ORIGIN` to the full local addresses in all windows, including Playwright. Stop each process with Ctrl+C.

Before hosting, configure the production hostname, HTTPS, identity isolation and recovery policy. This launcher accepts only a local founder hostname.

## Rehearse with fictional accounts

1. Start the private project using the [local setup](../README.md). Apply the migrations in order through `20261227000100_owner_review_note.sql` with the matching app. Back up an existing project first. The upgrade reuses the private founder list, businesses and transaction history.
2. Use a verified, dedicated founder account and its authenticator. On a fresh test project, use the [trusted local grant command](commerce.md) after confirming the fictional account. An invitation to a café gives no platform access.
3. Check active and inactive business counts, pending reviews, open enquiries and simulated subscriptions. Choose 7, 30 or 90 days to compare new registrations with the preceding period and filter recent activity. The current period starts at midnight in India and includes today so far. The comparison uses complete days. Other totals are current snapshots.
4. Search by trading name, legal name or exact business ID. Filter by business status and manual review. The newest registrations appear first, 25 at a time. A page link continues after the last registration time and ID. A sign-in link keeps the business ID or status filters and drops free text and page cursors.
5. Open a business to see submitted details, owner contacts, outlets, team totals, linked loyalty memberships, simulated plan history and recent activity. Only active cafés with submitted profiles can be reviewed in the Inbox. GSTIN checks cover format only.

A membership counts an active customer linked to an active café. A person linked to two cafés counts twice. The directory includes inactive businesses. Inactive status is the existing organisation flag. Phase 1 adds no suspension or billing enforcement. Revenue and hosted monitoring remain disconnected.

## Access and recovery

Every data request checks a live, confirmed session, founder approval, current permissions and the authenticator in the database. The app never receives an operator key. The new HTTP interface accepts only four read operations. It checks origin and limits JSON requests to 8 KiB. Database pages are capped at 50 rows. Business profiles show up to 50 owner addresses and 50 outlets, the latest 25 purchases and 25 events. No member names, individual staff records, payment credentials or raw messages appear in the new directory or overview.

Founder grants, removals, migrations and successful reads of business profiles and the founder inbox are recorded in private history. Rejected permission checks write the account ID when available and the requested permission to restricted database logs. Review both sources after an access incident. Do not paste personal records, tokens or authenticator keys into incident notes.

To replace a founder, confirm the new dedicated account through a trusted operator, grant access, and verify sign-in with its own authenticator. Only then revoke the old account and check that its open session is refused by the Overview, Businesses and Inbox screens. The database blocks removal of the last active founder. If the founder loses access, independently verify identity before provisioning a replacement. Never bypass two-step verification. After restoring a backup, replay any subsequent revocations before reopening access.

## Verification

Run the [repository checks](../README.md#run-the-checks) with fictional data. The database suite rehearses migration with an existing founder and 10,000 businesses, then rolls back that rehearsal before a clean install. The restore drill checks founder access and history alongside café records. Production Chrome checks cover the Overview, Businesses and Inbox screens, phone layouts and access removal during an open session. A hosted release still needs staging, independent review and recovery sign-off.

## Local evidence for 26 December 2026

The pre-admin checkpoint is `845fc21`. The tested production build is `vTFqTXYCUGvVUq9u6-BYo`. All data used here was fictional.

- All nine repository checks passed, including 24 application tests, five tests of the verification tools, 246 database assertions and eight fixed acceptance cases. The database total includes 44 admin assertions.
- A rehearsal upgraded an existing founder with 10,000 business records. Two 25-row pages with identical registration dates returned 50 distinct IDs. The search found the inactive business. These three local calls took 26 ms in the final run.
- The database used indexes to page by registration time and status. It scanned the business names for a substring search in the 10,000-row sample. Check performance again at hosted volumes.
- Clean and partially completed installations recovered. The restore drill recovered founder access and profile-view history. The café isolation check passed for guests, two owners and a staff account.
- The overview, directory and profile fit at 320, 390, 768, 1024 and 1366 pixels. Automated accessibility checks at 390, 768 and 1366 pixels found no violations under the tested rules. Manual accessibility review remains a release step.
- Two concurrent Chrome workers timed out on the owner subscription and marketing screens under local load. Both tests now wait for the page to finish loading after authenticator verification. Use one worker on this machine.
- All 20 production Chrome journeys passed together with one worker. All nine consistency checks agreed across 58 fictional sales and 46,830 net points. Only the dedicated demo founder retained access after testing.

## Directory update on 26 December 2026

Choose **Active** and **Not submitted** with the search box empty. The directory now checks which active businesses have no profile. It skips the review lookup because a review requires a profile. Typing a search or choosing another filter uses the general search query.

In a separate local test with 50,000 fictional businesses, the first page took **14.37 ms** at the median, down from **103.12 ms**. These times cover the database call including access checks. Browser and network time are separate.

| Page | Previous median | Updated median |
| --- | ---: | ---: |
| 1 | 103.12 ms | 14.37 ms |
| 2 | 8.05 ms | 8.18 ms |
| 201 | 78.00 ms | 9.01 ms |
| 400 | 23.41 ms | 13.51 ms |

Each page had one warm-up and 20 timed comparisons in alternating order. Results and page links matched apart from the read time. All 10,000 expected businesses appeared once across 400 pages. The comparison also passed with 0, 32 and 39,872 matching businesses. With 12 clients, all 360 filtered calls succeeded and 95% finished within 57 ms.

The updated database suite passed 258 assertions, including 56 admin checks, and the restore rehearsal passed. Measure name searches and full browser response times separately in hosted staging.
