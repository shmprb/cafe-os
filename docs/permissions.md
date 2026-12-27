# Access boundaries

| Identity | Permitted operations |
|---|---|
| Guest | Sign in, confirm a code, recover access |
| Verified account without a membership | Consume an invitation addressed to the same verified email |
| Customer with a portal link | Read that membership's own rewards and history, approve or decline requests, order from a scanned table QR code (up to 10 open orders at one restaurant) and submit privacy requests |
| Staff | Find a customer through exact phone lookup, register with permission, check out and see their own activity at active assigned outlets; place orders and manage the order queue for assigned outlets; see which orders and Checkout bills of a customer may be the same bill |
| Owner with authenticator verification | Manage their business and its outlets, menu, tables and QR codes, team and versioned programme, handle corrections, interruptions and orders, audit and process privacy requests |
| Approved founder with authenticator verification | Read the [founder console](super-admin.md) and manage enquiries, reviews and simulation permission in its Inbox. No café membership or customer browsing is granted. |
| Operator | Issue owner invitations from a trusted environment |

The owner invitation command uses a server-only operator client. Local demo administration is limited to a local Supabase stack. The browser uses a publishable key and the signed-in user's session. The server validates an explicit operation list. Database functions independently verify the session, membership, assignments and the applicable customer link. Never expose operator keys in NEXT_PUBLIC variables.

An owner cannot close an outlet while it has approved rewards or open orders, because nobody can work on them once it is closed. The refusal says how many orders are open. An order being placed at the same moment either arrives first and keeps the outlet open, or is refused.

Staff invitations and owner invitations expire after 48 hours. Customer link codes expire after 15 minutes. Only a hash is retained in the database. A lost mailbox requires owner review of existing purchase evidence and a fresh invitation. Issuing a replacement disconnects the previous link immediately. Record the method checked without copying sensitive evidence into the audit log.

Incident response begins by suspending affected access, preserving the receipt and request references, checking reservations and reviewing owner audit history. Follow the privacy and backup procedures before restoring access.

## Commercial access

Guests can submit a bounded write-only enquiry. Verified owners with two-step authentication can read and manage only their own commercial records. Founder access requires a separate private allowlist and two-step authentication, even for direct database calls. The Inbox excludes café operations. See [commercial pilot](commerce.md).
