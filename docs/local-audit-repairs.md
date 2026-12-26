# Café OS local audit repairs

23 December 2026 · Follow-up to the 19 December audit

These repairs cover a local rehearsal with fictional records. No hosted environment or live café records were changed. Keep the pilot on hold until the remaining rehearsal and sign-off steps in [pilot readiness](pilot-readiness.md) are complete.

| Previous problem | What changed | How to check |
| --- | --- | --- |
| The demo stopped after creating four accounts. | The local loader checks the database and creates both sample cafés and their earning rules before adding accounts. Browser permissions stay the same. | Starting empty and starting with just the four accounts both worked. Loading twice left two cafés, three outlets, four logins, three customers, one sale and 1,200 available points. |
| Local services listened on all network addresses. | Docker Compose publishes only the app service, database and inbox on 127.0.0.1. Startup checks every published address and Windows listener. The admin dashboard stays off. | The private address checks passed at startup and after restart. Tests also reject missing or wildcard addresses. |
| Owners could not finish a password reset. | After the email step, enrolled owners verify with their authenticator. Staff without an authenticator continue directly. Invalid code messages explain how to get a new code. | Chrome completed resets through Settings and Forgot password. A wrong authenticator code and the old password failed. The new password worked. A staff reset also passed. |
| A cashier with revoked access was told to retry. | Checkout hides customer information and asks the cashier to keep the receipt for an owner to check. | Removing access with a bill open saved zero sales. A lost reply after a successful save recovered exactly one sale. |
| A changed rate caused repeated refusals. | Checkout checks for a saved result and asks for confirmation at the current rate. | On a ₹300 bill, changing the rate from 10 to 20 showed 60 points after reload. The sale was absent before confirmation and appeared once afterward. |
| Closing a tab hid a reward hold. | Checkout saves a request reference and checks the current cashier, café and outlet on return. Approved requests direct the cashier to the owner for completion or release. | Chrome checked a pending request after refresh, an approval after closing the tab and an expired request with no points held. |
| Sign-in lost the selected record. | Allowed selections survive login and the authenticator step. Database permissions still determine what appears. | An owner returned to the selected transaction URL. A cashier opened a saved receipt. Another café saw no matching transaction. |

Browser tests use separate fictional purchases and customers. The access and rate tests create their own cafés. Run the [project checks](../README.md#run-the-checks) for a new build. Use the partial-install check separately to reproduce the old four-account state.

## Verified results

The full project check passed all nine stages, including 12 app tests, five test-tool checks, 46 database checks, a restore and eight fixed acceptance cases. Eight Chrome tests passed on the production build with two workers. After repeated rehearsal runs the isolated project contained 39 fictional sales and five open test reservations. All nine comparisons of the points, transactions and activity history showed zero discrepancies.

The original local services were stopped and their data was retained. The private demo uses its own settings and storage. The [setup guide](../README.md) covers a fresh start and how to preserve older settings.

## What remains

Repeat the full founder rehearsal before a release decision. The tests use local email, generated authenticator codes, a controlled request expiry and simulated loss of a server reply. A physical phone, live email delivery, a café's billing system, a complete recovery rehearsal including later privacy changes, and independent review remain outside this result. The December 19 score belongs to the earlier build.

## Follow-up fixes after the post-fix audit

- When an owner changes the earning rate, waiting reward requests are now cancelled and recorded in audit history. The customer sees a clear restart message, the cashier is released from waiting, and checkout refreshes the current rate and rewards after a rules-changed response instead of looping on an old request. Approved rewards keep their original rule.
- A signed-out staff onboarding link now carries the Café staff choice into sign-up instead of defaulting to Café owner.
- Verified by `web/supabase/tests/checkout_rate_recovery.sql`, `web/tests/e2e/reward-rate-recovery.spec.ts` and `web/tests/e2e/staff-onboarding.spec.ts`: full gate 9/9 stages and 10/10 production Chrome journeys with two workers passed.

## Marketing audit repairs, 25 December 2026

- Owners can open the review warning in Marketing to match used vouchers with a reversed purchase. The list comes from the redemption and reversal records, including earlier reversals. Used vouchers stay used, unused vouchers are cancelled, and a later purchase cannot issue a second pair after a redemption. The reversed purchase leaves the qualifying count.
- The report importer now skips exact repeats and rejects an entire file if a receipt is unknown, ambiguous or disagrees on final status or cost. The error identifies the row without displaying customer data. The regression test verifies that a conflicting ₹9.99 report leaves ₹2.50 intact and rolls back the preceding row.
- The loyalty card now darkens the background enough for white text, including the decorative rings. The production Chrome test covers a pure white card, redemption, reversal and the review notice. See the [parallel Chrome instructions](../README.md#run-the-checks).
- The standard restore test now takes its snapshot before privacy and access changes. It restores member dates, consent, a rating, a voucher, pending messages and a reported cost, then replays withdrawal and staff revocation. See the [recovery checklist](backup-and-recovery.md).

### Local recovery evidence

On 25 December a separate production Chrome rehearsal restored a backup containing three fictional members, three ratings, one referral, three portal vouchers including one used voucher, and six queued messages. The restored counts matched the snapshot. After replaying a withdrawal, a completed erasure, a staff revocation and a single-channel opt-out, one member, one rating and one queued WhatsApp message remained. Older member and staff sessions could no longer access the removed records. The remaining member retained WhatsApp, the anniversary and a portal offer. The source and restored counts agreed.

This verifies the local rehearsal with fictional records. Printed QR codes still need a physical phone check on the intended network. No external delivery or real billing was tested.

The final local run passed all nine stages, including 21 application tests, five test-harness checks, 202 database assertions and eight acceptance cases. All 20 production Chrome journeys passed with two workers. The partial installation rehearsal passed. After the browser checks, the ledger agreed across 24 fictional sales with zero discrepancies.
