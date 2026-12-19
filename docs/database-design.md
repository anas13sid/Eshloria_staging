# Eshloria PostgreSQL architecture

Start with one storefront, one stock location, INR, and a small catalog. The launch design has **17 tables**. Customer accounts share one store. If Eshloria later serves independent merchants, introduce store ownership and store-scoped authorization before onboarding a second merchant. The first table is `customers`. Shoppers can place orders as guests or sign in to use their account. The counts below cover physical columns, including keys and timestamps.

| Area | Tables | Why |
| --- | ---: | --- |
| Customers, sessions and staff | 6 | Profiles, sessions, OTP challenges, rate limits, staff permissions and staff audit have separate lifecycles. |
| Catalog | 2 | A product is what the shopper browses. A SKU is the specific pack that sells. |
| Inventory | 2 | A balance answers what is available. A movement history explains every change. |
| Orders | 2 | One checkout can contain several packs. Each line preserves what the shopper bought. |
| Payments | 3 | A Razorpay order, a payment attempt and a webhook delivery can each occur independently. |
| Invoices and email | 2 | Invoice data stays fixed while PDF generation and email delivery can retry. |
| **Total** | **17** | |

## How IDs and access work

- **PostgreSQL.** Use generated `bigint` primary keys and integer foreign keys. Inventory uses its SKU's integer key as its primary key. Resources that the browser can reference get a unique, immutable `public_id` stored as a random UUID. Internal rows can use integer keys alone. [PostgreSQL identity columns](https://www.postgresql.org/docs/current/ddl-identity-columns.html), [PostgreSQL UUID type](https://www.postgresql.org/docs/current/datatype-uuid.html).
- **Frontend and API.** Product, SKU, customer and order references are UUID strings in the API. For example, a cart line sends `skuId` and `quantity`. An order response returns its UUID as `id`. Slugs, SKU codes and invoice numbers remain human-readable labels. Razorpay's checkout payload includes the gateway order reference required by its SDK.
- **Backend.** Authenticate protected requests, validate inputs, resolve UUIDs to integer keys and enforce permissions and ownership on every operation. A customer can read their own orders. A guest can read orders bound to their valid checkout session. Staff need an active, authorized membership. Build response objects from explicit fields so integer keys and credentials stay server-side.
- **Data types.** Use integer paise for money, `timestamptz` for timestamps, and constrained values for statuses. Use typed columns for fields the application queries or enforces and JSONB for flexible product copy and immutable invoice content.

## 1. Customers, sessions and staff

### 1. `customers` (11 columns)

**Columns.** `id`, `public_id`, `full_name`, `email`, `phone_e164`, `password_hash`, `email_verified_at`, `phone_verified_at`, `created_at`, `updated_at`, `disabled_at`.

**Why.** One record holds the customer's name, verified contact and account status. Keep email and phone nullable individually, with at least one verified contact for an active account. Normalize and enforce uniqueness for each registered contact. A contact change requires fresh verification. `password_hash` is nullable for OTP-only accounts. If password sign-in is enabled, store an Argon2id hash and ship verified-contact password recovery with it. Delivery location belongs to the order because it can change each time. Add age, gender or other demographic fields when a defined business use calls for them. [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

### 2. `sessions` (8 columns)

**Columns.** `id`, `customer_id`, `token_digest`, `created_at`, `authenticated_at`, `last_seen_at`, `expires_at`, `revoked_at`.

**Why.** A customer can have multiple device sessions. Each can expire or be revoked separately. `customer_id` starts empty for a guest. Store only the digest of a high-entropy token and send the token in a Secure, HttpOnly, SameSite cookie. Rotate the token on sign-in while keeping the checkout session row stable. Verify expiry and revocation server-side, and protect cookie-authenticated writes against CSRF. Revoke the session on logout. Keep referenced session rows while orders depend on them and retire their credentials when expired. [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

### 3. `staff_members` (8 columns)

**Columns.** `id`, `public_id`, `auth_issuer`, `auth_subject`, `role`, `created_at`, `updated_at`, `disabled_at`.

**Why.** Staff access has its own lifecycle. The identity provider handles staff sign-in and MFA. The API checks the provider assertion and current role on each protected request. Make the issuer and subject pair unique. Use the staff UUID when an authorized admin screen identifies a staff member.

### 4. `staff_audit` (7 columns)

**Columns.** `id`, `staff_member_id`, `action`, `entity_type`, `entity_public_id`, `change_summary`, `occurred_at`.

**Why.** Record who changed a price, published a product or adjusted stock. Write the audit entry in the same transaction as the action. The actor is an integer foreign key. The entity UUID is an audit snapshot that can identify an archived resource across entity types. Stock edits use the affected SKU UUID. Keep the change summary free of credentials and customer delivery details.

### 16. `auth_challenges` (8 columns)

Each challenge has a public UUID, internal guest session ID, normalized email, purpose, keyed code digest, attempt count, expiry, and consumption time. The API locks the session and challenge when checking a code. Successful signup creates the verified customer and rotates the guest session in the same transaction.

### 17. `auth_rate_limits` (4 columns)

A composite key of scope and subject digest identifies each counter. PostgreSQL admits one OTP request per email per 60 seconds across signup, sign-in, and recovery. Separate counters limit requests by source and password attempts by email and source. Expired counters reset on the next request.

Guest checkout uses separate counters for new sessions by source and new orders by source and session. Retries using an existing order's idempotency key reuse that order without consuming a new reservation attempt.

## 2. Catalog

### 5. `products` (10 columns)

**Columns.** `id`, `public_id`, `slug`, `name`, `category`, `details`, `status`, `version`, `created_at`, `updated_at`.

**Why.** Holds the product page, including copy and image metadata in `details`. A new product starts as draft, can be published and can be archived. Use a unique slug and verify required content and an enabled SKU before publication. Edits to published products go live when saved. Use `version` to reject stale edits and include SKU changes in the same product version. Parallel drafts for published products can be added when staff need scheduled or staged publication.

### 6. `skus` (9 columns)

**Columns.** `id`, `public_id`, `product_id`, `code`, `pack_label`, `price_paise`, `mrp_paise`, `sale_enabled`, `updated_at`.

**Why.** The SKU is the unit of sale and stock. Lumevia can start with one SKU for the 60 ml pack and add sizes under the same product later. SKU codes are unique and stable. Require nonnegative prices and MRP at least as high as price when MRP is set. Checkout requires a published product and an enabled SKU.

## 3. Inventory

### 7. `inventory` (4 columns)

**Columns.** `sku_id`, `on_hand`, `reserved`, `updated_at`.

**Why.** One balance per SKU is enough for a single stock location. Available units are `on_hand - reserved`. Enforce `0 <= reserved <= on_hand`. Lock affected balances in ascending SKU ID order during reservations, settlement and expiry. A stock correction must preserve existing reservations. [PostgreSQL row locks](https://www.postgresql.org/docs/current/explicit-locking.html).

### 8. `stock_movements` (10 columns)

**Columns.** `id`, `sku_id`, `order_line_id`, `staff_member_id`, `kind`, `on_hand_delta`, `reserved_delta`, `reason`, `operation_key`, `occurred_at`.

**Why.** Record opening counts, receipts, corrections, reservations, releases and sales. An order movement references its order line and a manual movement references its staff actor. Update the balance and append its movement in one transaction. A unique operation key makes retries safe, including manual adjustments. Index by SKU and time for stock history.

## 4. Orders

### 9. `orders` (23 columns)

**Columns.** `id`, `public_id`, `customer_id`, `checkout_session_id`, `idempotency_key`, `request_digest`, `status`, `stock_state`, `hold_expires_at`, `currency`, `subtotal_paise`, `discount_paise`, `shipping_paise`, `tax_added_paise`, `total_paise`, `recipient_name`, `delivery_phone`, `address_text`, `pincode`, `receipt_email`, `created_at`, `updated_at`, `paid_at`.

Checkout validates the selected state, district and post office against the offline india-pincode directory. Customers enter their city or village separately. New orders store the house or flat number, locality, city or village, post office, district and state together in `address_text`. The PIN remains in `pincode`. Existing addresses remain unchanged. Turnstile tokens are verified before order creation and excluded from storage and order fingerprints.

**Why.** Stores the accepted totals, delivery snapshot and checkout ownership. `customer_id` is optional for guests. New orders require a checkout session and an idempotency key unique within that session. The same key and request digest return the existing order. A changed request under that key returns a conflict. `stock_state` tracks held, consumed or released stock for the whole order. The launch flow reserves, releases and settles all lines together, so one order-level state covers all its lines. Use an order status for pending, paid, cancelled, expired or payment review. A capture that needs review remains visible as captured in payments even if the order cannot be fulfilled.

Admin reads saved line items and payment state for its order list and fetches the delivery snapshot when staff expand an order. Staff can browse a customer's order history by public UUID. The storefront profile uses the signed-in customer session to read that customer's order history and omits staff and delivery fields from the history response.

### 10. `order_lines` (12 columns)

**Columns.** `id`, `order_id`, `sku_id`, `sku_code`, `product_name`, `pack_label`, `quantity`, `unit_price_paise`, `unit_mrp_paise`, `discount_paise`, `tax_included_paise`, `tax_added_paise`.

**Why.** One row per SKU in an order preserves the accepted quantity, name and pricing after catalog edits. The SKU reference supports stock operations and the copied fields support customer history and invoices. Require positive quantity, unique SKU per order and valid monetary amounts. Included tax is already part of the line price. The order total is subtotal less discount, plus shipping and any added tax. Store a tax breakdown in the invoice snapshot once its required format is confirmed.

## 5. Payments

### 11. `payment_orders` (11 columns)

**Columns.** `id`, `order_id`, `provider`, `provider_order_ref`, `merchant_ref`, `expected_paise`, `currency`, `state`, `created_at`, `updated_at`, `payment_mode`.

**Why.** Tracks creation of the Razorpay order and ties it to the saved checkout total. Save a unique merchant reference before the gateway call. Uniquely constrain provider order references when present. Allow one active gateway order per local order. Reopen the existing usable gateway order on retry. Reconcile an uncertain creation result before creating a replacement.

The backend records the configured payment mode before creating a Razorpay order. Customer checkout and payment reconciliation use that mode. Admin identifies test orders so staff can distinguish them during fulfillment.

### 12. `payments` (11 columns)

**Columns.** `id`, `public_id`, `payment_order_id`, `provider_payment_ref`, `amount_paise`, `currency`, `status`, `review_reason`, `captured_at`, `created_at`, `updated_at`.

**Why.** One Razorpay order can have several attempts. Store each gateway payment reference uniquely and retain failed and captured attempts for reconciliation. Expose the payment UUID if the app needs to identify the payment record. Keep provider references available for authorized receipts and support. A second distinct capture is recorded and flagged for review while the original fulfillment and invoice remain intact.

Migration 007 allows the `refunded` status when Razorpay reports a refund before local capture. Reconciliation can release an expired reservation once it verifies no active authorization or captured payment remains. A verified fully refunded capture can release the expired hold even when Razorpay still reports its order as paid. A refund after local fulfillment leaves the original capture and stock history intact.

### 13. `payment_events` (16 columns)

**Columns.** `id`, `provider`, `provider_event_ref`, `event_type`, `provider_order_ref`, `provider_payment_ref`, `event_data`, `state`, `received_at`, `processed_at`, `attempt_count`, `next_attempt_at`, `lease_until`, `lease_token`, `last_error_code`, `payment_mode`.

**Why.** A durable webhook inbox can recover after a restart. Verify signatures over the original request bytes, persist only the fields needed for processing, and acknowledge after commit. Deduplicate by provider and event reference. A worker retries failures, and settlement handles duplicate and out-of-order events. Use a bounded lease and check the lease token before recording a processing result. [Razorpay webhook validation and duplicate handling](https://razorpay.com/docs/webhooks/validate-test/).

The webhook handler records the active mode after validating its signing secret. The worker claims events and reconciles pending orders for that mode only. Migration 006 marks earlier payment records as Test Mode.

## 6. Invoices and email

### 14. `invoices` (8 columns)

**Columns.** `id`, `public_id`, `order_id`, `payment_id`, `invoice_number`, `issued_at`, `document_snapshot`, `pdf_object_key`.

**Why.** Keep one invoice per settled order with its matching payment, issued number and immutable seller, buyer, line, tax and total details. Generate the PDF from the snapshot and store it privately. An authorized download uses the invoice UUID. Finalize the tax treatment and invoice numbering rules with the business before issuance in production.

### 15. `email_outbox` (14 columns)

**Columns.** `id`, `invoice_id`, `order_id`, `delivery_key`, `recipient_email`, `status`, `attempt_count`, `next_attempt_at`, `lease_until`, `lease_token`, `provider_message_ref`, `last_error_code`, `created_at`, `sent_at`.

**Why.** Each job references either an invoice or a paid order. The same transaction that settles a payment queues one HTML and plain-text confirmation per order. Signed-in orders use the account's verified email, and guest orders use the email entered at checkout. The confirmation worker uses a bounded lease and retries SMTP with a stable Message-ID. An SMTP failure leaves the order paid. Future invoice jobs can use the same outbox and attach the PDF.

## Checkout and payment rules

1. **Create the order.** Lock the affected product rows and SKU balances in a consistent order. Reprice and compare the accepted quote, including its line prices and availability. Save the order and lines, reserve every unit and append stock movements in one transaction. A competing checkout for the last unit either obtains its own stock or fails the entire order.
2. **Open Razorpay after commit.** Reuse the saved gateway order when eligible. Verify that the gateway order, captured amount and currency match the local order. Both browser verification and webhook processing use the same settlement transaction.
3. **Settle once.** Lock the local order first and the affected stock rows in SKU order. Record capture, decrease on-hand and reserved quantities, mark the order paid, and enqueue its confirmation email in the same transaction. PDF invoices will follow in a separate rollout. Replayed capture yields the saved result. An older event cannot downgrade a captured payment.
4. **Handle expiry and late capture.** An expiry worker first reconciles unresolved gateway attempts. Under the order lock, release held units once and record movements. If capture arrives after release, atomically recheck available stock and settle only if all units can be allocated. Otherwise preserve the captured payment and put the order in payment review for fulfillment or refund resolution.
5. **Keep guest ownership explicit.** An account order uses its recorded customer for access. Checkout establishes a seven-day guest session cookie before creating a guest order so the same session can retry a request if the payment response is interrupted. The order stays bound to its original checkout session, including after sign-in rotates the token in that browser. Account history lists purchases made while signed in. Guests can use their email receipt or contact support after the checkout session expires or if they switch devices.

## Build sequence and migration

Run [migration 003](../backend/migrations/003_create_commerce_schema.sql) from the project root against an empty PostgreSQL database or one initialized by migration 001. The SQL runs in one transaction and is intended to be applied once per database.

```sh
psql -X -v ON_ERROR_STOP=1 --dbname=eshloria -f backend/migrations/003_create_commerce_schema.sql
```

For local setup with the bundled catalog, `PGDATABASE=eshloria npm run db:setup` applies the schema if needed and seeds missing draft products. The migration preserves existing SQL catalog IDs, moves their prices to SKUs and carries forward staff memberships. Migrated and seeded SKUs start disabled with zero stock until staff record an opening count and publish the product. For the Test Mode cutover, initialize the catalog as described below. Customer authentication, storefront pricing, admin stock counts, and new payment records use PostgreSQL. Prior JSON receipts are read-only test history.

### Local customer authentication

After commerce migration 003 is applied, run `npm run db:migrate:auth -w backend` to apply [migration 004](../backend/migrations/004_create_customer_auth.sql). The backend uses `DATABASE_URL` or its existing `DB_*` connection settings. Set `AUTH_OTP_SECRET` to a persistent random server secret, `AUTH_ORIGIN` to the storefront origin, and configure SMTP using the fields in [backend/.env.example](../backend/.env.example). Only set `AUTH_TRUSTED_PROXY_IP` when the named proxy overwrites `X-Real-IP`.

Run `npm run test:auth -w backend` for an isolated database and test mail transport. Set `AUTH_TEST_DATABASE_URL` to a dedicated PostgreSQL test database to exercise requests across multiple connections.

### Razorpay Test Mode cutover

1. Confirm migrations 003–007 are applied to the database configured in `backend/.env`.
2. Run `npm run db:commerce:init -w backend`. This creates the configured local admin's manager membership, seeds uncopied catalog records, and carries over the legacy price on an untouched catalog seed. Running it again preserves PostgreSQL edits.
3. Restart the backend. In **Admin → Inventory**, enter the physical stock count and enable sales for LUMEVIA. The init command leaves new stock at zero so checkout cannot sell unconfirmed inventory.
4. Keep the Test Mode Razorpay credentials in `backend/.env`. In the Razorpay Test Mode Dashboard, register the reachable HTTPS endpoint `/api/payments/webhook` for `payment.captured` and `payment.failed`. Set `RAZORPAY_WEBHOOK_SECRET` to the same webhook signing secret and restart the backend. [Razorpay webhook setup](https://razorpay.com/docs/webhooks/setup-edit-payments/)
5. Run `npm run test:commerce -w backend` and `npm run test:auth -w backend`. Set `AUTH_TEST_DATABASE_URL` to a dedicated PostgreSQL database to test without the embedded single-connection database. Complete a new Razorpay test payment and match its receipt in `orders`, `order_lines`, `payment_orders`, `payments`, `payment_events`, and `stock_movements`. Repeat with the storefront tab closed before browser verification.

An uncertain provider order stays pending and is looked up by its receipt. The worker releases expired stock only after checking Razorpay. Captures that cannot be fulfilled are recorded for review in Admin → Orders. For an exhausted webhook event, verify the Razorpay references and the recorded error, resolve the cause, then set that event's state to `pending`, `attempt_count` to zero and `next_attempt_at` to the current time. Reprocessing is safe because capture and stock changes are idempotent.

### Razorpay Live Mode cutover

1. Use a separate production database if the existing database contains only test data. If retaining data from the existing database, stop new test sales and let the Test Mode worker resolve pending orders, stock holds, and webhook retries before switching. Reconcile physical stock against Admin → Inventory before enabling live sales.
2. From the updated checkout on the VPS, apply any missing migrations through 005, then run `npm run db:migrate:payment-mode -w backend` to apply migrations 006 and 007. Keep the storefront closed to public checkout while validating the release.
3. In the Razorpay Dashboard, verify the storefront has been approved, get the Live Mode API keys, and enable automatic capture. In Live Mode, register `https://eshloria.com/api/payments/webhook` for `payment.captured` and `payment.failed` with a separate random secret. Use the canonical storefront hostname. [Razorpay API keys](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys) · [Capture settings](https://razorpay.com/docs/payments/payments/capture-settings/) · [Webhook setup](https://razorpay.com/docs/webhooks/setup-edit-payments/)
4. Set `RAZORPAY_MODE=live`, `RAZORPAY_KEY_ID` to the Live Mode key ID, `RAZORPAY_KEY_SECRET` to its secret, and `RAZORPAY_WEBHOOK_SECRET` to the Live Mode webhook secret in the private `backend/.env`. Set `AUTH_ORIGIN` and `ORDER_EMAIL_STOREFRONT_URL` to the exact HTTPS storefront origin. Deploy the frontend build and restart the backend. Live Mode listens on `127.0.0.1` by default for the local reverse proxy.
5. Make one authorized purchase while public checkout is still closed. Confirm the Razorpay payment is captured, its webhook delivery succeeded, the order is paid in Admin, stock fell once, and the confirmation email arrived. Open public checkout after those checks pass.

If checkout needs to be paused after accepting live payments, disable sales in Admin → Inventory and keep the Live Mode backend and webhook online to reconcile pending payments. Review unsettled payments in Razorpay before changing modes or rolling back payment code.

### Order confirmation email

Run `npm run db:migrate:order-email -w backend` before restarting the updated backend. The confirmation worker uses the existing SMTP settings. Set `ORDER_EMAIL_STOREFRONT_URL` to the public HTTPS storefront origin to include a **View order** link. For guests, the link uses the original checkout browser's session, and the email includes the order summary. Test Mode confirmations are labeled as tests. Existing paid orders and historical JSON receipts do not generate email during migration.

Check `email_outbox` for delivery status and retry errors. For an exhausted job, fix the SMTP issue, then set the job back to `pending`, reset `attempt_count` to zero, and set `next_attempt_at` to the current time. A job sent just before an interrupted status update may be retried with the same Message-ID.

### Implementation sequence

1. Create `customers`, then sessions and staff tables. Apply the separate customer authentication migration and configure email delivery. Checkout collects a delivery mobile number and asks guests for a receipt email.
2. Create catalog and inventory tables. Inspect the deployed schema before migrating. Keep existing product keys internally, assign product and SKU UUIDs, and base initial stock on physical opening counts. Migrate staff membership by issuer and subject, preserving roles. Resolve old links and saved numeric cart entries through a temporary server-side compatibility path that returns UUIDs.
3. Build orders, reservations and Razorpay settlement, then invoices and email. Preserve existing receipt UUIDs if file-backed orders are imported. Reconcile provider references and totals, stage incomplete records for review, and suppress historical email or duplicate stock deductions during import. Require complete snapshots and checkout ownership for new orders.
4. Grant launch readiness after testing simultaneous last-unit checkouts, request retries, capture after the shopper closes the tab, duplicate and late webhooks, expiry after a restart and guest order isolation. Verify one invoice and email job against the accepted quote.
5. Add promotions and coupon claims, saved customer addresses, revision history, product batches, multiple warehouses, and shipment or refund workflows as those capabilities become necessary. The launch count covers the first purchase flow.

### Returning from Razorpay

On dismissal or recovery of an unfinished checkout, the owning account or guest session can request cancellation using the order public UUID. The backend checks Razorpay payments and the provider order before locking the local order and releasing reserved stock once. Only an open, unpaid order without an active payment attempt can be cancelled. Cancellation closes the local payment order. A later capture on a cancelled order goes to payment review without fulfillment or a second inventory movement. The browser keeps editable delivery fields in tab-scoped storage and requests a fresh quote and checkout attempt after cancellation.
