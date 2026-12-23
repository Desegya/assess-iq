# Admin-controlled plans, features and limits

Status: proposed implementation specification, extending the payment audit. No new restrictions or prices have been enabled. Based on repository review on 20 December 2026.

Implementation update: the shared entitlement framework, admin plan editing, free grants and promotions have been delivered. See the [release report](12-billing-and-monetization-release.md) for the supported catalogue, validation and remaining scope. The initial specification below remains the broader design reference.

## Product requirement

Nightklass owners should be able to decide, from administration, which features are free or paid and what each plan includes. Administrators need to inspect one learner's actual access, usage, expiry and exceptions. Once a feature is integrated with this system, changing its plan allocation or allowance should not require editing code or redeploying.

This requires a shared entitlement system, not just more checkout settings. A feature must be checked on the server wherever it is used. New capabilities still require an implementation and integration; an admin toggle cannot create a feature that does not exist.

Courses/subjects and uploaded materials are distinct resources. A course workspace can contain many uploaded PDFs, slides or notes. Configure their limits separately.

## Current implementation

| Area | What exists | Missing control |
| --- | --- | --- |
| Purchase | Owner settings for two pass prices/durations and pausing sales | Versioned plan benefits and immutable purchase terms |
| AI | Shared free/Premium daily request and cost ceilings | Separate learner-facing allowances for lessons, tutor messages, quizzes and other generation |
| Voice | Free/Premium monthly character allowances; provider pause | Unified feature/plan policy and clear customer quota display |
| Visuals | Premium/all/allowlist/off access setting | Consistent policy model and generation allowance |
| Personal courses | Standalone course creation | Plan-based course capacity |
| Materials | 20 MB upload limit in controller and service | Per-plan upload size, document count, upload frequency and total storage limits |
| Exam subjects | Subject workspaces provisioned by exam goal setup | Explicit subject entitlement policy shared across creation paths |
| Mocks | Exam cohort access and maintenance pause | Commercial access policy and mock-attempt allowances |
| Admin exceptions | Time-limited Premium grant/revoke API | Feature-specific, expiring exceptions; reliable browser route; access explanation |

Evidence: `operations/runtime-settings.ts`, `courses/courses.service.ts`, `documents/documents.controller.ts`, `documents/documents.service.ts`, `exam-preparation/exam-preparation.service.ts`, `ai/ai-quota.service.ts`, `learning/lesson-audio.service.ts`, `learning/lesson-visuals.service.ts`. The admin grant/revoke browser defect is NKPAY-05 in the [payment audit](10-payment-system-audit.md).

## Configurable capability catalogue

The values below describe configurable dimensions, not chosen commercial limits. Start with Free and Premium. Monthly and semester passes can purchase different durations of the same Premium benefits; separate tiers can be added when needed.

| Capability | Owner can configure | How to measure |
| --- | --- | --- |
| Personal courses | Maximum active course workspaces | Current count; archival/deletion policy explicit |
| Exam subjects | Available subject count or subject bundle | Distinct subject workspaces; WAEC/JAMB reuse counted once |
| Uploaded materials | Files per course and per account | Current stored document count |
| Upload size | Largest permitted file | Bytes; bounded by a server-wide technical maximum |
| Storage | Total stored material capacity | Account-owned bytes, including reserved uploads |
| Upload frequency | Uploads allowed in a period | Explicit daily/monthly attempt or successful-upload policy |
| Generated lessons/notes | Access and generation allowance | Successful generation/reservation ledger, including regeneration policy |
| Tutor chat | Access and message allowance | Learner requests per defined period |
| Quizzes | Generation allowance and maximum requested size | Generations plus bounded question count |
| Flashcards | Generation allowance and maximum batch size | Generations plus bounded card count |
| Study plans | Creation/adaptation access and allowance | Defined plan-generation actions |
| Lesson visuals | Access and generation allowance | New generated visuals; cached reads remain readable |
| Nigerian voice | Access and generation allowance | Generated characters; replay policy explicit |
| Reviewed exam practice | Access and practice allowance | Defined practice starts; saved results stay readable |
| Timed mocks | Access and attempt allowance | Successfully started attempts; resume does not count twice |
| Written-answer feedback | Access and marking allowance | Submitted/accepted grading work; retry does not consume another unit |
| Downloadable study packs | Access if/when implemented | New export generation, with resource authorization |

**Course limit (2026-12-23).** Until an owner publishes a Free plan, free learners can add 3 personal courses and Premium is unlimited (`FREE_COURSES` in `entitlements.service.ts`). A published plan always wins, so a Free plan published earlier with a blank course limit stays unlimited until it is changed in admin. Courses beyond the limit are never removed; the learner just cannot add another. WAEC/JAMB subjects have their own limit.

Account deletion, personal-data export, access to billing history and payment support are account functions, not paid capabilities. Existing saved learning content should remain readable after downgrade under the initial proposed policy.

## Admin experience

1. **Plans and pricing:** edit name, price, duration, sale status and description. Define features and limits using labelled controls. Distinguish disabled, limited and unlimited explicitly; do not overload zero to mean both disabled and unlimited.
2. **Draft and publish:** preview the Free/Premium comparison and customer-facing terms, see affected accounts, then publish a version. Record actor, reason, old/new values and effective date. Publish the configuration atomically so learners never receive half a plan update.
3. **Individual access:** show the learner's plan, paid expiry, effective feature access, used/remaining allowance, next reset and why each rule applies. Grant a scholarship, temporary feature access or extra capacity with a reason and expiry. Allow targeted removal of an exception without ending unrelated paid passes.
4. **Usage and operations:** show usage by feature and plan, near-limit accounts, rejected requests, provider cost, global capacity and unfulfilled purchases. Keep provider emergencies separate from normal product limits.

Owners should publish prices, change monetization and assign publishing privileges. Support administrators can inspect access and apply only explicitly delegated exceptions. Every change must be authorized again on the server; hiding a button is insufficient.

## Required backend design

- **Stable capability identifiers:** application-owned catalogue for supported features, their units and allowed reset policies. Administrators choose values; they do not supply executable logic or arbitrary routes.
- **Versioned plan definitions:** immutable published versions containing price, duration and benefits. Checkout references and snapshots the accepted version. This addresses the payment audit's missing-duration snapshot and stale-price offer problems.
- **Entitlement resolution:** load the accepted plan version for the currently active pass and apply intentional account exceptions and safety restrictions. Define overlapping exceptions deterministically. An explicit deny should not be accidentally removed by a broader grant. Do not let optional client parameters select a higher plan.
- **Usage reservations:** atomically check and reserve usage before expensive work, commit completed consumption, and release definite failures. Unknown provider outcomes need reconciliation rather than automatic refund of their cost reservation. Persist request/job idempotency to prevent duplicate consumption on retries.
- **Capacity accounting:** serialize or atomically reserve course slots, document slots and storage bytes. Two concurrent requests must not both take the last available slot. Keep ownership and institutional authorization checks independent of plan entitlement.
- **Customer access endpoint:** return feature availability, limit, used, remaining, reset time and reason. Use the same resolved policy for API enforcement, UI controls and plan comparison. Do not expose internal provider keys or cost accounting as product terminology.
- **Structured limit errors:** return a stable feature/reason code and accurate next step: wait for reset, free capacity, upgrade, or contact support. An upstream outage must not be presented as a reason to pay.

Plan overrides must not let an account bypass global provider safety ceilings. Those ceilings can block an otherwise allowed operation, and should surface as temporary capacity/availability rather than personal quota exhaustion.

## Counting and lifecycle rules to settle explicitly

- **Current capacity versus periodic consumption:** a course slot is occupied while the workspace counts toward capacity; lesson generation is consumed during a time window. Deleting a course can free a course slot without restoring previously spent AI usage.
- **Calendar versus rolling windows:** publish the reset policy for every allowance. Current AI limits use a rolling 24 hours; voice uses a UTC calendar month. If paid periods use different rules, migrate and disclose them deliberately.
- **Upgrades and repeat purchases:** specify whether upgrading increases the existing ceiling or starts a new allowance. Buying another pass must not silently reset the same-period usage unless that is the purchased product.
- **Benefit changes:** publish new versions for future purchases. Existing paid passes retain their accepted benefits for their term; emergency restrictions remain possible with an explicit service policy. Stacked passes retain their own purchased versions and activate in order.
- **Expiry/downgrade:** retain existing data. If a learner exceeds the Free course/storage capacity, block additional creation or uploads while allowing reading, download and removal. Display usage and the reason for the restriction.
- **Refunds:** change the entitlement linked to the refunded purchase under the financial policy, preserving unrelated grants and paid passes. Partial refunds require an explicit policy rather than a guessed proportional access change.
- **Admin exceptions:** make expiry, precedence, revocation and whether capacity increases are additive or replacing explicit. An account exception should not silently rewrite the purchased plan.
- **Exam setup:** normal course creation is not the only path. Exam-goal setup directly provisions subject courses and shares them across WAEC/JAMB. Apply the intended subject policy there; do not break required subject selection by accidentally treating every subject as an unrelated tertiary course purchase.
- **Other creation paths:** cover batch creation, generated outlines, unassigned uploads and administrative creation. Any authorized admin bypass must be intentional and audited.
- **Running work:** allow an already-started mock to finish and already-accepted grading to complete when a plan expires. Recheck access before starting new expensive work.

## Implementation order

1. Fix the payment delivery/reconciliation and immutable purchase issues identified in the audit; agree on the initial capability catalogue and Free/Premium policy without inventing new live limits.
2. Implement plan versions, effective entitlement resolution, usage reservations and the customer access response. Seed a compatibility policy preserving existing access until an owner intentionally publishes restrictions.
3. Add owner plan editing, version preview/publishing and individual access inspection/expiring overrides.
4. Integrate course capacity and material upload/storage enforcement across all creation paths. Then migrate AI, voice and visuals onto the shared framework and add feature-specific generation/mocks limits.
5. Render purchase benefits and limit messages from published policy. Test financial/entitlement lifecycle and release in staging before enabling commercial restrictions.

## Acceptance checks

- An owner changes Free/Premium course capacity through the UI; APIs enforce the published limits without redeploying.
- Concurrent requests cannot exceed the final course slot, upload slot, storage reservation or generation allowance.
- A learner cannot bypass a limit using a direct API request, alternate creation path, forged plan identifier or retried job.
- An existing paid pass retains its purchased duration and benefits after new plan publication.
- Expiry removes permission to create additional paid work while preserving saved material and running exam completion.
- A temporary learner exception applies only to the intended feature/account, expires reliably, and has an audit record.
- Refund, revocation, repeated purchase and queued-pass activation produce the correct feature access and usage treatment.
- The purchase screen, learner usage display and API limit responses agree with the same effective policy.
- KwikEval institutional features are unaffected by Nightklass commercial settings.

This specification expands the audit scope. It does not implement the entitlement framework or select the actual free/paid limits.
