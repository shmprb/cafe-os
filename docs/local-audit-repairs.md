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
