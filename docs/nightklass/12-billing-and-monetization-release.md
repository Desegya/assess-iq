# Billing, plans, complimentary access and promotions

Implementation: 20 December 2026. This document supersedes the implementation status in the [baseline audit](10-payment-system-audit.md) and [initial specification](11-admin-plans-and-entitlements.md). Application code and local tests are complete; no production database, deployment, provider account or live payment was changed.

## Admin workflow

Open **Admin → Plans & access** (`/admin/monetization`).

- **Free/Premium benefits:** edit the available limits and publish with an audit reason. Zero disables new use; blank means unlimited except maximum upload size, whose technical ceiling is 20 MB. Daily generation limits reset at midnight UTC; voice uses a UTC calendar month. Storage limits and course/file counts measure current capacity.
- **Prices and pass duration:** use **Operations**, where the existing owner-controlled pricing settings remain. Checkout now records the actual accepted price, days and benefits so later changes do not rewrite a purchase.
- **Complimentary access:** find a learner by exact email and grant full Premium days at no charge. Full passes stack after existing time. Owners can also give immediate, expiring feature exceptions, such as extra course capacity or a larger tutor allowance, without buying/granting a full pass. A feature exception replaces the current limit for that feature; its reason and expiry are visible and it can be ended individually.
- **Promotions:** owners create percentage or fixed-naira codes with start/end dates, eligible passes, total/per-learner use limits, and optional target emails. Empty targeting means everyone. Codes can be paused. A 100% discount activates a promotion pass without calling Paystack or collecting a payment method. No grant or offer automatically renews or charges the learner.
- **Payment recovery:** view aged pending payments, review-required purchases, queued provider events and recent refund notifications. An owner can verify a reference with Paystack and record the support reason. Verification does not issue a new charge or initiate a refund.

Owners publish plan policies, manage individual feature exceptions and create/pause promotions. Existing administrators retain the previously supported full Premium grant/revoke permission. Backend authorization is rechecked for mutations and audit records are written; frontend visibility is not the permission boundary.

## Enforced feature catalogue

| Resource | Enforcement |
| --- | --- |
| Personal courses | Current owned non-exam course count, with serialized creation |
| Exam subjects | Distinct subject workspaces; shared WAEC/JAMB subjects count once |
| Documents | Account total and files per course |
| Upload/storage | Per-file bytes and total account material bytes, reserved before storage work |
| Lessons/notes | Daily generation reservations |
| Tutor chat | Daily message reservations |
| Quizzes/flashcards | Daily generation/set reservations |
| Study plans | Daily generation/adaptation reservations |
| Timed mocks | Daily new attempts; existing attempts can resume and finish |
| Visuals | Daily new visuals; saved visuals remain readable |
| Nigerian voice | Monthly generated characters; stored replays retain their existing behaviour |

Hard provider safety ceilings, existing total AI request/cost budgets and operational pause switches still apply. “Unlimited” means no additional limit for that account capability, not unlimited provider capacity. New monetization policies do not apply to KwikEval institutional work.

The compatibility policy starts with existing course/upload/generation access intact. Owners must deliberately publish restrictions. Existing legacy visual allowlists remain effective before Free policy publication, and the visual `off` switch still pauses new generation. The normal actor-bound admin course creation operation remains an explicitly audited support action; it can create a course on a learner's behalf.

Deleting a course/file frees its current capacity but does not refund already spent generation usage. Failed material processing records still reserve storage/file capacity until removed, since the stored file may remain. Disabled/expired access prevents new work; saved lessons, files, billing history and account-data export stay accessible. Account deletion clears feature usage/exceptions and retains anonymized financial/audit records.

## Purchase and promotion guarantees

1. The learner reviews a server-recorded offer before confirming. The offer includes base price, discount, final amount, pass duration and benefits, and lasts 15 minutes before checkout starts.
2. Checkout uses the recorded reference and owner. Repeated opening requests reuse the saved provider session; a short lease prevents concurrent initialization. A timed-out initialization retains its reference for verification/recovery rather than silently creating a replacement charge.
3. Promotion reservations are serialized across buyers. Reopening the same unstarted, eligible code/plan offer reuses that reservation. Expired unstarted offers release their reservation through the eligibility query. Started checkouts keep reservations conservatively while the provider outcome is uncertain; initiated/used purchases are not recycled into extra coupon uses.
4. Code pauses stop new offers. Previously accepted offers keep their agreed price. Provider sessions already initialized can be revisited while new sales are paused; confirmations and recovery remain available.
5. Successful payment status and pass creation commit together. Per-user locking and the unique payment/pass relationship prevent duplicate fulfilment and preserve stacked days.
6. Published Premium policy changes affect future offers. Paid and complimentary passes with saved benefits retain them for their term. Individual feature exceptions apply separately and expire independently.
7. Current provider signing format and classic compatibility are supported. Invalid authentication returns HTTP 401. Authenticated event records persist before processing; failed verification events and initialized purchases are retried by a bounded background worker with database claims.
8. A verified full reversal revokes its linked pass and closes gaps in the remaining pass schedule without removing unrelated paid/granted time. Refund/dispute notifications remain visible; a partial refund or open dispute does not automatically revoke all access.

Purchase result screens distinguish financial uncertainty from current entitlement, offer verification retry, and preserve the reference through sign-in. Learner payment history exposes references and check links; account export includes payment and pass records.

## Migrations and rollout

Four additive migrations are included:

1. `202612200001_payment_recovery`: review/reversal states, duration snapshot, initialization/verification metadata and provider event inbox.
2. `202612200002_feature_entitlements`: policy versions, pass/payment benefit snapshots, feature exceptions and usage reservations.
3. `202612200003_promotions`: promotional offers, discounts and checkout quotes.
4. `202612200004_billing_event_retries`: durable event retry metadata and payment verification scheduling index.

For production deployment, pause new sales first, back up the database, apply migrations, deploy the API and frontend, verify staging/provider connectivity and only then reopen sales. Avoid a mixed rollout that allows older API instances to create purchases without snapshots. Existing legacy payment durations cannot be reconstructed from code alone: reconcile outstanding legacy purchases against their original terms before reopening sales. New purchases always save duration and benefits.

Configure `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET` and `NIGHTKLASS_URL` intentionally. An explicit HTTPS Nightklass origin is required in production when the payment key is configured. Use the correct test/live merchant mode and subscribe the webhook endpoint to the intended events. Verify AI/voice credentials, credit, feature limits and global budgets before offering paid benefits. `.env.example` documents the variables; no real credentials were committed.

Run a provider **test-mode** hosted checkout against staging, including closing the browser before callback and replaying a notification. Automated tests stub provider calls; they do not establish live delivery or credit availability. Do not blindly roll back to an old client after writing new enum values; prefer a forward fix or a separately reviewed rollback with writers paused.

## Validation

| Check | Result |
| --- | --- |
| API unit suite | 236 passed, one existing optional PowerPoint fixture skipped |
| Billing/entitlements integration | 18 passed |
| KwikEval integration/admin integration | 18 passed |
| Nightklass admin integration | 11 passed |
| Exam/security integration | 53 passed |
| Billing desktop/mobile browser suite | 22 passed |
| Updated export/deletion checks after financial export changes | Two targeted checks passed |
| API and Nightklass type checks | Passed |
| API build and Nightklass production build | Passed |
| Prisma schema validation and test-database migrations | Passed |

Integration tests use explicitly named disposable local databases and disabled/stubbed external payments. Browser tests use API fixtures and the real Next.js proxy permission boundary. They cover plan publication, full/feature-specific free grants, scheduled/targeted promotions, quoted discounts, zero-charge activation and payment recovery. No live charges/refunds were made. Billing integration is now part of the existing GitHub Actions workflow; browser billing cases are in the normal browser suite.

Commands:

```sh
npm run build --workspace=@assessiq/api
npm test --workspace=@assessiq/api
# Set DATABASE_URL explicitly to a migrated disposable kwikeval_test database.
node --test apps/api/test/billing.integration.cjs
npm run test:e2e:billing --workspace=@assessiq/nightklass
npm run type-check --workspace=@assessiq/api
npm run type-check --workspace=@assessiq/nightklass
npm run build --workspace=@assessiq/nightklass
```

The baseline defect-reproduction scripts were replaced by current acceptance tests; their original evidence remains in commit `c353c57` and the baseline report. They should not be used as a current release gate.

## Remaining operational/product scope

- Partial-refund decisions and refund initiation remain a manual merchant/support workflow. This release records events and follows verified full reversals; it does not submit refunds automatically.
- Detailed provider settlement/fee reconciliation, downloadable receipts and a formal financial retention schedule remain accounting follow-up work. The account export now supplies references and financial history.
- Feature-specific question/card batch sizes, upload-frequency allowances, separate written-feedback products, additional subscription tiers, arbitrary plan periods, and self-service tier switching are not introduced. Written marking for accepted mocks/quizzes remains part of completing that work.
- Callback throughput and provider budgets need a production-like load run at the expected paid cohort size; local concurrency checks are not a production capacity benchmark. Live merchant configuration and real image/voice/model quality/availability require staging validation.
