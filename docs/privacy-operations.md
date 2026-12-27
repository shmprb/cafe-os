# Customer privacy and account recovery

Rehearse with fictional accounts. Before launch, the café and operator need an approved notice, identity checks, retention schedule, contact for requests, escalation deadlines and an incident plan. Have a qualified adviser review these decisions, including who handles each request and how to handle a customer who cannot access their account.

## At the counter

- Explain the programme before enrolment. A name and mobile number identify the account at this café. Points and loyalty history are shared across the café's outlets. Enrol only after agreement. Keep marketing outside this workflow. The customer may continue with the POS alone.
- Search by exact mobile number. Confirm the customer privately using the displayed name and masked number. If the entry looks wrong, clear the selection and repeat the search. Stop if two people dispute an account.
- A customer can earn without a portal. A free item requires the linked customer to approve the current bill in the portal. Staff cannot give approval on their behalf.
- For a portal invitation, confirm the customer's chosen email privately. Hand the single-use link code directly to the customer. It expires after 15 minutes and requires that same verified email. The code sent by Auth to prove control of the mailbox is a separate step. Keep both codes, any staff invitation and authenticator QR codes out of tickets and logs.

## When the customer loses access

1. If the customer still controls their verified mailbox, use the normal sign-in or password recovery flow. The customer completes email verification themselves.
2. If the mailbox has changed, the café owner signs in with their authenticator and reviews evidence in person. Check the café and customer first. For example, compare an original POS receipt and a second distinguishing fact against that café's records under the approved verification policy. A phone number or last four digits alone are insufficient. Escalate uncertainty to the designated reviewer.
3. Review pending approvals and settle any approved reward with the original POS receipt. If the free item was supplied, complete the matching checkout. If the POS shows no fulfilment, release the reservation with a reason. Leave a disputed reservation on hold.
4. Use the owner's portal recovery action. Enter a brief description such as “Original receipt and visit history checked in person”. Exclude actual receipt values, addresses, identity numbers, images, passwords and codes. Confirm the destination email before issuing a new code. Issuing it removes the old link, replaces the previous invitation and cancels outstanding unapproved requests.
5. Check the old profile has lost access, an unrelated email cannot accept, the intended verified profile can link exactly once and the balance is unchanged. Confirm an audit event exists. If the code expires, repeat verification before reissuing.

For a lost owner authenticator, escalate to the named operator for a separately approved identity and MFA recovery process. Keep owner access restricted until resolved. For a departing employee, revoke staff access and cancel outstanding invitations. Staff invitation codes expire after 48 hours.

## Requests and fulfilment

The customer opens an access, correction, erasure or withdrawal request through the linked portal. Owners review open cases with MFA. Use a protected manual register for unlinked customers, identity disputes and steps the app cannot complete. Capture the café, case ID, type, verification outcome, responsible operator, due date and completion evidence. Use only the minimum identifiers needed.

| Request | Owner action | Check before closing |
| --- | --- | --- |
| Access | Verify the recipient. Export the single customer from the correct café. The file holds registration, phone, portal email, enrolment events, transactions, points, reward requests, orders with dishes and notes, saved dates, message choices, feedback, referrals, offers and privacy requests. Inspect each part. | No other customer's information appears. Use an approved private delivery method and remove working copies under the retention policy. |
| Correction | Confirm the change and record the corrected display name. A changed portal email needs the recovery procedure above. Escalate a mobile change for controlled review. | Check the corrected record and unchanged points. Leave unsupported changes open in the manual register. |
| Withdrawal | Settle any approved reward first. Withdrawal deactivates the account, cancels unapproved requests, removes the phone and portal access, and clears notes and cancellation reasons on finished orders. An open order keeps its note for the kitchen. The owner completes the case to replace the display name and clear the remaining notes. | The customer can no longer look up the former account or use an existing portal session to read it. Check staff lookup separately. |
| Erasure | Review the request, resolve any approved reward and close with a short outcome. This deactivates the customer, removes contact, invitation and link records, clears every order note and cancellation reason, including the copy of the reason in the activity log, and replaces the display name. | Search and portal access fail. Check retained records and external copies separately. |

Case closure leaves orders without their notes, transaction references, ledger events, enrolment records and audit history. These may remain identifiable. Review reversal reasons and case outcomes written by the owner, Auth, mail, logs, downloaded exports, backups and other processors under the agreed policy. An Auth identity can be linked to more than one café. Review its other uses before any separate deletion. Never claim that local case closure deletes every copy.

Every table that leads back to a customer is listed in `web/supabase/tests/ship_repairs.sql` with where the export shows it and whether erasure keeps it. The database check fails when a new table is missing from that list, when a listed part is absent from an export, or when the customer's own words remain anywhere after erasure.

## Rehearsal and incident response

- Register two fictional customers in separate cafés, recover one link, export one record and check the other café is absent. Rehearse a correction, withdrawal and erasure. Verify owner, staff and customer views after each step. Keep evidence free of personal data.
- Record completed erasures, withdrawals, access changes, channel opt-outs and changes to saved dates in a protected register independent of backups. Keep the café, internal account or case reference, affected choices, time and outcome. Avoid copying feedback, voucher codes or personal dates into the log. During a [restore](backup-and-recovery.md), apply all later decisions before restoring client access. Verify the original contact, stale codes and old sessions no longer grant access. After withdrawal or erasure check that member preferences, saved dates, permission history, private ratings, referral links and the affected member’s vouchers and queued deliveries are gone. For a channel opt-out alone verify only that channel’s queued messages were cancelled. Check the remaining permissions, offers and points separately.
- For suspected misdelivery, an incorrect portal link or data exposure, pause the affected operation and restrict access. Preserve timestamps, request IDs and minimal evidence. Contact the named incident lead using the approved route. Determine scope, revoke affected access, document remediation and obtain advice on notifications and deadlines before reopening.
