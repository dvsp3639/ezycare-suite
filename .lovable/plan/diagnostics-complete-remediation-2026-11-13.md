# Diagnostics complete remediation

## Scope and evidence
Resume implementation after the independent read-only audit. Address **DQA-01 through DQA-22**, not only DQA-19. Keep the existing screens, branding, catalog, patient history and financial ledgers.

The newest upload ends mid-item at “21. Qualitative res”. Use the complete audit and the earlier full laboratory brief to cover the remaining known acceptance requirements; do not invent missing document text.

Baseline readiness is **3/10**. Existing data include 242 shared tests, 88 orders and 91 result rows. The audit found two completed orders without files/results and one retained active IPD charge tied to a cancelled order. Preserve these records for authorized review, not automatic correction.

## 1. Clinical safety and report identity
- Remove inferred critical/borderline percentages and permissive numeric parsing. Support Normal, Low, High, Critical, Not Applicable and Unclassified; criticality requires an explicitly approved configuration.
- Resolve configured ranges by patient age/sex and applicable method/specimen; reject ambiguity. Preserve legacy free-text age values and require reviewed structured replacements rather than guessing.
- Remove default NABL, fabricated digital signatures, default pathologist identities and unsupported QR verification claims. Print only recorded preparation, verification and release evidence.
- Add focused regression tests for qualitative values, invalid numbers, missing/ambiguous ranges and unapproved thresholds.

## 2. Catalog readiness and authorized configuration
- Preserve all shared and hospital-specific entries and flag incomplete metadata for review.
- Add explicit tariff readiness and Free Test settings; zero alone is not approved free pricing. Provide configuration controls using the existing catalog editor.
- Support reviewed structured age bounds, approved specimen/TAT metadata and qualitative parameters without mandatory numeric units.
- Make catalog/parameter updates transactional, surface all catalog read errors and retire used tests without deleting clinical configuration history.

## 3. Orders and specimens
- Use one authorized, transactional, idempotent multi-test ordering function for OPD, IPD, Day Care and walk-in flows. Derive patient/hospital identity from authorized encounters and validate registered walk-in identity.
- Retain retry keys across uncertain failures; confirm persistence before success messages and display unsent/failed orders accurately in consultation.
- Allocate discounts exactly and keep order creation separate from payment confirmation.
- Add specimen history/linkage only where existing schema cannot represent sharing, multiple specimens or recollection. Preserve existing sample identifiers; never infer specimen from category.
- Record acceptance separately from physical collection, collection failures/rejection/recollection with reasons, identities, locations and predecessor specimens.

## 4. Processing, results and authorization
- Enforce expected-current-state transitions and authorization under row locks at the database level; stale requests cannot restart cancelled orders.
- Replace destructive result replacement with atomic versioned drafts. Preserve original rows, range snapshots, entry actors/times and corrections.
- Separate draft save, submission for verification, verification and release. Require designated verifier capabilities rather than assuming every doctor/admin is a pathologist.
- Make verified/released versions immutable; amendments require reason, authorized actor and retained predecessor versions.
- Apply operation-specific hospital-scoped policies and secure file reads/uploads; prevent unauthorized replacement/deletion and pre-release clinical delivery. Do not fabricate verification for legacy completed reports.
- Add approved critical-policy configuration, designated recipients, alert attempts, explicit acknowledgement and policy-driven escalation; notifications are never automatic acknowledgement.

## 5. Financial integrity and integrations
- Reuse existing ledgers and stable source IDs; no independent diagnostics financial ledger.
- Keep collection/payment separate and audited, retry-safe and confirmed. Never mark walk-in orders Paid solely on creation.
- Resolve Day Care financial ownership from existing integrations and make linked order/case creation transactional. Ensure independently collected diagnostics revenue is included exactly once.
- Reconcile IPD external lab settlements, cancellation/refund history, discharged-with-due accounts and revenue recognition. Investigate historical cancelled charges before proposing changes.
- Replace destructive IPD/Day Care lab removals with reasoned cancellation/correction; preserve associated samples, results and financial history.

## 6. Existing screens and reliable queries
- Add necessary actions and reasons to existing queues/dialogs without rebuilding the module.
- Use backend totals and pagination; distinguish overall hospital counts from filtered results and count Reports Ready only after authorized release.
- Keep polling/focus refresh, per-order pending guards, visible recoverable errors and confirmed mutation results without resetting drafts.
- Fix compact tab navigation and verify desktop/mobile screens and report viewers.

## Technical approach
- Additive migrations, explicit grants, hospital isolation, capability checks, immutable audit records, transactions, locks and persisted request keys.
- Reuse `lab_orders`, `lab_results`, catalog, notification, encounter and billing infrastructure. Add only missing specimen/version/audit/policy structures.
- Update every sibling creation/view/cancellation/payment path before enabling safeguards so existing modules remain compatible.
- Stage and test migrations in isolation before applying to the shared backend. Keep legacy records intact and document forward-repair/rollback compatibility; a database restore is not a harmless rollback.

## Verification and delivery
- Isolated synthetic tests: full order → acceptance → collection → processing → draft → verification → release → authorized access → billing reconciliation.
- Test all four sources, retry/partial-failure behavior, exact discounts, wrong patient/hospital, shared/multiple specimens, recollection, immutable amendments, configured critical acknowledgement, direct role/API/file denial and concurrent operations.
- Verify PDF identity and every generated page, query counts/pagination, two-session convergence and affected clinical/financial integrations.
- Report actual tests, changed files/functions/policies, catalog gaps, financial reconciliation, outstanding issues and deployment/rollback instructions.

## Deployment gates
Backup inventory and an isolated hosted staging environment have **not been verified**. Safe local synthetic testing can proceed; live patient transactions and unverified production rollout cannot substitute for staging evidence.

Hospital-approved specimen metadata, tariffs/free-test approvals, reference ranges, critical thresholds, designated verifiers and escalation policy must be configured by the clinical authority, never invented.

Final status will be **READY FOR PRODUCTION**, **READY FOR HOSPITAL ACCEPTANCE TESTING**, or **NOT READY FOR DEPLOYMENT**, based strictly on completed evidence. Missing hosted acceptance, backup restoration or clinical configuration remains explicitly blocked.