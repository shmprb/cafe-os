# Maître loyalty rules

A café has one shared points account per enrolled customer across its branches. Different businesses may register the same number independently. Exact lookup at an assigned outlet shows the first name, masked phone, link state and points. Registration asks the customer to agree to the loyalty notice. Staff should confirm the number and name out loud before recording any bill.

## Earn

Enter the paid items after ordinary discounts and before GST. Exclude the complimentary item, tips and tax. Enter ₹300 on a ₹300 eligible receipt even when the café also supplied a free coffee. The final payment stays in the billing software.

The confirmed owner rate is a whole number between 0 and 30 per ₹100. The initial suggestion is 10. The ledger awards floor(eligible paise × rate / 10,000). For example, ₹299.99 earns 29 at 10 and ₹300 earns 30. A rate of 0 pauses earning. New earnings unlock at midnight in India on the day following the recorded sale. A correction uses the original rate and unlock day.

## Redeem

Each active food or coffee reward specifies the item, serving, point cost and minimum qualifying paid subtotal. The current receipt alone must meet the minimum. A customer may choose one item per receipt. For a 1,000-point coffee at the initial rate a customer needs at least ₹10,000 in cumulative eligible spend, potentially more due to rounding. Include an earlier reachable reward during onboarding.

The signed-in customer checks the item, outlet and cost on their phone. Requests expire after three minutes until approved. Approval holds the points until checkout completes or an owner investigates and releases the hold. Only provide the item after approval. If interrupted, keep the original receipt. Never create another receipt to retry.

With 1,200 available points, a 1,000-point coffee and ₹300 eligible spend, the result is 200 available and 30 pending. At midnight the new available total is 230, assuming no other purchases.

## Table orders

Table and staff orders are paid at the counter, and one meal earns once. There are two ways to record the payment. Staff can enter the till's bill in Checkout and tick the order it is for: the bill earns on the amount entered and marks the order paid. One bill can pay several orders. Or staff can mark the order paid in Orders. Then a loyalty sale is recorded for the paid order total using the restaurant's current earning rule. Earned points unlock on the next day in India, like counter checkouts. An unpaid order can be cancelled with a reason and earns nothing. Paid orders cannot be cancelled from the orders queue; use the café's POS correction process and the owner reversal flow instead. To use a free-item reward on an order, enter its bill in Checkout and tick the order there. An order that was marked paid in Orders cannot take a reward afterwards.

An order is open until it is cancelled, or both served and paid. The orders screen lists every open order of any age and the 30 most recently finished ones. A customer can have 10 open orders at one restaurant from table codes. After that they are asked to speak to staff. Orders placed by staff are not limited. An outlet with open orders cannot be closed.

Each order is sent with its own id. If the reply is lost and the same order is sent again, the first order comes back and no second ticket is made. The same id with different contents is refused.

The points shown on an order are the points that still stand for its customer. After a reversal the order says the points were reversed, and after a correction to another customer it says they were moved.

## Receipt numbers

One bill earns once. Two entries are the same receipt when their numbers match after small and capital letters, extra spaces, invisible characters and look-alike dashes, slashes and wide letters are treated as equal. The database works this out for every receipt, whichever screen it came from. The number shown stays as it was entered, in capitals.

A paid order uses its visible order number as its receipt. That number cannot be recorded again at the counter, at any outlet of the restaurant or on any day. While the order is open, staff are sent to mark it paid in Orders. The bill of a cancelled order can be recorded at the counter.

The till may print its own number for an order, and the database cannot tell by itself that both are the same bill. So it asks, and saves nothing without an answer:

- Checkout and Recovery ask when the customer has an unpaid order at that outlet, or one that was marked paid in Orders within a day of the bill and still holds its points. Ticking an order that is already counted ends the entry, because there is nothing more to add.
- Orders asks before marking an order paid when a bill for that customer was entered in Checkout at that outlet since the order was placed, or up to an hour before for a guest who pays first. Choosing the bill marks the order paid and adds nothing.

An answer is kept, so the same order and bill are not asked about twice. Staff see the receipt number, time, amount and points of such a bill even when a colleague entered it. The question is not asked across outlets, or when an owner moves a bill to another customer in Transactions. Before moving one, check whether that customer's order was already paid.

## Resolve

Match the POS receipt before acting. Only an owner with a verified second factor may reverse a full entry or book a replacement against the same receipt. Record a concise reason without names or contact details. Changing the customer on a redemption requires a new approval. A negative result, including after active holds, blocks the whole operation. POS refunds and physical item returns are handled separately in the POS.

If a mistaken receipt amount cannot be fixed through the supported customer correction, escalate for review. Never hand-edit a balance. There are no partial reversals, monetary point conversions, expiry jobs or offline writes.
