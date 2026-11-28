# Kubernetes self-hosting
- [x] Correct AWS Docker dependency installation to use Node 24 and pinned Bun with the current frozen lockfile; no backend or deployment changes.
- [x] Prepare separate web and full-backend deployment configuration, pinned dependencies, secret references and migration/recovery instructions; connected backend untouched.
- [x] Validate configuration locally: both chart hashes/lints, eight pinned CRD schemas, seven Kubernetes native schemas, nine deployment tests and all 181 application tests passed; hosted acceptance remains unverified.
- [ ] Actual migration/cutover: blocked by destination cluster access, exported database/private files, destination credentials and verified restore/acceptance evidence.

# Phase 2 — first execution only (18/11/2026)
- [x] Read full brief/audit; confirm baseline f7d84dce06aa6bc6e061aaa1b3a4e5d05c9bb1f2 and local draft endpoint before mutations.
- [x] Repair only reviewed Pharmacy fixture manifest; all15 original posting tests execute; full suite174 passed,0 failed,0 skipped with credentials removed.
- [x] Document backup/recovery gaps, synthetic A/B isolation,25 migration identities,39 authenticated viewport smoke and all42 findings with exact65 PLAN/12 prior EXEC mappings.
- [ ] Release: BLOCKED on verified backup/private-file recovery, actual restore and full hosted business acceptance; SYS-01 remains BLOCKED.
- [ ] Next bounded repair (not authorized in this execution): explicit target-hospital stock-adjustment predicate/audit, reviewed callers and isolation/rollback tests; no general membership-helper rewrite.

# P0 stock-adjustment security (isolated draft only)
- [x] Confirm audited revision and inspect current functions, RLS, grants, callers and history.
- [x] Apply additive authorization/audit migrations 0012–0013 only to the draft's separate database.
- [x] Execute 94 synthetic deployed-staging cases with denied-operation state snapshots; four caller and 24 existing validation checks passed.
- [x] Deliver NOT RESOLVED report, sanitized results and fail-closed rollback; no acceptance or production deployment.
- [ ] Complete corrupt historical ownership fixtures, combined global-super/B-member matrix, privileged audit mutation and concurrent reviews: blocked by missing privileged fixture/test session setup.
- [ ] Complete stock-system compatibility and UI acceptance: direct stock/batch workflows require further targeted staging validation; not certified by the passed API tests.

# Phase 1 P0 stock-adjustment security
- [x] Read security brief and inspect current request/review functions, service calls, migration history and permissions without changing production records.
- [ ] Remediate in an isolated draft only: hospital-specific action authorization, item/request ownership, immutable actor audit, RLS and function permissions; preserve existing history.
- [ ] Run synthetic Hospital A/B adversarial tests against deployed staging; verify valid workflows and rollback, then deliver evidence and exact status. Production deployment is prohibited by this brief.

# Hospital Setup complete implementation
- [x] Inspect complete brief, six sections, profile consumers, live schema, storage and access policies.
- [x] Add authorized transactional saves, validation, stale-write protection and immutable profile audit; local SQL checks passed.
- [x] Add profile fields, gallery controls, insurance, facilities, certificates and signatories using existing records; prior files retained.
- [x] Add versioned approved public snapshots and deploy allowlisted public endpoint without changing existing booking or prices.
- [x] Run 60 focused automated tests and 24 authenticated viewport/tab checks; failed-save/unsafe-image checks passed; deliver progress and rollback report.
- [ ] Full hosted synthetic save/upload/publish/read-back, role matrix and concurrent-session acceptance: blocked by isolated hosted test environment and backup recovery evidence.
- [ ] Complete customer booking configuration enforcement and public preview parity: blocked by actual Patient App contract/access.
- [ ] Activate verified-contact/compliance workflows: blocked by an authorized EzyOp verification policy and verifier permission matrix; all current declarations remain unverified.
- [ ] Complete direct document viewing, detailed upload progress, reload failure/retry acceptance and full settings audit integration; not completed in this implementation subset.
- [ ] Verify backup timestamp/storage recovery; yes was supplied without timestamp or restore evidence.
- [ ] Verify actual Patient App synchronization; app access/contract was not supplied.

# Clinic Management QA audit
## Pharmacy remediation — 14/11/2026
- [x] Read the full execution brief and audit PHR-01–18; inspect prescription, sale, batch, return, procurement, permission and cross-module paths.
- [x] Phase 2 implementation subset (legacy bypass/hosted verification pending): stage authenticated, tenant-safe, retry-safe prescription persistence and protect accepted clinical history.
- [x] Phase 3 implementation staged (hosted acceptance pending): stage immutable batch identity, expiry/active posting checks and auditable stock movements; report four expired rows and three mismatches only.
- [x] Phase 4 implementation staged (hosted acceptance pending): stage atomic sale/actual partial dispensing with duplicate aggregation, locked stock and durable request identity.
- [x] Phase 5 implementation staged (hosted acceptance pending): stage original-sale returns with cumulative limits, conditions and genuine refund events.
- [x] Phase 6 implementation staged (hosted acceptance pending): stage configured-price/tax validation and exact split/credit/partial collections.
- [ ] Phase 7: preserve all issue references and reconcile Pharmacy/IPD/Accounts without a second ledger.
- [x] Phase 8 implementation staged (hosted acceptance pending): stage supplier identity, batch-safe transactional import, payments/returns and retry protections.
- [x] Phases 9–10 implementation subset (full role/grant coverage pending): stage operation permissions, direct-write protections and append-only actor-attributed audits.
- [x] Phase 11 implementation (runtime verification pending): repair confirmed-send behavior, queue errors/pagination/convergence, saved receipts and remove mock prescriptions; keep Workspace unmounted.
- [x] Phase 13 subset: 15 isolated Pharmacy tests and 40 related tests passed; live records unchanged.
- [ ] Phases 12–13 remaining: hosted independent concurrency/full RLS/cross-module 32-scenario acceptance needs an isolated backend; responsive browser verification blocked by signed-in page remaining in loading state.
- [x] Phase 14: delivered partial finding-by-finding assessment, staged migration list and unchanged 4 expired rows/3 mismatches; status NOT READY — REMEDIATION OR VERIFICATION PENDING.
- [ ] Release prerequisites: user-confirmed newest UTC backup timestamp, tested isolated recovery, pharmacist/accountant policy approval, all P1 remediation and hospital acceptance.
- [ ] Remaining implementation: close legacy IPD/Day Care RPC bypasses, complete all-issue IPD/Accounts reconciliation, supplier/return validation coverage and latent Workspace payment protections (do not mount).

- [x] Read-only inspection of Doctor Slots and database controls.
- [x] Fix confirmed slot-save, overlap, date/filter and refresh race issues without redesign.
- [x] Run regression tests and authenticated browser retests.
- [x] Deliver readiness report with unverified hospital tests clearly identified.

## OP Queue update reliability
- [x] Reproduce failed Start and Cancel without patient-data writes.
- [x] Await persistence, recover actual status, block repeat clicks, and enforce backend transitions.
- [x] Run regression and isolated browser checks; provide before/after report with testing limits.

## Complete IPD remediation
- [x] Atomic admission and bed allocation, independent admission numbers, authorization and audit protection (isolated checks passed).
- [x] Payment locking, idempotency, financial permission guards and reliable billing reads (isolated checks passed).
- [x] Add bed/admission polling and administrator historical conflict review without altering records.
- [x] Add doctor note sign-off, append-only correction functions, admission-linked vitals and structured MAR recording.
- [x] Add discharge approval, authorized due reason, finalized-ledger checks and transactional discharge medicines.
- [x] Run 44 regression tests, authenticated read-only UI checks and deliver implementation/readiness report.
- [ ] Historical conflicts and active uniqueness indexes: blocked by authorized human reconciliation; duplicates intentionally unchanged.
- [ ] Complete staged clinical/MAR correction UI, automatic dose scheduling and discharge reopening: blocked by supervised clinical acceptance and agreed correction semantics.
- [ ] Pharmacy/lab stock-return, retry and full journey regression verification: blocked by isolated staging hospital and role-specific test sessions.
- [ ] Multi-session concurrency, direct-write RLS and complete discharge acceptance: blocked by independent staging sessions and full dependency-copy testing.
- [ ] Production backup, staging-copy migration and rollback verification (requires verified backup/staging access).

## Diagnostics & Laboratory remediation
- [x] Read the new complete-remediation brief and independent audit DQA-01 through DQA-22; resume implementation rather than read-only inspection.
- [x] Inspect existing order/result services, screens, encounter integrations, database policies and report storage access.
- [x] Remove inferred critical/borderline thresholds and resolve age/sex ranges without first-row selection; 10 focused tests passed.
- [x] Remove default accreditation, unsupported QR, fabricated signing/verification and TAT claims from newly generated reports; existing stored PDFs unchanged.
- [x] Generate a synthetic one-page PDF and inspect its layout; missing specimen/collection/report times remain blank, flags and verification disclaimer render correctly.
- [ ] Verify compact navigation in browser; restored authenticated session does not render Diagnostics in repeated checks (no patient transactions performed).
- [ ] Confirm isolated hosted staging and backup evidence before enabling database workflow changes; awaiting user-provided staging/backup confirmation.
- [ ] Implement atomic, idempotent encounter-linked ordering and preserve cancellation/billing history.
- [ ] Add specimen lifecycle, safe processing transitions, collection/rejection/recollection audit.
- [ ] Implement draft results, separate verification/release permissions and immutable amendments.
- [ ] Secure report access and configured critical-result acknowledgement without inventing medical thresholds.
- [ ] Audit catalog, reconcile existing billing integrations, improve queue accuracy and pagination without redesign.
- [ ] Run isolated synthetic end-to-end, permission, concurrency, PDF and integration tests.
- [ ] Deliver evidence-based readiness report and migration/rollback guidance; verify staging and backup prerequisites before production changes.

## Accounts & Revenue complete remediation
- [x] Read the complete supplied brief and original independent audit ARQA-01 through ARQA-24; inspect Accounts, Payables, financial source linkage and live database metadata.
- [ ] Confirm an isolated backend copy and recent restorable backup before applying financial migrations; the current backend is shared with production.
- [ ] Complete source ownership, collection-date and accounting-policy mapping; agree fine-grained financial permissions and tax/return policies.
- [ ] Correct authoritative IPD reporting, source deduplication, Day Care Diagnostics recognition, partial receivables and split collections.
- [ ] Harden supplier posting, advance allocation, purchase returns, future invoice uniqueness, permissions and immutable audit with isolated regression evidence.
- [ ] Replace unsafe header-only purchase posting and hard deletion with existing procurement and reasoned audited correction workflows.
- [ ] Repair cash/accrual reporting, GST limitations, IST filtering, errors, pagination, exports, print and tenant-scoped refresh without redesign.
- [x] Safe reporting subset: reject failed pages, read beyond supplier caps, filter purchases by period, IST boundaries/dates, valid formula-safe CSV, paise formatting, provisional labels, no fabricated GST split, visible seven tabs and scoped print.
- [x] Remove Accounts hard-delete actions and arbitrary purchase-header creation; existing supplier/backend guards remain unchanged and unresolved.
- [x] Run 39 calculation/serialization/regression tests and authenticated read-only desktop/mobile navigation and print checks; no financial transactions submitted.
- [ ] Produce historical reconciliation review reports without changing original figures or references.
- [ ] Run synthetic financial, security, concurrency, cross-module, print/export and recovery acceptance tests; deliver findings-to-fix readiness report.

## Staff & Payroll full remediation
- [x] Read complete implementation brief and original SPQA-01–SPQA-24 audit; inspect staff, payroll, Accounts, auth and live integrity/policies.
- [x] Safe containment: routine delete becomes deactivate; sensitive directory fields excluded and details fetched on demand; cache identity/clearing and confirmed employee/attendance updates; unsupported payroll/advance/leave status approvals disabled. Backend enforcement remains pending.
- [x] Per-tab loading/error/retry and empty states, stable mobile navigation, independent role filter, selected payroll month, IST dates/time, calendar/advance validation and 100/3 installment preview; 47 tests and signed-in 15 viewport/tab checks plus read-failure/retry passed without record writes.
- [ ] Verify restorable backup and isolated database before payroll schema changes; blocked by missing backup timestamp and restore evidence.
- [ ] Obtain human reconciliation of two employee-ID duplicate groups and one invalid advance configuration; do not merge or rewrite history.
- [ ] Implement effective-dated salary policies, authoritative calculation/lifecycle, idempotent payment and recovery events, audit and action permissions after approved staging prerequisites.
- [ ] Integrate verified payroll events with Accounts and generate persisted-version payslips; blocked by new event sources and accountant-approved policies.
- [ ] Execute 25 isolated acceptance scenarios, direct authorization/concurrency, recovery and release review; deliver honest findings-to-fix report.
- [ ] Users & Roles remediation (UR-01..UR-18) — running in draft "Users & Roles remediation"; blocked on backup confirmation for live apply
