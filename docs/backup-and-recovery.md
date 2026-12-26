# Backup and recovery

This is a proposed operating procedure. Confirm the targets with the pilot café and its adviser before relying on them. A release needs a recorded restore rehearsal.

| Target | How to measure |
| --- | --- |
| Recovery point objective of 24 hours | Time from the latest usable backup to the incident. Alert early enough to replace a failed backup within this window. |
| Recovery time objective of 4 hours | Time from the outage to a tested, reconciled service that is safe to reopen. Include the time spent on privacy and access checks. |

## Routine safeguards

1. Name a primary operator and a backup operator. Schedule at least daily backups and verify each run. Store a second encrypted copy under separate access controls. Test access to its decryption keys and retention controls independently.
2. Include the application and private schemas, audit events, ledger, reward versions, permissions, identity dependencies and migration history. Track the matching application release and configuration. Keep keys in a separate protected store. Supabase database backups exclude stored object files, so include a separate file backup if those are ever introduced. See [Supabase backup coverage](https://supabase.com/docs/guides/platform/backups).
3. Record UTC snapshot time, backup ID, checksum, verification status and operator. Store comparable counts of accounts, sales, reversals, ledger events, approved rewards and audit entries at the same snapshot. Include signed point totals by organisation in protected evidence. Keep contact details and credentials out of operational reports.
4. Retain a protected record of erasures, withdrawals and access revocations outside the restore set so later decisions can be reapplied. Agree on retention, deletion and key rotation with the café. Keep backups out of this repository and the synced development folder.

## Isolated restore drill

1. Use fictional fixtures. Include two cafés, two outlets in one café, pending and available points, an approved reservation, a completed reward, a reversal, and a same-receipt correction. Record snapshot counts. Include opted-in members with birthdays and anniversaries, private ratings, a referral, used and unused vouchers, and queued messages. After the snapshot, opt one member out of a single channel, withdraw another, close an erasure and revoke one staff member.
2. Start a timer. Select a known-good backup and verify its checksum. Use a separate empty target with compatible PostgreSQL and extensions. Disable outbound mail and webhooks and block access by clients. Check the destination twice. Keep the source intact throughout the drill.
3. Restore using the backup provider's documented method, for example [restoring to a new project](https://supabase.com/docs/guides/platform/clone-project). For a trusted PostgreSQL custom archive, use [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html) with error stopping enabled. Check the complete restore log for missing roles, schema objects, grants and migration errors.
4. Compare protected snapshot counts and signed totals before modifying the restored state. For a local fictional target at `127.0.0.1:54322` in the `postgres` database, run `node scripts/reconcile-loyalty.mjs` from `web`. Confirm which database occupies this port first. The check is read-only and covers the local database alone. Treat zero sales as insufficient rehearsal evidence.
5. Apply all subsequent privacy and access decisions before allowing logins or starting campaign workers. Compare the private founder list, admin permissions and profile-view history with the protected register. Replay founder revocations, then verify both the [admin console](super-admin.md) and the founder inbox refuse the revoked session. Compare brand settings, campaigns, channel choices and history, dates, ratings, referrals, voucher codes and use times, review warnings, pending messages and reported costs with the protected register. Reconcile deliveries sent since the snapshot with provider records before restarting any worker. Hold uncertain deliveries for review. Follow the [privacy procedure](privacy-operations.md). Confirm erased contacts stay absent, old codes and sessions cannot restore access, revoked users stay blocked, and each café sees only its own customers. On the isolated restored site, use the original browser sessions to check the customer portal, staff screen and owner Marketing tabs. Verify that withdrawn or erased data stays absent, cancelled jobs cannot send, and a single-channel opt-out leaves other choices intact.
6. Reconcile the recovery gap with actual POS receipts and the last confirmed loyalty records. Review approved but unfinished rewards with the café owner to establish whether an item was handed over. Resolve each through the authorised workflow. Keep ambiguous entries on hold. Avoid bulk replay or direct balance changes.
7. Repeat reconciliation and the [counter rehearsal](pilot-readiness.md) on the isolated target. Verify one earning, one approval and redemption, and one reasoned owner reversal. Finish the timer and document any discrepancy. A drill ends in isolation. Remove test copies using the agreed retention process.

## During an outage

Pause affected loyalty writes. Continue POS service and preserve receipt references through the café's approved process. Record the last known successful operation, identify the recovery point, and notify the responsible owner. Follow the isolation and reconciliation steps above. Reopen only after privacy checks, account checks and receipt reconciliation pass and the owner signs off. Monitor duplicate attempts and failed operations after reopening.

| Evidence to retain | Drill record |
| --- | --- |
| Date, operator, reviewer and release | Pending |
| Backup ID and checksum result, isolated destination | Pending |
| Snapshot age and elapsed recovery time | Pending |
| Counts, signed point totals and discrepancies | Pending |
| Erasure replay, access tests and counter journey | Pending |
| Exceptions, follow-up owner and retest date | Pending |
