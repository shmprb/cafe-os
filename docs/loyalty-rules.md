# Café OS loyalty rules

A café has one shared points account per enrolled customer across its branches. Different businesses may register the same number independently. Exact lookup at an assigned outlet shows the first name, masked phone, link state and points. Registration asks the customer to agree to the loyalty notice. Staff should confirm the number and name out loud before recording any bill.

## Earn

Enter the paid items after ordinary discounts and before GST. Exclude the complimentary item, tips and tax. Enter ₹300 on a ₹300 eligible receipt even when the café also supplied a free coffee. The final payment stays in the billing software.

The confirmed owner rate is a whole number between 0 and 30 per ₹100. The initial suggestion is 10. The ledger awards floor(eligible paise × rate / 10,000). For example, ₹299.99 earns 29 at 10 and ₹300 earns 30. A rate of 0 pauses earning. New earnings unlock at midnight in India on the day following the recorded sale. A correction uses the original rate and unlock day.

## Redeem

Each active food or coffee reward specifies the item, serving, point cost and minimum qualifying paid subtotal. The current receipt alone must meet the minimum. A customer may choose one item per receipt. For a 1,000-point coffee at the initial rate a customer needs at least ₹10,000 in cumulative eligible spend, potentially more due to rounding. Include an earlier reachable reward during onboarding.

The signed-in customer checks the item, outlet and cost on their phone. Requests expire after three minutes until approved. Approval holds the points until checkout completes or an owner investigates and releases the hold. Only provide the item after approval. If interrupted, keep the original receipt. Never create another receipt to retry.

With 1,200 available points, a 1,000-point coffee and ₹300 eligible spend, the result is 200 available and 30 pending. At midnight the new available total is 230, assuming no other purchases.

## Table orders

Table and staff orders are paid at the counter. When staff mark an order paid, Café OS records a loyalty sale for the paid order total using the café's current earning rule. Earned points unlock on the next day in India, like counter checkouts. An unpaid order can be cancelled with a reason and earns nothing. Paid orders cannot be cancelled from the orders queue; use the café's POS correction process and the owner reversal flow instead. Free-item reward redemptions cannot be combined with a table order in this release.

## Resolve

Match the POS receipt before acting. Only an owner with a verified second factor may reverse a full entry or book a replacement against the same receipt. Record a concise reason without names or contact details. Changing the customer on a redemption requires a new approval. A negative result, including after active holds, blocks the whole operation. POS refunds and physical item returns are handled separately in the POS.

If a mistaken receipt amount cannot be fixed through the supported customer correction, escalate for review. Never hand-edit a balance. There are no partial reversals, monetary point conversions, expiry jobs or offline writes.
