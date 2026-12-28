# Refer and earn

**Status:** built for the website, 28 December 2026. Switched off until the owner turns it on in the admin area. The app has no screens for it yet.

A student shares a personal link. When a friend who joined through it buys Premium, the student earns real money, paid to their bank account.

## Rules

The owner can change every number under Admin → Refer & earn, with no code change. A change applies to new purchases only; money already earned keeps the rate it was earned at.

| Setting | Starting value |
|---|---|
| Programme | Off |
| Student earns | 20% of what the friend paid |
| Friend's discount on their first pass | 10% |
| Purchases that earn, per friend | 1 (the first) |
| Waiting time before money can be withdrawn | 14 days |
| Smallest withdrawal | ₦1,000 |

On the ₦1,500 pass the friend pays ₦1,350 and the student earns ₦270.

- The invite link is `/register?ref=CODE`. The website remembers it for 30 days. A friend who signed up without it can type the code at checkout in their first 7 days.
- A friend can be linked to one student only, and it cannot be changed. Nobody can invite themselves.
- One payment can only ever earn once. A refund takes the earning back, even after it was paid out: it comes off later earnings.
- Turning the programme off stops new invites, discounts and earnings. Students can still withdraw what they earned.

## Paying students

1. The student adds a bank account. Paystack returns the name on it, so a wrong digit shows at once.
2. The student asks to withdraw. The whole available balance goes into one request.
3. The owner sees the student, the friends, the purchases, and a warning when several accounts share one bank account, then approves or rejects.
4. Paystack sends the money. If Paystack asks for a code, the owner types it on the same page.

If the connection drops while sending, the payment is checked with Paystack and never sent a second time.

## Before turning it on

- The Paystack business must be **Registered**. Starter businesses cannot send transfers.
- Money must be in the Paystack **balance**, because transfers are paid from it. Paystack also charges a fee per transfer.
- The Paystack webhook must be set, so finished transfers are recorded.
- Get an accountant's advice on tax and a review of the Refer and earn section in the terms.

## Not done

- Screens in the app, and a check of Apple's and Google's rules on rewards.
- Earnings on passes bought inside the app, if those are ever sold.
- Spotting several accounts on one phone. Only shared bank accounts are flagged.
