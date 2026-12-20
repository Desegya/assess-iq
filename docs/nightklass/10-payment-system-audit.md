# Nightklass payment system audit

Date: 20 December 2026. Application baseline: `7cb5f60`.

**Historical baseline:** implementation has since changed. See the [billing and monetization release report](12-billing-and-monetization-release.md) for delivered fixes, current tests and remaining scope. The defect reproductions below describe the audited baseline, not current release behaviour.

**Assessment: the successful-payment path has sound transaction controls, but payment recovery and operations are incomplete. I would resolve the five high-priority findings before expanding paid usage.** This is a repository and local execution audit, not certification of the deployed service or the merchant account.

Scope: pricing and checkout, Paystack client and webhook interoperability, callbacks, payment/pass persistence, concurrency and expiry, Premium feature enforcement, administrative grants and revocation, refunds and disputes, customer messages, deployment configuration, accounting/support visibility, data export, and test coverage. No application fixes, live transactions, production mutations or provider-dashboard changes were made.

The requested extension to owner-controlled monetization is specified in [Admin-controlled plans, features and limits](11-admin-plans-and-entitlements.md). It covers course/subject capacity, uploads/storage, per-feature usage, plan publishing and individual exceptions; these controls are proposed, not implemented.

## How payments currently work

Premium is a **one-off, time-limited pass**, not an automatically renewing subscription. Default settings offer a 30-day pass for ₦1,500 and a 120-day pass for ₦5,000; environment variables and owner overrides can change these values. These are repository defaults, not verified live prices.

1. An authenticated standalone student requests `POST /billing/checkout` with a plan identifier. The server selects the price, records a `PENDING` payment, and initializes Paystack.
2. The browser navigates to the provider's hosted checkout. Card credentials are not collected by Nightklass's checkout implementation.
3. A webhook or an authenticated callback verification invokes settlement. Matching successful payments become `SUCCESS` and create a linked pass in one database transaction.
4. A per-user PostgreSQL advisory lock serializes pass changes. A new pass starts after the latest unrevoked future-ending pass, or immediately if none exists.
5. Active passes increase AI allowances and, under the Premium visual access setting, allow new lesson visuals. Voice generation selects the free or Premium monthly character allowance.
6. Expiry is computed from pass timestamps on access checks. No expiry cron is required. Buying again adds time; there is no auto-renewal cancellation flow to audit.

Principal implementation: [billing service](../../apps/api/src/modules/billing/billing.service.ts), [provider client](../../apps/api/src/modules/billing/paystack.client.ts), [pass helpers](../../apps/api/src/modules/billing/premium.ts), [schema](../../packages/db/prisma/schema.prisma), [Premium screen](../../apps/nightklass/src/app/(app)/premium/page.tsx), [payment return screen](../../apps/nightklass/src/app/(app)/premium/return/page.tsx).

## Findings and priorities

“Reproduced” means a local executable test demonstrated the behaviour. “Code review” means the implementation supports the finding, but its production occurrence has not been measured. High priority means paid delivery, purchased terms, financial state or essential recovery is affected. No cryptographic primitive analysis was performed; webhook review concerned secure implementation and provider interoperability.

| ID | Priority | Finding | Evidence |
| --- | --- | --- | --- |
| NKPAY-01 | High | Current documented webhook format is rejected and still acknowledged with HTTP 200 | Provider contract + real HTTP reproduction |
| NKPAY-02 | High | Purchased pass duration is not fixed at checkout | Real database reproduction |
| NKPAY-03 | High | Refunds, disputes and reversals have no integrated financial/access lifecycle | Code review + refund/reversal reproductions |
| NKPAY-04 | High | Missed payment notifications have no durable reconciliation workflow | Code review + payment-history reproduction |
| NKPAY-05 | High | Administrator Premium grant/revoke buttons are blocked by the frontend proxy | Desktop/mobile HTTP reproduction |
| NKPAY-06 | Medium | Failure and mismatch states cannot recover through ordinary settlement | Real database reproductions |
| NKPAY-07 | Medium | Payment result messages can misstate both charges and access | Desktop/mobile reproductions |
| NKPAY-08 | Medium | Checkout retries are separate purchases with no idempotency contract | Real database reproduction |
| NKPAY-09 | Medium | Displayed prices are not bound to the checkout request | Real database reproduction |
| NKPAY-10 | Medium | Sales readiness does not account for Premium feature availability or deployment mode | Code review |
| NKPAY-11 | Medium | Purchase screen omits concrete usage limits; default capacity needs review | Code/configuration review |
| NKPAY-12 | Medium | Existing CI does not execute billing integration tests | Workflow review |
| NKPAY-13 | Medium | Webhooks share anonymous throttling; payment monitoring is insufficient | Burst reproduction + code review |
| NKPAY-14 | Low | Initialization failures leave indistinguishable pending payments | Real database reproduction |
| NKPAY-15 | Low | Customer receipt/export and financial retention documentation are incomplete | Code review |

### NKPAY-01 — Webhook contract mismatch and silent acknowledgement

**Locations:** `paystack.client.ts:97–151`, `billing.service.ts:130–131`, `billing.controller.ts:40–44`.

The client handles `x-paystack-signature` and a separate Standard Webhooks header family. The currently published Paystack contract also describes a `Paystack-Signature` header. That header is not read by this implementation. A legitimate fixture using the documented format returned HTTP 200 with `{ "ok": false }`; the payment remained `PENDING`.

The HTTP response matters: the controller uses 200 even when verification rejects the event. Paystack treats HTTP 200 as acknowledgement, so it does not receive a delivery failure to retry. The classic format remains functional in the local tests; this finding does **not** establish that every current live delivery fails. Exposure depends on the merchant's configured delivery/signing mode. [Paystack webhook contract](https://paystack.com/docs/payments/webhooks/).

**Repair:** implement the documented contract explicitly, preserve raw-body handling, return a non-success status for rejected authentication, and cover actual provider fixtures through the HTTP route. Check the merchant's active signing mode and delivery history before rotating configuration. Retain only intentionally supported compatibility formats.

**Acceptance:** valid configured deliveries settle; rejected deliveries do not grant access and return a rejection status; provider retries and key rotation work; no received payment is silently discarded as a successful delivery.

### NKPAY-02 — Checkout does not preserve the purchased duration

**Locations:** `billing.service.ts:48–49, 98, 186`; `schema.prisma:1373`.

The payment stores the plan and price, but not the number of days purchased. Settlement reads the latest plan duration. Reproduction: initialize a monthly purchase while the setting is 30 days, change the setting to seven days, then confirm payment. The resulting pass lasts seven days. Increasing the setting would likewise grant unpurchased extra time.

**Repair:** snapshot duration and a product/terms version on the payment when checkout is created, and fulfil from that snapshot. Preserve snapshots for audit and support.

**Acceptance:** a checkout offered as 30 days still grants exactly 30 days after any subsequent settings changes, callback delay or retry.

### NKPAY-03 — Refunds and reversals do not update financial state or related access

**Locations:** `billing.service.ts:144, 171, 200–203`; `schema.prisma:1362–1366`; `AdminUserDetail.tsx:175–179`.

The webhook processes only `charge.success`. Refund and dispute events are acknowledged without state changes. Settlement returns immediately for any payment already marked `SUCCESS`, even if a later verified result is `reversed`. Both behaviours were reproduced; Premium remained active.

There are no refund/dispute records, refunded amount, provider refund identifier, refund status or payment-specific access adjustment. The admin interface explicitly expects refunds to be handled in Paystack. That manual provider action is possible, but Nightklass has no integrated follow-through. Its current revoke action ends **every** current/future pass, including unrelated purchases or grants, so it is too broad for a selective refund workflow.

Paystack documents partial/full refunds and refund/dispute notifications, and describes `reversed` as potentially reflecting a refund or chargeback. [Refund lifecycle](https://paystack.com/docs/payments/refunds/), [transaction statuses](https://paystack.com/docs/payments/verify-payments/), [event types](https://paystack.com/docs/payments/webhooks/).

**Repair:** record refund/dispute events and decisions, support provider references and amounts, define partial-refund and access rules, and adjust only the relevant purchased entitlement. An opened dispute should trigger a defined review policy rather than an automatic assumption that funds have been lost. Recompute stacked schedules without deleting financial history.

**Acceptance:** full and partial refunds, failed refunds, resolved disputes, and post-success reversals produce accurate financial records and intentional access outcomes; unrelated paid days survive.

### NKPAY-04 — No durable recovery for missed confirmations

**Locations:** `billing.service.ts:65–75, 111–115`; `premium/return/page.tsx:26–37`; billing module has no reconciliation worker.

Only a received webhook or an explicit request for a particular payment reference triggers verification. Opening Premium/payment history does not verify pending records. In the reproduction, Paystack's stub reported success, but history still returned `PENDING` and no Premium until the specific confirmation endpoint was called.

There is no scheduled reconciliation, durable webhook inbox, verification retry state, or admin “verify this payment” action. The return screen polls up to five times, stops on the first error, and offers no verification retry button. If the callback is never visited and webhook delivery is lost, the payment can remain unresolved indefinitely. Provider webhook retries are bounded. [Delivery retries](https://paystack.com/docs/payments/webhooks/).

**Repair:** add bounded background reconciliation with backoff, leases and last-verified/provider-state fields, a durable event/review record, and a support verification action. Give learners a safe “check payment again” path using the existing reference. Preserve the reference through sign-in: `/premium` is absent from the middleware's protected prefixes, and the client auth guard redirects to `/login` without the payment query string when the session is gone.

**Acceptance:** pay, close the browser, miss webhook delivery, restart the API, and recover the purchase without requiring another charge or database intervention.

### NKPAY-05 — Admin Premium controls cannot reach the backend

**Locations:** `apps/nightklass/src/app/api/admin/[...path]/route.ts:5–6`; `AdminUserDetail.tsx:163–179`; `admin.controller.ts:53–60`.

The UI sends `users/:id/premium`, but the frontend proxy's route allowlist includes only `status`, `admin-access` and `courses` under a user. A request to the actual Next.js Premium proxy returned 404 on desktop and mobile checks. A neighbouring status action reached authentication and returned 401, confirming the Premium rejection happens at routing. Existing direct-API integration tests pass because they bypass this proxy.

**Repair:** add the exact Premium action to the allowlist and exercise authenticated grants and revocations through the browser/BFF, including reason, permissions and audit records.

**Acceptance:** authorized administrators can grant and revoke from the visible controls; non-admin and cross-origin mutations remain rejected.

### NKPAY-06 — Failure/mismatch decisions are irreversible through normal settlement

**Locations:** `billing.service.ts:114, 171, 180–183, 200–203`.

Any `FAILED` record is skipped by both confirmation verification and settlement. Reproductions showed an earlier failed result, or an amount mismatch, prevented a later matching success from granting a pass. The later notification was acknowledged. This demonstrates an inability to handle corrections/reconciliation; it does not assert that Paystack routinely changes a terminal failure into success.

**Repair:** distinguish confirmed terminal failure from review-required discrepancies. Allow controlled, freshly verified corrections with an audit trail. Keep success fulfilment idempotent and never let stale negative results overwrite a fulfilled transaction.

**Acceptance:** out-of-order and corrected provider results reach a deliberate outcome rather than being silently ignored.

### NKPAY-07 — Result messages overstate what is known

**Locations:** `premium/return/page.tsx:48–64`.

Two browser reproductions confirmed:

- An amount mismatch caused by a successful charge is shown with “You have not been charged for Premium” and a “Try again” link. The application has not established that money was not taken, which can prompt a duplicate payment.
- A historical successful transaction is shown as “You have Premium” even when the API returns `premium: false` after expiry or revocation.

Transient provider failures also terminate the return flow without a user retry control; subsequent polling does not resume on its own. React development double mounting was accounted for in the test.

**Repair:** present payment outcome, fulfilment outcome and current access separately. Use an investigation/support message for uncertain or mismatched charges, and offer verification before another checkout.

**Acceptance:** paid-but-unfulfilled, pending, failed, expired and revoked cases never misrepresent charges or active access.

### NKPAY-08 — Checkout has no request idempotency

**Locations:** `billing.service.ts:95–107`; `premium/page.tsx:50–55`.

Every checkout call creates a new reference. Two repeated requests created two payable purchases, and settling both created two stacked passes. This is distinct from duplicate webhook handling, which works. The current button disables during one in-page request, but cannot deduplicate network retries, reloads or separate tabs. No money is charged by the checkout endpoint itself; duplicate charges require both purchases to be paid.

**Repair:** accept a user-scoped idempotency key for a purchase attempt, persist the initialized provider session, and safely resume that attempt after uncertain responses. A deliberate second purchase must still be possible.

**Acceptance:** retrying the same purchase returns the original attempt; a deliberately new purchase gets a new reference.

### NKPAY-09 — Displayed price can change at checkout

**Locations:** `premium/page.tsx:42, 54`; `billing.service.ts:93–98`.

The frontend displays a fetched price but sends only the plan identifier when buying. A reproduction loaded ₦1,500 plans and changed the setting before checkout; the initialized provider amount was ₦2,500. The provider page can show that new amount, but the Nightklass “Pay ₦1,500” action no longer matches its resulting purchase.

**Repair:** use a server-issued quote/version or compare the accepted amount/version and request renewed confirmation when it has changed. Always derive the actual charge server-side.

**Acceptance:** changing price or duration after the purchase screen loads produces the accepted terms or an explicit revised offer, never a silent change.

### NKPAY-10 — Payments enabled does not mean the paid features are ready

**Locations:** `billing.service.ts:40`; `environment.ts:42–47`; `lesson-visuals.service.ts:27–35`; `yarngpt.client.ts:46–54`; `.env.example:19–24`.

`paymentsEnabled` checks only whether any provider secret is nonempty and sales are unpaused. It does not validate live/test mode, callback origin, paid feature configuration, feature kill switches, AI credit, or voice availability. The callback can fall back to localhost without payment-specific production validation. The example environment still sets visuals to `all`, despite the runtime default being `premium`, and omits payment/voice setup variables.

This is a readiness/configuration gap, not evidence that live credentials are wrong. Brief provider outages need not automatically disable sales, but sustained absence of a core advertised benefit needs an explicit operating policy.

**Repair:** document and validate payment deployment settings, expose an owner readiness checklist/status, intentionally choose visual access, and tie prolonged feature unavailability to sales messaging and an operational decision.

**Acceptance:** production setup cannot silently use a development callback, and operators know which paid capabilities are actually configured and available.

### NKPAY-11 — Concrete limits and capacity do not reach the purchase decision

**Locations:** `premium/page.tsx:27–32`; `terms/page.tsx:88–91`; `runtime-settings.ts:9–12, 24–25, 43–45`; `ai-quota.service.ts:86–105`; `lesson-audio.service.ts:155–161`.

The purchase page promises voice, more AI and pictures without displaying actual allowances or remaining usage. Terms mention fair use but do not quantify it. Repository defaults give Premium 15,000 generated voice characters per UTC calendar month, against a shared 60,000-character monthly ceiling: four full Premium-sized allowances exhaust that shared pool before free usage. Cached replays do not require new generation; those figures are not an exact listening-minutes guarantee.

AI defaults permit up to $2 per Premium learner per rolling 24 hours versus a shared $25 ceiling. Thirteen learners approaching the individual cap exceed the global cap. At full individual usage, a 30-day pass could allow roughly $60 of model cost before global limits; this is a budget ceiling, not measured consumption or a profit calculation. Sustainable pricing needs actual usage, provider fees and a chosen exchange-rate assumption.

**Repair:** show concrete current limits and reset rules before purchase, display remaining allowance, explain shared availability constraints, and size product capacity from observed usage and margin targets. Review the global voice reservation separately: its transaction locks per user, not globally, so the global read/check is not serialized across different learners; overshoot under concurrency is a code-review risk, not reproduced here.

**Acceptance:** learners understand the paid allowance, and representative multi-user load meets the intended service level and cost envelope.

### NKPAY-12 — Payment integration coverage is not in the existing CI gate

**Locations:** `.github/workflows/nightklass-exams.yml:42–55`; `apps/api/package.json`.

The workflow runs unit, exam and admin integrations, but not `test:billing:integration`. Its main database name also differs from the billing suite's explicit `kwikeval_test` safety guard. The pre-existing billing unit file covers signatures, not billing service transitions or browser behaviour. This explains how direct-API tests can coexist with broken admin browser routing.

**Repair:** provision an isolated billing test database in CI; run billing integrations; add corrected acceptance tests for the audited transitions and browser flows.

The newly added audit reproductions intentionally assert current defects. They are evidence, not a readiness gate; invert/replace those assertions during remediation. The audit browser file uses `.audit.ts` and an explicit config so it is outside the default `*.spec.ts` browser suite.

### NKPAY-13 — Webhook throughput and payment observability need their own treatment

**Locations:** `auth/throttle.ts:17–20`; `billing.controller.ts:40–44`; `operations.controller.ts:45–71`; `billing.service.ts:168, 177, 195`.

The payment webhook inherits the anonymous per-IP request limits. A burst of 25 legitimate duplicate deliveries from one local address produced both 200 and 429 responses. Production occurrence depends on delivery rate and proxy configuration, but payment callbacks should not compete blindly with an ordinary anonymous browser budget. With no reconciliation, recovery depends heavily on later delivery attempts.

Existing operations summaries do not expose aged pending payments, received-but-unfulfilled transactions, verification failures, mismatches, refunds, disputed amounts or webhook lag. There is no persisted provider-event history. The `premium_purchased` log is outside the transaction and may be emitted after a competing settlement won the claim, so it is not a reliable count of purchases.

**Repair:** give webhooks suitable dedicated ingress controls, preserve provider authentication, add durable event/outcome metrics, and alert on financial invariants. Log a purchase only when this invocation actually creates its pass.

**Acceptance:** expected callback bursts fulfil within the service target, and support can identify/recover an unfulfilled paid purchase from application tooling.

### NKPAY-14 — Initialization failures accumulate generic pending rows

**Locations:** `billing.service.ts:98–106`; `paystack.client.ts:33–49`.

A simulated initialization timeout left a `PENDING` record; retry created another. With the provider key absent, a direct checkout request still inserted a row before the provider client rejected it. The payment does not store initialization state, provider session URL, last attempt, or an initialization error. Recording an attempt before contacting the provider is appropriate, but this model cannot distinguish “never initialized” from “waiting for payment.”

**Repair:** model initialization progress and uncertain provider outcomes, persist resumption information, check readiness before creating known-unserviceable attempts, and reconcile ambiguous ones instead of indiscriminately deleting them.

### NKPAY-15 — Receipts, export and financial retention are incomplete

**Locations:** `premium/page.tsx:125–139`; `billing.service.ts:71–72`; `account-data.service.ts:43–75, 125–132`; `privacy/page.tsx`.

Learner history is limited to 20 entries with no pagination, does not display payment references, and has no receipt/export action. Refund support asks the learner for that reference. Account export omits both payments and passes. Account deletion preserves the user tombstone, payment/pass links and financial records, but the privacy page does not explain payment-specific retention or Paystack processing. No accounting reconciliation export, provider fee/net-settlement record, or financial retention schedule was found in this implementation.

**Repair:** expose references and receipts/history, include appropriate financial records in account export, document retained fields and duration, and provide a support/accounting export or documented dashboard reconciliation process. Have the final retention and refund wording reviewed separately; this audit makes no legal compliance determination.

## Controls that worked in local verification

- Server-selected amounts and plan DTO validation; unsupported plan and extra client amount rejected. Institutional and non-student purchases rejected.
- Payment owner check: another learner's reference returned 404.
- Configured classic webhook handling, including the HTTP raw-body path. Missing/invalid signatures did not create passes in the existing baseline tests.
- Amount/currency checks and the requested-amount fee case in the baseline suite.
- Concurrent callback plus duplicate webhook deliveries created one pass.
- Concurrent distinct purchases stacked with exact end/start continuity.
- Payment status and pass changes share a transaction. An invalid provider date rolled the status back to pending, and a valid retry recovered. This is not a crash-injection test at every possible transaction point.
- Future, expired and revoked passes did not satisfy active entitlement checks.
- A paid purchase increased the actual AI quota reservation allowance; revocation removed that allowance. This exercised real database quota logic with controlled settings and no model call.
- Sales pause rejected new checkout while allowing an existing purchase to settle.
- Direct-API admin grant/revoke and audit records passed. Browser routing remains defective as described above.
- The ordinary checkout button disabled while its request was pending and redirected to the supplied checkout URL in desktop/mobile fixtures.

## Validation record and reproducibility

The local database was the explicitly guarded disposable `kwikeval_test` database on local PostgreSQL. No pending schema migrations were present among 35 repository migrations. Test accounts/payment records were added there. Audit settings overrides were restored by the new suite. All provider network methods were stubbed except the intentional missing-key check, which fails before network access. No real charges or refunds were attempted.

| Check | Result |
| --- | --- |
| API build | Passed |
| Selected billing, voice and visual unit tests | 17/17 passed across three files |
| Existing billing HTTP/PostgreSQL suite | 6/6 passed |
| New audit HTTP/PostgreSQL reproductions and controls | 19/19 passed |
| New browser audit | 10/10 passed: five cases on desktop and mobile emulation |
| Nightklass TypeScript check | Passed |

Commands, from the repository root:

```sh
npm run build --workspace=@assessiq/api
npm test --workspace=@assessiq/api -- src/modules/billing/paystack.client.spec.ts src/modules/learning/lesson-audio.spec.ts src/modules/learning/lesson-visuals.spec.ts
# DATABASE_URL must explicitly point to the disposable local kwikeval_test database.
node --test --test-concurrency=1 apps/api/test/billing.integration.cjs apps/api/test/billing-audit.integration.cjs
npm exec --workspace=@assessiq/nightklass -- playwright test --config=playwright.billing-audit.config.ts
npm run type-check --workspace=@assessiq/nightklass
```

The database audit file refuses other database names. Run it serially with other suites: its controlled settings tests share the test database. The browser audit uses a local Next.js development server and API fixtures, plus the real frontend admin proxy rejection path. It does not verify a live hosted checkout, Safari, physical mobile devices or a production frontend build. Initial browser runs exposed audit-selector/Strict Mode assumptions; those were corrected in the audit harness, not application code.

## Repair order and completion criteria

1. **Restore dependable payment delivery and support:** NKPAY-01, 04, 05 and 13. Verify a configured provider event through the real deployed endpoint, make rejections observable, add reconciliation, and make admin support controls usable.
2. **Preserve purchased terms and model money movement:** NKPAY-02, 03 and 06. Add immutable purchase snapshots and reviewed financial/access transitions with migration/backfill rules.
3. **Make checkout and result handling trustworthy:** NKPAY-07, 08, 09 and 14. Add quote acceptance, retry idempotency, accurate messages and resumption.
4. **Make the paid offering operationally sustainable:** NKPAY-10, 11, 12 and 15. Align advertised benefits/limits, capacity, deployment validation, documentation and CI.

Before broader paid rollout, demonstrate: successful card and transfer purchases; browser closed before callback; delayed or missed webhook; API restart during delivery; duplicate/out-of-order events; provider timeout; changed prices/durations; stacked purchases; expired/revoked access; full/partial refund; dispute resolution; support recovery; and premium features unavailable while checkout is available. Reconciliation must leave every received purchase either fulfilled or visibly under review/refunded, without duplicate value delivery.

## Still requires deployed/provider evidence

This audit did not access live credentials, the Paystack merchant dashboard, settlement exports, production payment rows or deployment settings. It therefore cannot establish whether any real learner has been overcharged, under-fulfilled, refunded incorrectly or left pending.

Follow-up evidence needed: active test/live mode; actual frontend callback and webhook URLs; subscribed event types and signing mode; recent delivery errors/retries; pending-payment age and mismatches; provider-success-to-pass reconciliation; refund/dispute records; actual fees and settled revenue; provider credit availability; configured feature limits; backup/restore behaviour for payments; and a provider test-mode end-to-end transaction on staging. Any live-money test should be separately scoped and authorized.
