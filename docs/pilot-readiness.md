# Maître pilot rehearsal

Use fictional records and separate browser profiles for the owner, staff member and customer. A successful rehearsal establishes what worked in this build. A real-customer pilot requires a separate decision.

## Check the local environment

Follow the [project setup](../README.md). Run `npm.cmd run local:check` from `web` after each start or restart. It checks that every service is private to this computer and that the database matches this copy of the project. If it names a missing update, `npm.cmd run local:start` adds it. If it says an update was changed after the database took it, put that file back and make the change in a new file. The private setup uses explicit computer-only addresses for the database, email inbox and app service. The admin dashboard stays off. Windows checks every published Docker address and the corresponding host listeners. The app itself must also start on 127.0.0.1.

If an address is missing or exposed to the network, pause setup. A failed first start stops only the new project and keeps its data. For an already running project, use `npm.cmd run local:stop`, check for port conflicts and restart. Do not seed a project until the check succeeds. The old Supabase CLI startup command can expose ports even on a private bridge.

For a clean release rehearsal run the full gate, then `npm.cmd run test:install -- --partial` from `web`. The second check recreates four logins with no cafés, loads the demo twice, checks the exact counts and points, restarts, and verifies role access. Both checks create temporary projects with their own ports and remove only those test volumes.

The demo seed adds sample menu items and a table for each outlet. Owners manage the menu and table QR codes; signed-in linked customers can order from a table QR and pay at the counter. Staff order on a customer's behalf and manage the order queue. Marking an order paid creates pending loyalty points on the order total at the current rate.

On 17 December 2026 the Windows development machine showed wildcard listeners on 54321–54324 despite the bridge's loopback setting. A host firewall may affect reachability. Check effective mappings after every restart. For an isolated test environment that controls container creation, specify each host IP explicitly when publishing a port, for example `127.0.0.1:54321:8000` for the API gateway. See [Docker Desktop networking](https://docs.docker.com/desktop/features/networking/) and the [Supabase bridge issue](https://github.com/supabase/supabase/issues/51027).

## Run a counter rehearsal

Use a new fictional receipt for each independent sale. Keep one unchanged receipt for the retry test. Record the build, local time, outlet, test case, expected and observed outcome, and any defect ID. Use fictional identifiers in test evidence. Keep login codes, QR codes, session cookies and contacts out of screenshots and logs.

| Step | Expected result |
| --- | --- |
| Sign in to each demo café, then a staff account. Try a guest window. | Each owner sees only their café. Staff see assigned outlets and their own activity. Guests see no customer data. |
| Select a customer by mobile, then change one digit while lookup is in progress. | The previous selection and checkout disappear. A delayed response cannot restore that customer. |
| Register with the required notice and customer agreement. Search again at a second outlet in the same organisation. | One customer and one points balance across those outlets. The other café has an independent roster. |
| Record ₹129.99 after discounts, before GST and excluding any free item, at 10 points per ₹100. | 12 pending points. They become available at the next midnight in Asia/Kolkata. The café handles payment and its receipt in the POS. |
| Change the earn rate to zero, then restore it. | An explicit zero earns zero. Earlier sales retain their original rate and points. Blank, negative and above 30 fail. |
| Set a cookie reward for 25 points with a ₹100 minimum. Use a linked customer with 25 available points. Try ₹99.99, then ₹100. | The first bill fails the minimum. The second needs explicit approval in that customer's portal. Pending points cannot cover a shortfall. |
| Decline one request and let another expire. Approve a fresh request, then complete the same bill once. | No spend on decline or expiry. At most one item on the successful bill. The bill spends 25 points and earns 10 pending at the restored rate. |
| Simulate a lost reply and a second till trying the same balance. | The original receipt resolves to one sale. An unchanged retry gives the saved result. Conflicting inputs or a second spend cannot duplicate the benefit. |
| Have the owner correct or reverse a sale with a short reason. Try the same reversal twice and from a staff profile. | The original remains traceable. Exactly one permitted reversal offsets its points. A negative available balance is refused. Any refund is handled separately at the POS. |
| Revoke staff access while their checkout is open. Reload the portal as another customer. | The next staff operation is denied. The other customer cannot see or approve the original customer's activity. |

Repeat the main journey with a phone-sized screen and keyboard alone. Verify visible focus, labelled fields, readable errors, status announcements and confidence about whether the last bill saved. Run the repository's automated checks separately. Use controlled test fixtures for midnight, concurrency and expiry. Keep the system clock intact.

## Set up the hosted site

This section is for whoever sets up the site at a hosting company. A setting is a named value entered on the company's settings page. The build is the step that prepares the pages before the site starts.

| What to set up | Why it matters |
| --- | --- |
| Enter the site's own address as `CAFE_ORIGIN`, such as `https://app.your-name.com`. Enter it for the build and for the start, exactly the same both times. | The build writes this address into the pages, and printed table QR cards carry it. If the two differ, the site refuses to start and says which address it was built for. Correct the setting and build again. |
| Enter the address of the one site people should find in a search as `CAFE_LISTED`, written the same way, for the build. | Search engines may list that address only. A test copy keeps its own `CAFE_ORIGIN`, so it stays out of search results. If `CAFE_LISTED` is empty, no copy is listed. |
| The company's front server receives each visitor first and passes them on to the site. It must also pass on the address the visitor used, in `Host` or `X-Forwarded-Host`. | The site sends visits at any other address to its own. If the front server passes an internal name instead, visitors are sent round in a loop and no page opens. |
| The front server must not keep and reuse any response that sets a cookie. A cookie is the small note a browser keeps to stay signed in. | A reused response could sign one person in as another. |
| In the sign-in service, Supabase, sign sessions with an asymmetric key. This is a pair of keys: a private one that signs and a public one that only checks. | Each page can then check for itself who the visitor is. Without it, every page first has to ask the sign-in service, which is slower and stops pages opening when that service is down. |

**Not ready yet:** the enquiry form cannot limit how often one visitor sends it. The limits for each email address and for the whole pilot do work. The visitor limit needs the visitor's network address from the hosting company, passed in a way the visitor cannot fake. Agree how the company provides it, connect it and test it before opening the form to the public.

To check the setup, open the site at its own address and at the hosting company's address. Both should end at the site's own address. Sign in as two different people in two browsers and reload both. Each should still see only their own account.

## Before any live pilot

- [ ] Name the café decision maker, technical operator, incident contact and independent security reviewer. Obtain their sign-off on the release and any residual risks.
- [ ] Confirm the café's receipt numbering and business day, reward list, eligibility examples and correction rules. Train staff to pause loyalty during uncertainty and continue normal POS service.
- [ ] Verify a separate hosted environment, access controls, MFA recovery, HTTPS redirects, transactional mail delivery, secret management and a release rollback plan. Exclude demo identities and local inboxes.
- [ ] Complete the [privacy rehearsal](privacy-operations.md) and [restore drill](backup-and-recovery.md). Record agreed retention and recovery targets, test evidence and any exceptions.
- [ ] Assign monitoring for unavailable checkouts, failed authorisations, unexpected duplicate receipts, unresolved approvals, ledger discrepancies and backup failures. Test the alert route with synthetic events.

Pause redemptions if balances disagree, a duplicate reward is suspected or portal ownership is disputed. Pause the affected service for any suspected disclosure. Preserve relevant request IDs and times, notify the designated operator and reconcile before reopening.
