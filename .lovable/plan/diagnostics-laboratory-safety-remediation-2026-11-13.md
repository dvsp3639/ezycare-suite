# Diagnostics & Laboratory safety remediation

## Scope
Improve the existing Diagnostics module in controlled stages. Preserve its screens, branding, navigation, catalog entries, patient history and existing financial ledgers. Do not alter historical records automatically or invent clinical ranges, thresholds, prices or laboratory instructions.

## Confirmed initial issues
- Saving results currently deletes previous result rows in separate requests, then marks the report completed without separate verification or release.
- Hospital-level policies allow any hospital-linked user to modify orders and results; report storage access is not gated by verification/release.
- Collection/payment actions can complete only partially; some failures lack clear recovery messages.
- Walk-in multi-test creation is sequential and can leave partial orders or duplicate retries.
- IPD and Day Care removal paths delete lab orders; Day Care order/case-item creation is not transactional.
- Result entry selects the first reference range rather than resolving configured patient-context applicability.
- Existing uniqueness indexes and specimen IDs provide useful foundations, but do not establish the complete requested safety lifecycle.

## Implementation stages
1. **Baseline and safe testing:** audit deployed functions, constraints, catalog and encounter links; establish isolated synthetic test fixtures and a baseline readiness assessment. Confirm staging/backup availability; do not use real patient mutations as tests.
2. **Order and specimen integrity:** transactional, retry-safe ordering using existing lab orders; validate encounter/patient/hospital context; implement specimen sharing/separation, collection exceptions and actor-attributed history. Preserve cancellations rather than deleting orders.
3. **Results and authorization:** atomic draft saves, processing transitions, separate entry/verification/release capabilities, append-only amendments and explicitly configured critical-result alerts with real acknowledgement. Preserve legacy reports without falsely marking them verified.
4. **Reports and finances:** gate files and structured results by authorized role and release state; retain existing report generation and encounter viewers. Reconcile existing IPD, OPD, Day Care and walk-in billing paths; prevent duplicate synchronization and preserve cancellation/refund history.
5. **Existing screen updates:** add necessary lifecycle actions, reasons, pending/error/retry states and verification controls within existing dialogs/queues. Improve server-backed filtering/pagination and confirmed counts; preserve existing layout and polling without resetting drafts.
6. **Verification and delivery:** exercise the complete synthetic order-to-release journey plus role isolation, wrong-patient protection, amendments, retries, concurrent actions, financial reconciliation and PDF accuracy. Deliver actual evidence, changes, remaining gaps, and rollback/deployment instructions.

## Technical approach
- Reuse `lab_orders`, `lab_results`, catalog and encounter/billing integrations; no duplicate order tables or independent financial ledger.
- Use additive migrations and authorized transactional database functions with explicit grants, hospital isolation, locking, request keys, state validation and audit records.
- Add specimen, revision or audit structures only where existing tables cannot safely represent the required history.
- Enforce permissions and release protection at the database and storage layers, not just with hidden buttons.
- Test against isolated PostgreSQL fixtures and synthetic staged hospital sessions; distinguish these from hosted concurrency/security certification.
- Review compatibility across every existing order creation, cancellation, result viewing and charge-import path before applying safeguards.

## Decisions and deployment gates
- Use existing roles and granular permissions for entry and designated verification; do not invent new privileged roles or assume every doctor is a pathologist.
- Hospital-approved critical thresholds and designated verification/notification policies must be supplied/configured, not guessed.
- Destructive historical corrections are out of scope without explicit authorization. Backup restoration, complete isolated staging and hospital acceptance are mandatory production gates.
- Final status will be **READY FOR PRODUCTION**, **READY FOR HOSPITAL ACCEPTANCE TESTING**, or **NOT READY FOR DEPLOYMENT**, based only on acceptance evidence; incomplete tests remain explicitly unverified.