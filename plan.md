# Eshloria commerce feature plan

A store manager should be able to publish a pack, receive stock and run an offer without a code change. A shopper should see the price they will pay and be able to create an account with a one-time password (OTP) sent to their phone or email.

## Existing storefront

| ID | Feature | Current behavior |
| --- | --- | --- |
| WEB-01 | Browse and compare | The home page and shop display products from the PostgreSQL catalog. Shoppers can browse by category, sort products and open a product page with pack details, photos, selling price and savings against MRP. |
| WEB-02 | Cart and availability | Shoppers can add packs, change quantities and reopen a cart saved in the same browser. A catalog flag controls sold-out messaging and disables purchase. |
| WEB-03 | Checkout | The shopper enters delivery details and can open Razorpay test checkout after signing in and entering a delivery mobile number. |
| WEB-04 | Store information | About, contact, shipping, refund, privacy and terms pages are available from the storefront. |

The Node server serves the catalog, quotes, basic admin and Razorpay test checkout. It stores new checkout orders in PostgreSQL. Earlier test receipts remain in local files. The [database design](docs/database-design.md) defines the PostgreSQL launch schema. Promotions and coupons follow the first purchase flow.

## Planned features and acceptance criteria

| ID | Feature | Required behavior | Acceptance check |
| --- | --- | --- | --- |
| ADM-01 | Private admin panel | Invited staff sign in with MFA. The API checks staff permissions for each catalog, inventory and promotion action. Record the actor, time and change. | A customer who calls a staff endpoint directly receives an access denial. An authorized edit appears in the audit history. |
| CAT-01 | Product CRUD | Staff can create a draft, find and preview it, edit details and photos, publish it, and archive it to remove it from sale. Each sellable pack has a unique SKU, size, MRP and selling price. Validate required fields before publication. | Publish a pack and open its public link without redeploying. Archive it and verify checkout rejects it while an earlier order retains the purchased pack and price. |
| INV-01 | Stock control | Staff can view on-hand, reserved and available units per SKU, receive stock and record corrections with a reason. Available equals on-hand minus reserved. Keep zero-availability packs visible as sold out. | Two shoppers submit for the last pack. Only one obtains a reservation. Cancelling that pending order releases the pack exactly once. A correction cannot reduce on-hand below reserved units. |
| PRM-01 | Automatic discounts | Staff can create, schedule, pause and end percentage or fixed-INR offers for selected SKUs, categories or the whole catalog. Use the selling price as the starting price. Show the applied saving on eligible items. | A scheduled offer applies at its start time, stops at its end time and leaves ineligible lines at their selling price. |
| PRM-02 | Coupon codes | Staff can issue and disable codes with eligibility rules, a validity window, minimum eligible spend and a total redemption limit. Shoppers can apply or remove a code and see the resulting total or rejection reason before ordering. | Two orders compete for the final use. Only one holds it. A retried submission consumes no extra use, and an expired unpaid order frees its hold. |
| ACC-01 | Phone or email OTP signup | The shopper chooses SMS or email, enters the code and receives a customer session after verification. A returning shopper using the same verified identifier signs into the same account. Codes expire, work once and have attempt and resend limits. | Complete signup independently through each channel. Replay an accepted code and try an expired code. Both fail. Linking a second contact requires a signed-in session and proof of the new contact. |
| ORD-01 | Order and pricing foundation | The API quotes current SKU prices, eligible offers, coupon savings, shipping and the INR total. At submission it rechecks the quote and atomically saves the order, its line prices, stock reservations and any coupon hold. The saved order is the basis for Razorpay Checkout. | A changed quote requires shopper acceptance. Retrying an accepted request returns the same reference. Confirmation consumes the holds once, and later price edits leave the order total intact. |
| PAY-01 | Razorpay payments | Connect the existing Razorpay Checkout screen to persisted orders and server-confirmed payment. Charge the accepted INR total and show the payment status confirmed by the backend. | Closing the payment window leaves the order recoverable. A captured payment completes the order once, including when the shopper closes the tab. |
| DOC-01 | Payment email and invoice | Collect a receipt email at checkout, including for guests and phone-only accounts. After confirmed capture, email the order reference, payment reference, amount and payment date with an itemized PDF invoice. | A paid test order produces one invoice matching the checkout total. Failed or pending attempts trigger no paid receipt. |

## Proposed first-release decisions

- **Accounts.** Either verified channel is sufficient for signup. Keep guest checkout available. Customer registration grants shopper access only.
- **Pricing.** Store money in integer paise. Apply at most one promotion per order. Compare the eligible automatic offers and the entered coupon, use the largest saving and show which offer won. Evaluate minimum spend on eligible merchandise before shipping. Cap savings at the eligible merchandise value. A losing coupon uses no redemption.
- **Inventory.** Start with one stock location. Only a persisted order can hold units or coupon capacity. Set an expiry for pending orders and expose the expiry to shoppers and staff.
- **Architecture.** Keep the React storefront and admin UI on one Node API backed by PostgreSQL. Preserve existing product links and saved carts through a migration to public UUIDs. Use integer IDs inside PostgreSQL. The server owns permissions, publication, stock, pricing and order state.

## Delivery order

1. Create customers and sessions, then establish staff access (ADM-01). Import the catalog and compare existing links, prices and carts with the storefront.
2. Deliver the catalog and inventory workflows (CAT-01, INV-01). Verify that staff can publish a pack, receive units and see the resulting storefront availability.
3. Deliver server-side quotes and orders (ORD-01). Exercise the last-unit reservation through checkout.
4. Connect Razorpay and transactional email (PAY-01, DOC-01). Complete a test-mode purchase and verify the payment details and PDF in the recipient inbox.
5. Deliver customer sign-in (ACC-01). Verify SMS signup, email signup, repeat sign-in and guest checkout end to end.
6. Add automatic discounts and coupons (PRM-01, PRM-02). Exercise the last-redemption check through checkout.

The [commerce architecture](docs/Eshloria-commerce-architecture.pdf) also describes dispatch tracking and refunds as later operating capabilities. Before implementation, confirm the OTP delivery providers, pending-order expiry and promotion policy with the merchant.
