# Maître commercial pilot

Use fictional details only. This local site records practice purchases and messages. It never collects a payment method, sends an invitation automatically, checks a government registry or charges an account.

## Account access

An existing team member can sign in with a password or select **Email me a code instead** for a one-time email code. Owners and founders still need their authenticator for protected work. Customers use **Customer sign in**. The account name and mobile number are self-reported profile details. They do not verify identity, grant a role or update a café’s business record.

## Try the website

Start the private project as described in the README. Open the root address for the public site. Sign-in still lives at `/auth/login`. A visitor can try a ₹300 sample sale with the on-screen buttons, or by pressing 1, 2 and 3 to ask, approve and save while the demo is in view. They can also estimate points for a regular, move a sample table order along, compare sample plans and submit an invitation request or support message. The demo, planner and sample order save nothing.

1. On the [separate founder site](http://founder.localhost:3341/founder), open the **Inbox** with a dedicated, confirmed founder account. To rehearse with a new test identity, use the existing sign-up flow to confirm a fictional email and stop before joining a café. A confirmed test account without a café role is sufficient. From the test copy's web directory, run `node scripts/commerce-admin.mjs grant founder@example.test` with that confirmed email. Use `revoke` to remove access after verifying a replacement founder. See [Super Admin](super-admin.md) for the last-founder safeguard and recovery steps. Never grant a real café account access to this inbox.
2. Complete two-step verification. Review the enquiry, contact the fictional owner separately and record the outcome. Use the existing operator command `npm.cmd run pilot:invite -- owner@example.test` from the same web directory. Only share the resulting invitation privately with its intended owner. It expires after 48 hours.
3. At `/auth/sign-up`, the owner enters their full name, email, mobile number and a password with at least 10 characters. **Continue** opens the invitation step. Under **Invitation type** they choose **Owner**, paste the 64-character code and choose **Create account** to receive the six-digit email code. After **Verify email code**, they follow the existing setup for the first outlet, earning rate, reward and authenticator. On **Subscription**, they fill in **Business details** and choose **Save business details**. GSTIN is optional. A format check and a manual review do not establish tax registration.
4. In the Inbox, choose **Refresh**, search for the café, open **Business reviews**, review its business profile and choose **Enable local simulation** for that café. Editing a business profile resets its manual review. Choosing **Needs corrections** shows the note to the owner on their Subscription page. Notes on any other result stay with the founder. Simulation starts off for every café.
5. Refresh `/protected/owner/subscription`, choose a sample monthly plan and select **Complete simulated purchase**. Try **Cancel plan** and **Reactivate plan**. The period runs for one calendar month. Cancellation is immediate in the simulation. Reactivation keeps the original end date. There are no automatic renewals. Pilot access to Maître continues regardless of the simulation.

## Data boundaries

The Next.js app reuses Supabase Auth. Commercial tables live in the private `cafe_commerce` schema. The link to an existing café is its organisation ID. The founder view reads only business names, active owner email addresses, submitted business and enquiry details, commercial history and review activity. Founder status grants no access to operational data. The public form only acknowledges a submission. The database caps submissions per email and across the pilot. Signed-in operations use the existing validated API and database permission checks. Only local operator tooling can change the founder list.

Prices in `web/features/commerce/logic.ts` and the seeded plan rows are examples. The database chooses the price in integer paise. A locked per-business row and unique request IDs protect against overlapping purchases and retries. The one- and three-outlet descriptions are illustrative. No pilot outlet is disabled.

## Before any commercial launch

Agree on prices, entitlements, tax treatment, billing terms and who can approve a business. Replace the simulation with a separately tested payment provider, verified events, refunds, invoices, renewal handling and reconciliation. Decide how failed payments affect access before enforcing any limits. Add production email delivery and support procedures, abuse protection at the network edge and retention rules for enquiries. Add pagination for larger inboxes. Test backups and recovery including the private schema, review privacy and permissions, and run the staging and POS rehearsals in the pilot checklist.
