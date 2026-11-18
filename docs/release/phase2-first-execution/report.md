# EzyOp HMS — Phase 2 First Execution Safety and Release Preparation Report

Date: 18/11/2026 UTC. Baseline: `f7d84dce06aa6bc6e061aaa1b3a4e5d05c9bb1f2`.

**Release status: BLOCKED — NOT READY. SYS-01 remains BLOCKED.**

Only the test harness and source evidence/documentation changed. No application business logic, navigation, design, production data, storage/settings, RLS, functions or migration files were changed. Nothing accepted, published or deployed. Insurance and Follow-up Care remain excluded; existing dependency reads and navigation are preserved. Both full uploaded brief and complete 1,205-line audit were available and read. Exact original PLAN/EXEC rows are retained below, not invented or renumbered.

## 1. Backup and recovery verification

| Requirement | Result |
|---|---|
| Newest successful UTC backup | NOT VERIFIED — no inventory tool or owner-supplied evidence |
| Actual backup count / retention | NOT VERIFIED |
| Actual backup restore | NOT VERIFIED |
| Private storage-file restore | NOT VERIFIED |
| Synthetic memory-fixture recovery | PASSED narrowly: two synthetic hospital rows and posting function restored, original memory database unchanged |
| Current complete Pharmacy / SYS-01 rollback on actual schema | NOT VERIFIED; not performed |

Cloud documents daily snapshots with roughly 14-day retention, database schema/data only, not storage files and no arbitrary PITR promise. This is a documented expectation, NOT a verified inventory for this project. Evidence required from **More → Database → Manage → Backups**: newest successful UTC timestamp, count/retention and successful isolated restore record. **More → Database → Manage → Settings → Export project data** includes accounts/password hashes, but not storage files, secrets, edge functions or provider settings. Treat exported auth information as sensitive. Separate private-file/configuration recovery is required. No pg_dump/full SQL dump scripts were created or executed. A schema copy, passing PGlite restore or older rollback fixture does not establish recoverability of real patient records.

Recovery test uses PGlite's memory image only; it is not a real exported-backup recovery. A jsdom File compatibility failure was reproduced, corrected without changing assertions, then passed. Users & Roles' existing local rollback/reapply also ran; that is not current SYS-01 or full app rollback evidence.

## 2. Verified staging isolation and baseline

Isolation evidence was collected BEFORE source edits or mutations: draft identity supplied by platform, `LOVABLE_BROWSER_AUTH_STATUS=draft_signed_out`, runtime SUPABASE_URL at HTTP 127.0.0.1:8001, draft-specific preview /_port_8001, local auth health HTTP200. A subsequent platform drafts-list independently confirmed this exact draft has **its own test database; changes never reach live app**. Read-only catalog returned server 127.0.0.1 port8004 and two synthetic hospitals, versus six in the prior production audit. Production identifiers/keys are not disclosed.

This draft's separate data starts with the app's structure, not its hospital data. Existing example data was already present from the checked-in example inserts: Hospital A/B, ten test auth accounts/role rows, two medicine rows, two inventory rows, zero patients, zero Pharmacy orders and zero historical adjustments. No new hosted accounts or example rows were added in this execution. Example roles: A administrator, B administrator, A staff, unlinked caller, global administrator, A-admin/B-staff multi-member, A pharmacist, A doctor, A receptionist, B doctor. Owner email was not inserted. `db/seed.sql` was inspected but neither changed nor reapplied.

A synthetic A administrator session was minted ONLY locally after isolation verification. It exercised page reads through the local draft service; it was never copied to another origin. No production test account or production session was created.

Local fixtures are **self-contained memory-only PGlite**, not external PostgreSQL connections. Full suite command removes all inherited credentials/PG configuration: `env -i PATH="$PATH" HOME=/tmp/phase2 bunx vitest run`. Existing service tests mock their Supabase imports; fixture tests construct memory PGlite. No psql, live-mutating tool, server connection string or production account occurs in the local test path. Hosted browser redirects only the draft endpoint to loopback; non-local external requests are denied, app mutation requests are denied. Reviewed read-only /me, prescription_order_counts and get_ipd_reconciliation were allowed. Local `auth.uid()` is a test setting and has_role/user_in_hospital are simplified fixture helpers, not hosted identity/RLS proof.

Fresh post-smoke local counts: 2 hospitals, 10 auth users, 10 role rows, 2 medicines, 2 inventory rows, 0 patients, 0 Pharmacy orders, 0 adjustments. No historical record was copied into synthetic fixtures.

## 3. Historical preservation and production read-only evidence

Explicit production SELECT after tests returned exactly one adjustment: Approved, quantity1, 50→49, linked Amoxicillin 500 mg Cap AMX26044 stock49, timestamp `2026-08-26 04:04:39.364701+00`, whole-row MD5 `e44602dc17d22654ef31be5c2278857c` matching baseline. Batch identity is the adjustment-linked UUID join, not a global match on AMX26044. No historical cleanup, overwrite, reset or backfill. This proves this protected row/batch only; not a whole-database before/after certification.

Production access was only literal SELECT with `lovable supabase query ... --environment production --json`, upstream read-only. The migration ledger was read separately; all 25 hashes/timestamps match current checked-in files and preserved audit. No SQL was applied to production or hosted draft. Local fixture SQL replay is not an applied application migration.

## 4. Harness repair and dependency review

Before: posting.test.ts referenced deleted draft directory at lines4/18; focused run at04:04:07 UTC exited1, 15 skipped because setup failed. After: explicit `fixtures/manifest.ts` selects checked-in **0014–0018 only**, supported schema/bootstrap/payable fixtures, explicit memory://, no directory enumeration. All original 15 test bodies and assertions remain unchanged. No obsolete folder recreated.

Reviewed 0012/0013 establish explicit stock predicate, audit/write guards, stock tenant restrictive policies and notification authorization. 0018 overrides request/review definitions but does not remove all older triggers/policies. This posting fixture does NOT replay 0012/0013 notification/audit dependencies and does not certify their effective RLS/trigger interaction. 0014 defines permission/prescription/audit/request infrastructure; 0015 batch/movement guards; 0016 atomic sale/return/payment; 0017 procurement/history/prescription actions; 0018 supplier retry/adjustment definitions. 0019 adds diagnostic cost and appointment patient-ownership triggers; 0020–0023 Support; 0024 user management. No later Pharmacy posting function replacement was found. These cross-module controls are NOT silently replayed into a narrow fixture.

Nine current Pharmacy function prosrc MD5s were captured read-only from the draft catalog and compared against fixture-installed definitions: post_sale, save_prescription, require_permission, import_purchase_invoice, request/review_stock_adjustment, record_vendor_payment, allocate_vendor_advance, create_purchase_return. All match. Matching bodies do NOT certify helper functions, full schema, inherited policies/grants, triggers or production permissions. schema.sql/bootstrap.sql/payable.sql remain existing compatible fixtures, NOT a full schema clone.

## 5. Passed, failed, skipped and untested results

| Check | Current result | Scope |
|---|---|---|
| Original Pharmacy posting suite | 15 passed, 0 failed, 0 skipped | Actual PostgreSQL engine in memory, current posting definitions |
| Added harness safety tests | 3 passed | Function-body parity, synthetic A/B role predicate, synthetic recovery |
| Final full Vitest | **174 passed, 0 failed, 0 skipped; 22 files passed; exit0** | Mocks + local memory PostgreSQL, not full hosted acceptance |
| Authenticated route/viewport smoke | 39 headings/URLs passed, no captured page errors/body overflow | 13 routes × desktop1280×1800/tablet1024×866/phone390×844, synthetic A admin |
| Protected production row/batch | PASSED | One exact row fingerprint and linked stock/timestamp |
| Migration identities | 25/25 passed | Fresh production/local ledger reads and source SHA256 |
| Latest supervised validation | build OK at04:10:46 UTC | Platform combined validation signal; no manual build/typecheck |
| Separate production-build artifact / separate typecheck command evidence | UNVERIFIED | Not run manually; no explicit successful separate transcript supplied |
| Inventory phone controls | FAILED (FRS-41 remains) | Screenshot confirms clipping despite body overflow false |
| Real backup/full rollback/full hosted role/workflow acceptance | UNTESTED / BLOCKED | User evidence and bounded future verification required |

Commands: before `bunx vitest run src/modules/pharmacy/__tests__/posting.test.ts` (exit1); after same command (15 passed,exit0). Focused `env -i PATH="$PATH" HOME=/tmp/phase2 bunx vitest run src/modules/pharmacy/__tests__/posting.test.ts src/modules/pharmacy/__tests__/harnessSafety.test.ts` (18 passed before final Blob type-adapter correction); final complete command above at04:10:54 UTC, duration8.51s,174 passed,exit0 (includes both changed files). Prior intermediate full run171 passed after original repair, then174 passed after adding checks. One added recovery test initially failed `arrayBuffer` compatibility; a supervised test-only Blob type error also occurred; both corrected, final full test and supervised build OK. No working assertions weakened.

Smoke script: `python3 /tmp/browser/phase2/check_routes.py`, final exit0. First conservative pass intentionally blocked counters/reconciliation, causing Pharmacy fetch errors; corrected read allowlist after inspecting functions. Final corrected pass no captured HTTP errors or blocked mutations. Heading/no-crash smoke is not full query-settling or posted-data readback; empty patients/orders and some directory/list loading views limit it. Screenshots inspected across all39; Inventory phone clipping retained, not repaired. Purple-white appearance/navigation unchanged. All65 PLAN tests remain full acceptance NOT EXECUTED; local checks give partial supporting evidence only. Prior12 EXEC results remain prior evidence below, not relabelled as this run.

## 6. Prioritized issue register

**P0: empty — no ordinary-user P0 exploit confirmed. P3: empty.** Finding severity is P1 or P2 as audited; original PLAN-059's P0 test-priority label is preserved without inventing a P0 finding. One finding (FRS-32) is FIXED — LOCAL TESTED; 41 remain open. No integration/production-ready finding claimed.

For every entry, exact original source evidence/root cause/correction is carried forward; database objects below combine source/catalog review and explicit remaining catalog gaps. Names not verified are labelled rather than invented. General acceptance dependencies apply: current target-hospital role matrix, isolated hosted execution, approved clinical/accounting policy, backup/rollback evidence. Common cross-module PLAN-059–065 mappings remain **as relevant**, not indiscriminately declared passed for every issue.

### FRS-01 — SYS-01 remains BLOCKED: adjustment authorization and audit regression

- **Module / severity:** Shared security / Inventory / P1
- **Status:** BLOCKED
- **Root cause:** Posting and read/notification authorization use incompatible predicates; 0018 replaced stronger definitions.
- **Exact source evidence:** Live request_stock_adjustment/review_stock_adjustment call pharmacy_require_permission; its user_in_hospital allows global super_admin, followed by an unrestricted super_admin exception. stock_adjustment_allowed instead requires explicit target-hospital rows. drizzle/migrations/0018_pharmacy_supplier_retry_adjustment_guards.sql; live definitions inspected 18/11/2026.
- **Database / boundary objects:** request_stock_adjustment; review_stock_adjustment; pharmacy_require_permission; user_in_hospital; stock_adjustment_allowed; stock_adjustment_audit; stock_adjustment_write_guard; stock_tenant_guard; notification_resolve; notifications; notification_audit; medicines; inventory_items
- **Correction:** Restore one explicit target-hospital action predicate across request/review/notification/direct access; transactional actor audit; reject malformed historical rows and null approval. Preserve the valid record.
- **Dependencies:** Reviewed 0012/0013 versus 0018; rollback; full hosted isolated attack suite; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** A/B mixed roles, unlinked global admin, pharmacist, direct RPC/wrapper, null approval, invalid source/direction/quantity/batch, concurrent review and immutable history.
- **Exact dedicated PLAN association:** PLAN-016, PLAN-034, PLAN-035, PLAN-036, PLAN-059, PLAN-060, PLAN-061, PLAN-062, PLAN-063, PLAN-064, PLAN-065; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-06; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Current0018 function bodies match draft fixture; full effective predicates/roles/rollback/backup remain unverified.

### FRS-02 — Excessive effective TRUNCATE privileges

- **Module / severity:** Shared database / P1
- **Status:** NOT STARTED
- **Root cause:** Inherited/default ACLs were not comprehensively revoked; information_schema visibility is not effective privilege evidence.
- **Exact source evidence:** pg_class.relacl and has_table_privilege confirm anon and authenticated TRUNCATE on 105 public tables, including pharmacy/payment/history tables. information_schema.table_privileges returned no visible grants to the restricted inspection role.
- **Database / boundary objects:** pg_class.relacl; pg_default_acl; effective has_table_privilege for anon/authenticated; all affected public tables. Exact 105-table ACL list must be re-enumerated before repair; excluded tables must not be altered.
- **Correction:** Revoke unnecessary table privileges, especially TRUNCATE/REFERENCES/TRIGGER, with reviewed explicit grants and preserve service workflows.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Catalog privilege assertions plus adversarial RPC/API tests in isolation; verify no callable SQL path can erase tenant history.
- **Exact dedicated PLAN association:** None explicitly dedicated in original audit; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-03 — Clinical patient state persists across account changes

- **Module / severity:** Clinic / shared state / P1
- **Status:** NOT STARTED
- **Root cause:** Long-lived non-query React state is not keyed/reset by identity or hospital; outstanding reads remain active.
- **Exact source evidence:** src/App.tsx:110-124; src/contexts/ClinicDataContext.tsx:102-162,200-217; AuthContext only clears query caches.
- **Database / boundary objects:** appointments; doctor_schedules; vitals; prescriptions (client state issue, no database change proposed)
- **Correction:** Reset and scope provider state and pending results by identity/hospital/date; stop unauthenticated reads.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** A logout then B login; delayed A reads; verify no A clinical identities appear.
- **Exact dedicated PLAN association:** PLAN-001, PLAN-020; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-04 — Late /me responses can replace current permissions

- **Module / severity:** Users & Roles / auth / P1
- **Status:** NOT STARTED
- **Root cause:** No auth-generation or user-ID check before async response commits.
- **Exact source evidence:** src/contexts/AuthContext.tsx:44-68,76-90,100-114; src/modules/users/access.ts:22-25.
- **Database / boundary objects:** admin-api/me; profiles; user_roles; user_module_permissions (client race)
- **Correction:** Discard obsolete success/error/finalizer and initial-session responses using identity generation.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Delay A administrator /me, switch to B staff, release A success and 401; B state unchanged.
- **Exact dedicated PLAN association:** PLAN-001, PLAN-047; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-05 — Vitals and consultation can display false success

- **Module / severity:** Clinic Management / P1
- **Status:** NOT STARTED
- **Root cause:** Void optimistic setters swallow writes with catch(console.error); page cannot await confirmation.
- **Exact source evidence:** src/contexts/ClinicDataContext.tsx:219-242; src/pages/ClinicManagement.tsx:511-512,644-663.
- **Database / boundary objects:** appointments; vitals; prescriptions
- **Correction:** Await confirmed writes, preserve editor on failure, transactionally complete consultation and prescription.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Inject each write failure and zero-row transition; no success toast or false Completed state.
- **Exact dedicated PLAN association:** PLAN-010; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-06 — Destructive prescription replacement

- **Module / severity:** Clinic Management / P1
- **Status:** NOT STARTED
- **Root cause:** Delete and insert are separate; delete error ignored; empty replacement skipped.
- **Exact source evidence:** src/modules/clinic/services.ts:229-234; ClinicDataContext.tsx:229-231.
- **Database / boundary objects:** prescriptions; appointments
- **Correction:** Authorized transactional versioned replacement including empty array, retaining clinical attribution/history.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Failure after delete rolls back; empty Rx; simultaneous saves; prior history preserved.
- **Exact dedicated PLAN association:** PLAN-010; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-07 — Queue polling omits newly booked patients and date reads race

- **Module / severity:** Clinic Management / P2
- **Status:** NOT STARTED
- **Root cause:** Polling patches prev.map only; full loads have no generation check.
- **Exact source evidence:** src/contexts/ClinicDataContext.tsx:117-162,205-211.
- **Database / boundary objects:** appointments; doctor_schedules; time_slots; save_clinic_slot_config
- **Correction:** Reconcile confirmed additions/removals while preserving unsaved clinical fields; sequence reads.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Book in second session; A/B dates resolve backwards; existing Start/Cancel protections remain intact.
- **Exact dedicated PLAN association:** PLAN-007, PLAN-008, PLAN-009, PLAN-011; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-08 — Stale search/history results and hidden history errors

- **Module / severity:** Patient Registration / P2
- **Status:** NOT STARTED
- **Root cause:** No selection/request generation; history failure becomes empty array.
- **Exact source evidence:** src/pages/PatientRegistration.tsx:170-257.
- **Database / boundary objects:** patients; appointments; get_patient_followup_status (excluded dependency, unchanged)
- **Correction:** Bind results to patient/query identity and display unavailable versus empty.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** A then B selection, A responds last; offline history remains explicitly unavailable.
- **Exact dedicated PLAN association:** PLAN-003, PLAN-004, PLAN-005, PLAN-006; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-05; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-09 — Unescaped patient search filter syntax

- **Module / severity:** Patient Registration / P1
- **Status:** NOT STARTED
- **Root cause:** Raw input interpolates PostgREST .or filter.
- **Exact source evidence:** src/modules/patients/services.ts:71-76; common/PatientSearchSelect.tsx:120; deep scan lov_finding_23374fd3ab6f393e.
- **Database / boundary objects:** patients; patientService.search; PatientSearchSelect query
- **Correction:** Use a validated/escaped search contract or parameterized search function, with hospital authorization.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Comma, parentheses, wildcard and filter-like input; literal lookup and tenant isolation unchanged.
- **Exact dedicated PLAN association:** PLAN-004; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-11; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-10 — Read/display paths contain hidden writes

- **Module / severity:** Shared lifecycle / Day Care / P2
- **Status:** NOT STARTED
- **Root cause:** Reads mix display and persistence.
- **Exact source evidence:** ClinicDataContext.tsx:125-145,160-162 creates missing doctor schedules; src/modules/daycare/services.ts:169-185 updates missing demographics in getSession.
- **Database / boundary objects:** doctor_schedules; staff_members; daycare_sessions; patients
- **Correction:** Move schedule creation and demographic repair to explicit authorized operations.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Mount login/dashboard/read Day Care; assert no mutation requests. No backfill execution was attempted here.
- **Exact dedicated PLAN association:** None explicitly dedicated in original audit; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-11 — Uncertain payment retry creates a fresh key

- **Module / severity:** Day Care / P1
- **Status:** NOT STARTED
- **Root cause:** Attempt key is not retained for the same payment submission.
- **Exact source evidence:** src/pages/DayCareCase.tsx:585-594 uses bill ID plus Date.now; live daycare_collect_payment deduplicates only equal txn_id.
- **Database / boundary objects:** daycare_collect_payment; daycare_bills; existing Day Care payment evidence object names must be inspected before repair (not invented)
- **Correction:** Persist one submission key until confirmed/reconciled; reject altered replay payload.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Commit partial payment/drop response/retry; exactly one collection event and balance change.
- **Exact dedicated PLAN association:** PLAN-014; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-12 — Treatment collection falsely settles separately owned lab orders

- **Module / severity:** Day Care / Diagnostics / P1
- **Status:** NOT STARTED
- **Root cause:** Settlement ownership contradicts bill composition.
- **Exact source evidence:** DayCareCase.tsx:543-544 excludes investigations; :595-598 calls markSessionLabOrdersPaid; daycare/services.ts:306-310 updates all unpaid labs.
- **Database / boundary objects:** lab_orders; daycare_bills; markSessionLabOrdersPaid
- **Correction:** Remove implicit settlement; only explicit item-linked authorized collection may settle lab charges.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Treatment-only payment leaves associated unpaid lab order and payment evidence unchanged.
- **Exact dedicated PLAN association:** PLAN-015; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-13 — Bill header and items are not created atomically

- **Module / severity:** Day Care / P1
- **Status:** NOT STARTED
- **Root cause:** Separate inserts commit header before item failure.
- **Exact source evidence:** src/modules/daycare/services.ts:98-112.
- **Database / boundary objects:** daycare_bills; daycare_bill_items
- **Correction:** One authorized request-safe transaction for header/items/totals/open-bill validation.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Fail a line insert; no partial bill; uncertain retry returns same document.
- **Exact dedicated PLAN association:** PLAN-012, PLAN-013; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-14 — Hospital members can override bill discount and item prices

- **Module / severity:** Day Care / P1
- **Status:** NOT STARTED
- **Root cause:** Nonnegative caller values are accepted without action-role or authoritative tariff approval.
- **Exact source evidence:** Live daycare_bills_guard_client_write and daycare_bill_items_guard_client_write; hospital-wide FOR ALL policies and effective UPDATE/INSERT grants; drizzle/migrations/0009_tenant_checks_and_billing_guards.sql:152-182. Deep scan returned two warnings.
- **Database / boundary objects:** daycare_bills_guard_client_write; daycare_bill_items_guard_client_write; hospital_access_daycare_bills; super_admin_daycare_bills; hospital_access_daycare_bill_items; super_admin_daycare_bill_items; billing_master
- **Correction:** Server-derive tariff and require explicit approved, audited override/discount permission.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Unauthorized staff direct update rejected; excessive discount rejected; authorized override audited.
- **Exact dedicated PLAN association:** None explicitly dedicated in original audit; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-11; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-15 — Payment permissions are membership-only and legacy mark-paid lacks event evidence

- **Module / severity:** Day Care / P1
- **Status:** NOT STARTED
- **Root cause:** Tenant check exists but action authorization and durable collection coverage are incomplete.
- **Exact source evidence:** Live daycare_collect_payment checks user_in_hospital, not collection-role; daycare_mark_bill_paid sets amount_paid=grand_total without appending payments.
- **Database / boundary objects:** daycare_collect_payment; daycare_mark_bill_paid; daycare_bills; existing payment evidence objects require exact catalog review
- **Correction:** Use collection-action authorization and an event-based settlement transaction; retire or route mark-paid through it.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** A/B denial, unauthorized same-hospital role, mark-paid direct access, event/amount reconciliation.
- **Exact dedicated PLAN association:** PLAN-014; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-16 — Day Care metrics mix billed value, arbitrary bill and browser dates

- **Module / severity:** Day Care / P2
- **Status:** NOT STARTED
- **Root cause:** Unpaginated sessions and first bill header supply revenue/counts.
- **Exact source evidence:** DayCare.tsx:58-59,129-132,281-293; daycare/services.ts:57-73.
- **Database / boundary objects:** daycare_sessions; daycare_bills
- **Correction:** Define billed versus collected metric and use complete hospital-scoped aggregates in IST.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Supplementary/partial/pending bills, later collection date, row cap and IST boundaries.
- **Exact dedicated PLAN association:** PLAN-002; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-17 — Missing/failed case reads remain Loading case

- **Module / severity:** Day Care / P2
- **Status:** NOT STARTED
- **Root cause:** Missing/error/loading states conflated.
- **Exact source evidence:** DayCareCase.tsx:93-102,635-640.
- **Database / boundary objects:** daycare_sessions; daycare_bills
- **Correction:** Explicit loading/error/denied/not-found states; dependent reads must not become empty success.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Nonexistent ID, failed read, forbidden tenant and valid empty case distinct.
- **Exact dedicated PLAN association:** PLAN-012; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-18 — IPD imports only first prescription issue, omitting returns

- **Module / severity:** IPD / P1
- **Status:** NOT STARTED
- **Root cause:** One-to-many economic history read through legacy single pointer.
- **Exact source evidence:** src/modules/ipd/billing.ts:469-519; 0016 migration :153 uses COALESCE first sale pointer.
- **Database / boundary objects:** prescription_orders.pharmacy_order_id; pharmacy_orders; pharmacy_order_items; pharmacy_payment_events; ipd_bill_items; ipd_bill_sync_charges
- **Correction:** Read all posted admission-linked transactions and signed returns/events by immutable source IDs.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Two issues, return/refund, repeated sync and finalized adjustment reconcile exactly.
- **Exact dedicated PLAN association:** PLAN-021, PLAN-022, PLAN-037, PLAN-042; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-19 — Historical active admission/bed conflicts remain

- **Module / severity:** IPD / P1
- **Status:** BLOCKED
- **Root cause:** Historical conflicts predate transactional admissions and remain review-only.
- **Exact source evidence:** Live read: 1 duplicate active patient group, 2 duplicate active bed groups, 4 active admission/bed mismatches; active lookup indexes are nonunique.
- **Database / boundary objects:** ipd_admissions; beds; bed_transfers; ipd_reconciliation_reviews; admit_ipd_patient
- **Correction:** Human reviewed reconciliation with actor-attributed correction, never auto-merge/delete/reassign history; then validate constraints.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Review each conflict, unrelated history preserved; simultaneous future admission protected.
- **Exact dedicated PLAN association:** PLAN-017, PLAN-018; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-08; historical evidence only.
- **Historical impact:** No historical changes allowed. Review-only exceptions; any future correction requires separately authorized actor-attributed evidence.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-20 — Discharge financial snapshots differ from ledger

- **Module / severity:** IPD / Accounts / P1
- **Status:** NOT STARTED
- **Root cause:** Legacy snapshots rather than authoritative ledger/payment events underpin reporting.
- **Exact source evidence:** 10 matched live rows: snapshot net 743552.00 vs ledger 729645.26; snapshot paid 24315.60 vs ledger paid+advance 47330.20. Accounts/services.ts:148-162 reads snapshot total.
- **Database / boundary objects:** discharge_summaries; ipd_bills; ipd_bill_items; ipd_bill_payments
- **Correction:** Use ledger/events for reporting and approved append-only reconciliation for historical snapshots.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Every admission/report/collection reconciles; historical record never silently rewritten.
- **Exact dedicated PLAN association:** PLAN-019, PLAN-021, PLAN-024; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-09; historical evidence only.
- **Historical impact:** No historical changes allowed. Review-only exceptions; any future correction requires separately authorized actor-attributed evidence.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-21 — Payment UI offers rejected Other mode

- **Module / severity:** IPD / P2
- **Status:** NOT STARTED
- **Root cause:** UI/database enum contract differs.
- **Exact source evidence:** billing.ts:31; IpdBillingPanel.tsx:792; 0003 migration :22 accepts Cash/UPI/Card/Bank Transfer/Cheque only.
- **Database / boundary objects:** ipd_bill_add_payment; ipd_bill_payments; 0003 payment mode validation
- **Correction:** Align approved payment mode list and reference validation across layers.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Submit every offered mode in isolation; rejected modes absent from selector.
- **Exact dedicated PLAN association:** PLAN-019; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-22 — Completed Pharmacy orders are labelled Paid regardless of collection

- **Module / severity:** Accounts & Revenue / P1
- **Status:** NOT STARTED
- **Root cause:** Completion substituted for actual money evidence; payment/refund events not consumed.
- **Exact source evidence:** accounts/services.ts:63-67,113-126; live 30 completed net ₹4237.82 versus collected ₹3219.99; gap ₹1017.83.
- **Database / boundary objects:** pharmacy_orders; pharmacy_payment_events; pharmacy_order_items
- **Correction:** Separate invoice revenue, collections/refunds and outstanding balance by event source/time.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Completed Credit, partial, later collection, split and refund report exact values.
- **Exact dedicated PLAN association:** PLAN-023, PLAN-024, PLAN-042; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-09; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-23 — Return tax sign is positive while revenue is negative

- **Module / severity:** Accounts & Revenue / P2
- **Status:** NOT STARTED
- **Root cause:** Return sign not applied to recorded gst_amount.
- **Exact source evidence:** accounts/services.ts:114-123.
- **Database / boundary objects:** pharmacy_orders.gst_amount; pharmacy_order_items.tax_amount
- **Correction:** Apply consistent signed recorded-tax amounts; never infer CGST/SGST splits.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Sale and full/partial return same and different reporting periods.
- **Exact dedicated PLAN association:** PLAN-025; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-24 — Collected Day Care labs excluded; source ownership overlaps

- **Module / severity:** Accounts / Day Care / Diagnostics / P1
- **Status:** NOT STARTED
- **Root cause:** Consumer ownership comments disagree with actual billing flow.
- **Exact source evidence:** accounts/services.ts:69-77 excludes daycare_session_id; DayCare bills exclude investigations. Live 15 linked Paid labs ₹8281; IPD imports paid labs/Pharmacy while Accounts also uses source invoices/snapshots.
- **Database / boundary objects:** lab_orders.daycare_session_id; daycare_bills; ipd_bill_items; pharmacy_orders; discharge_summaries
- **Correction:** Approve single owning source per charge and separate event collections; reconcile item-level joins without automatic correction.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Full patient journey and each linked lab/medicine appears once; events appear once at actual collection date.
- **Exact dedicated PLAN association:** PLAN-023, PLAN-042; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-09; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-25 — Destructive non-atomic lab result replacement

- **Module / severity:** Diagnostics / P1
- **Status:** NOT STARTED
- **Root cause:** Delete errors ignored; no version/transaction/history retention.
- **Exact source evidence:** diagnostics/services.ts:330-345 deletes old results, inserts replacement, completes order in separate requests.
- **Database / boundary objects:** lab_results; lab_orders
- **Correction:** Authorized versioned result-save transaction preserving prior reports and rejecting stale state.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Each stage failure, two editors and signed report revision retain prior history.
- **Exact dedicated PLAN association:** PLAN-028; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-26 — Lab actions are hospital-wide rather than role-authorized

- **Module / severity:** Diagnostics / P1
- **Status:** NOT STARTED
- **Root cause:** Module visibility does not constrain direct writes.
- **Exact source evidence:** Live lab_orders/lab_results FOR ALL hospital policies and effective authenticated INSERT/UPDATE/DELETE; only ID/notification/identity triggers, no action authorization guard.
- **Database / boundary objects:** hospital_access_lab_orders; super_admin_lab_orders; hospital_access_lab_results; super_admin_lab_results; lab_orders; lab_results
- **Correction:** Explicit action-role authorized RPCs, restrictive direct-write grants and immutable revisions/events.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Doctor/lab technician/cashier/staff/A-B/revoked direct access matrix.
- **Exact dedicated PLAN association:** PLAN-027; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-27 — Payment/refund status flags are not durable money events

- **Module / severity:** Diagnostics / P1
- **Status:** NOT STARTED
- **Root cause:** Caller mutable flags/price are treated as collection/refund evidence; Credit included in refund path.
- **Exact source evidence:** diagnostics/services.ts:302-327; Diagnostics.tsx:244-250; IPD/billing.ts:545-555 infers paid price.
- **Database / boundary objects:** lab_orders; IPD lab source settlements; future collection/refund event contract not yet approved
- **Correction:** Request-safe recorded collection/refund events; derive status/balance; distinguish uncollected credit.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Credit cancel, price change, partial refund, lost response and cross-module event reconciliation.
- **Exact dedicated PLAN association:** PLAN-024, PLAN-030; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-28 — Stale cancellation can report success after zero-row update

- **Module / severity:** Diagnostics / P2
- **Status:** NOT STARTED
- **Root cause:** Filtered update checks error only, no returned affected row.
- **Exact source evidence:** diagnostics/services.ts:302-312; Diagnostics.tsx:253-256.
- **Database / boundary objects:** lab_orders cancellation compare-and-set
- **Correction:** Compare-and-set transition requiring one returned row; refetch conflicts.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Complete in B while A cancellation dialog open; A must show conflict, not success.
- **Exact dedicated PLAN association:** PLAN-029; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-29 — Parameter/range editing can erase old configuration

- **Module / severity:** Diagnostics / Inventory catalog / P1
- **Status:** NOT STARTED
- **Root cause:** Delete then sequential insertion and independent catalog commit.
- **Exact source evidence:** diagnostics/services.ts:218-251; diagnostics/hooks.ts:44-47.
- **Database / boundary objects:** lab_test_catalog; lab_test_parameters; lab_test_parameter_ranges; composite_test_items; hospital_lab_test_overrides
- **Correction:** Atomic versioned catalog/parameter/range saves preserving historical reference definitions.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Fail second range insert and concurrent edit; old approved configuration intact.
- **Exact dedicated PLAN association:** PLAN-028, PLAN-031; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-30 — Inventory and transfers show success for browser-only changes

- **Module / severity:** Inventory / P1
- **Status:** NOT STARTED
- **Root cause:** Local state stands in for stock/master/transfer posting.
- **Exact source evidence:** src/pages/Inventory.tsx:350-434; synthetic inv-/tr- IDs, setInventory/setTransfers and success toasts; no persistence in these handlers.
- **Database / boundary objects:** inventory_items; stock_transfers; stock_adjustments; medicines; no persisted inv-/tr- contract in handlers
- **Correction:** Disable nonpersistent actions or wire to authorized request-safe stock/master transactions; no fake success.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Save/reload, reject/error, duplicate review, concurrent balanced transfer; immutable source/destination evidence.
- **Exact dedicated PLAN association:** PLAN-032, PLAN-036; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-31 — Duplicate return lines fail residual-paise valuation

- **Module / severity:** Pharmacy / P1
- **Status:** NOT STARTED
- **Root cause:** Intra-request cumulative cursor not advanced.
- **Exact source evidence:** 0016_pharmacy_atomic_sale_return_payment.sql:103-114 uses same prior ret_qty for every duplicate original item; inserts only later.
- **Database / boundary objects:** pharmacy_post_sale; pharmacy_order_items.original_sale_item_id; pharmacy_orders.amount_refunded; pharmacy_payment_events
- **Correction:** Aggregate original-item quantities or advance cursor with deterministic paise allocation.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Exact ₹1.00 fixture, grouped/split/mixed return requests and final tax residual.
- **Exact dedicated PLAN association:** PLAN-038, PLAN-040; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-32 — Complete Pharmacy posting regression suite cannot execute

- **Module / severity:** Pharmacy / tests / P1
- **Status:** FIXED — LOCAL TESTED
- **Root cause:** Tests point at removed draft files instead of reviewed current manifest.
- **Exact source evidence:** posting.test.ts:4,18 missing .lovable draft migration directory; fresh full suite exit 1, 156 passed and 15 Pharmacy skipped.
- **Database / boundary objects:** test-only fixtures/schema.sql, bootstrap.sql, payable.sql; 0014–0018 manifest; no production objects changed
- **Correction:** Fix reviewed migration manifest and compatible isolated fixture; do not blindly replay all migrations.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Clean checkout with no credentials executes all 15 against current pharmacy definitions.
- **Exact dedicated PLAN association:** PLAN-038, PLAN-039; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-01; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert test-only source commit; no database rollback needed.
- **This-run evidence:** 15 original posting tests + 3 harness checks execute; complete174 pass; no production objects changed.

### FRS-33 — Historical reconciliation remains incomplete

- **Module / severity:** Pharmacy / Inventory history / P1
- **Status:** BLOCKED
- **Root cause:** Existing rows were not backfilled with authoritative new evidence; legacy returns explicitly fail closed.
- **Exact source evidence:** Live: 4 expired positive-stock batches, 3 duplicate supplier invoice groups, 3 purchase-line/batch mismatches, 48 original sale lines lack new economics; 0 payment events and 0 stock movements.
- **Database / boundary objects:** medicines; purchase_bills; purchase_bill_items; pharmacy_order_items; pharmacy_payment_events; pharmacy_stock_movements
- **Correction:** Reviewed exception register and audited correction policy; never infer payment/backfill stock or edit immutable batches automatically.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Legacy return safe refusal, approved resolution, balances and unchanged original records.
- **Exact dedicated PLAN association:** PLAN-016, PLAN-033, PLAN-040; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical changes allowed. Review-only exceptions; any future correction requires separately authorized actor-attributed evidence.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-34 — Multi-hospital authorized callers rejected

- **Module / severity:** Supplier payments / P2
- **Status:** NOT STARTED
- **Root cause:** Hospital inferred only when caller has exactly one membership, not target invoice/vendor.
- **Exact source evidence:** 0018 migration :17-18,102-103; payables/services.ts:189-225.
- **Database / boundary objects:** pharmacy_record_vendor_payment; pharmacy_allocate_vendor_advance; pharmacy_create_purchase_return; vendors; purchase_bills; vendor_payments; vendor_ledger_audit
- **Correction:** Resolve hospital from authoritative invoice/vendor and authorize that target; reject mismatches.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** A+B memberships with only A permission; A succeeds/B denied; advance and vendor mismatch.
- **Exact dedicated PLAN association:** PLAN-041; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-35 — Client deactivation/disabled decisions do not protect backend history

- **Module / severity:** Staff & Payroll / P1
- **Status:** NOT STARTED
- **Root cause:** Front-end containment not mirrored in backend allowed operations.
- **Exact source evidence:** staff/services.ts:38-40,51-56,73-74,111-112; live staff/salary FOR ALL admin policies and INSERT/UPDATE/DELETE ACLs; staff child FKs CASCADE, no immutable financial guard.
- **Database / boundary objects:** staff_members; salary_records; salary_advances; attendance_records; leave_requests; staff_members_hospital_admin_access; hospital_access_salary_records; super_admin_salary_records; cascading child foreign keys
- **Correction:** Restrict hard delete/status/financial writes and implement approved audited transactions; preserve records.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Direct REST denial, deactivation keeps child records, financial status transition audit.
- **Exact dedicated PLAN association:** PLAN-043, PLAN-044, PLAN-045; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-36 — Multi-hospital staff reads fail closed without selection

- **Module / severity:** Staff & Payroll / P2
- **Status:** NOT STARTED
- **Root cause:** Single-hospital RLS beneath multi-membership cache scope.
- **Exact source evidence:** staff/services.ts:10-14; hooks.ts:15-22; live get_user_hospital_id raises when more than one membership.
- **Database / boundary objects:** get_user_hospital_id; staff_members; staff_members_hospital_admin_access
- **Correction:** Explicit selected-hospital read and target administrator row predicates.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Admin A+B and admin A/nurse B; authorized scopes only.
- **Exact dedicated PLAN association:** PLAN-046; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-37 — Directory requests can show a previous hospital response

- **Module / severity:** Users & Roles / P2
- **Status:** NOT STARTED
- **Root cause:** No scope/generation protection.
- **Exact source evidence:** UsersRoles.tsx:79-115 assigns unconditionally and keeps old rows on error.
- **Database / boundary objects:** admin-api hospital directory; user_roles; user_membership_revocations; staff_members
- **Correction:** Bind rows and requests to identity/hospital, invalidate obsolete responses; stale retention only same scope.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Reverse A/B response order, failure on B, account switch.
- **Exact dedicated PLAN association:** PLAN-047, PLAN-048, PLAN-049; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-38 — Ticket polling retains obsolete scope results

- **Module / severity:** Support / P2
- **Status:** NOT STARTED
- **Root cause:** Disable/cleanup does not invalidate in-flight sequence; hospital switch does not clear rows.
- **Exact source evidence:** modules/support/useTicketList.ts:14-35.
- **Database / boundary objects:** support_tickets; useTicketList client scope
- **Correction:** Scope-key rows, invalidate on cleanup/disable and clear cross-scope data.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Switch/disable/unmount during pending reads; no obsolete commits.
- **Exact dedicated PLAN association:** PLAN-055, PLAN-056; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-39 — Message pagination skips tied timestamps

- **Module / severity:** Support / P2
- **Status:** NOT STARTED
- **Root cause:** Cursor differs from ordering.
- **Exact source evidence:** support/api.ts:55-64 orders created_at and ID but cursor uses only created_at.
- **Database / boundary objects:** support_ticket_messages(created_at,id)
- **Correction:** Lexicographic created_at/ID cursor.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** More than page size at equal timestamp; every message once.
- **Exact dedicated PLAN association:** PLAN-058; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-40 — Attachment history assumes one complete response

- **Module / severity:** Support / P2
- **Status:** NOT STARTED
- **Root cause:** No continuation/complete read contract.
- **Exact source evidence:** support/api.ts:67-70 unpaginated list.
- **Database / boundary objects:** support_ticket_attachments(created_at,id)
- **Correction:** Stable paginated or complete checked reads with error handling.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Above actual API row cap, tied timestamps, failed second page.
- **Exact dedicated PLAN association:** PLAN-058; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** None explicitly attached in original audit; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

### FRS-41 — No React error boundary; phone Inventory actions are clipped

- **Module / severity:** Shared stability / mobile / P2
- **Status:** NOT STARTED
- **Root cause:** Uncaught rendering errors lack recovery; internal container clipping evades body-only overflow checks.
- **Exact source evidence:** No ErrorBoundary/componentDidCatch in src; App.tsx:110-124. Inspected 390px screenshots show Inventory header actions extending beyond the visible content while body overflow check stays false.
- **Database / boundary objects:** App render boundary; Inventory header; no database mutation
- **Correction:** Add scoped recoverable error boundaries and responsive header wrapping/internal overflow checks.
- **Dependencies:** Isolated environment, reviewed permission matrix and regression coverage; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Injected render exception, retry; 360/390/1024 viewport controls and keyboard/touch reachability.
- **Exact dedicated PLAN association:** None explicitly dedicated in original audit; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-02, EXEC-12; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Revert bounded presentation/read-state patch only, preserve persisted history; rerun scope/error regressions. No patch performed here.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Phone clipping reproduced in current screenshot.

### FRS-42 — No verified backup/restore or complete hosted isolated acceptance

- **Module / severity:** Release verification / P1
- **Status:** BLOCKED
- **Root cause:** Operational evidence incomplete.
- **Exact source evidence:** No backup inventory tool; no user supplied newest UTC snapshot; rollback SQL files exist, only Users & Roles local fixture rollback runs in this suite. No isolated hosted environment connected here.
- **Database / boundary objects:** all release controls; drizzle.__drizzle_migrations; hospital_profiles; hospital_setup_audit; save_hospital_setup; publish_hospital_setup; support_* functions; storage bucket files separately
- **Correction:** Verify newest daily snapshot in More → Database → Manage → Backups; storage recovery separately; restore and migration rollback in verified isolation; execute full acceptance.
- **Dependencies:** User-visible backup evidence; independent hosted environment; accounting/clinical policy approval; explicit hospital/role matrix and bounded sibling-call review.
- **Required regression:** Recovery drill plus entire A/B/role/concurrency/network/payment suite.
- **Exact dedicated PLAN association:** PLAN-026, PLAN-050, PLAN-051, PLAN-052, PLAN-053, PLAN-054, PLAN-057; plus PLAN-059–065 as relevant (original scope preserved).
- **Exact prior EXEC association:** EXEC-10; historical evidence only.
- **Historical impact:** No historical rows modified in this task; future correction must preserve original clinical/stock/payment evidence, no silent backfill/deletion.
- **Rollback:** Reviewed compensating forward/rollback change preserving historical rows and dependent callers; rehearse on actual-baseline isolated schema before use. No rollback executed for this finding in this task.
- **This-run evidence:** Original audited source/catalog evidence retained; not repaired or re-certified here. Prior EXEC only where listed; full business mutation test not run.

## 7. Ordered future roadmap and exact next bounded repair

| Order | Bounded work | Findings/dependencies |
|---|---|---|
| 0 | Harness/isolation/evidence only | FRS-32 local fix completed; FRS-42 BLOCKED |
| 1 | Explicit hospital authorization and effective privileges | FRS-01/02; separate bounded changes, no excluded-table ACL edits |
| 2 | Stock adjustment/movement integrity | FRS-01/30/33; historical review only |
| 3 | Pharmacy returns/refunds/supplier targeting | FRS-31/34; reviewed legacy exceptions FRS-33 |
| 4 | Patient identity and clinical persistence | FRS-03/05/06/08/09; no Follow-up logic edits |
| 5 | Clinic queue/read-only lifecycle | FRS-07/10; preserve booked slot IDs |
| 6 | Diagnostics clinical/catalog/action/payment safety | FRS-25/26/27/28/29 |
| 7 | Day Care / IPD atomic economics | FRS-11/12/13/14/15/16/17/18/19/20/21 |
| 8 | Accounts ownership/collection/tax reconciliation | FRS-20/22/23/24 |
| 9 | Staff backend history and selected scope | FRS-35/36; approved payroll policies first |
| 10 | Users/session races | FRS-04/37, related FRS-03 |
| 11 | Hospital Setup / customer OP booking | FRS-42; actual Patient App contract and private media recovery |
| 12 | Support scope/pagination | FRS-38/39/40 |
| 13 | Dashboard/shared recovery/mobile | FRS-41/42 and shared access regressions |

**Exact next repair, NOT executed here:** FRS-01/SYS-01 only: inspect all request/review/notification callers and effective0012/0013+0018 guards; unify explicit target-hospital action-role predicate for request/review, reject null/malformed/unowned/batch-mismatched records, append immutable actor audit in the locked transaction, preserve valid Approved row verbatim. Do not change general user_in_hospital globally. Use one bounded additive migration for this related group, versioned rollback preserving history, and reviewed compatibility with current Pharmacy stock/movement triggers. No exact new filename is assigned before design/review. Execute PLAN-034/035 and adjustment subset036,059/060/061/062/065 with admin/staff/pharmacist/reviewer/global-unlinked/multi-membership/anonymous/revoked, direct RPC + notification/UI, rollback and real backup acceptance. Effective privilege FRS-02 is a separate subsequent bounded change, not a wholesale excluded-module ACL rewrite.

SYS-01 remains BLOCKED until full A/B RPC/UI, invalid historical fixtures, concurrency, stock/movement balance, immutable audit, Inventory/Pharmacy regression, current rollback and confirmed backup all pass. Local harness parity does not clear it.

Remaining release blockers: verified successful backup/private-file recovery and actual restore; full actual-schema rollback; action-role/effective privilege coverage; clinical saves and non-destructive replacement; authoritative stock/payment events and cross-module ownership; human-only historical conflict review; all65 planned hosted acceptance scenarios; large-list/performance/session/fault tests; customer booking contract; safe mobile critical controls. Read-only preparation can continue; real-stock/money acceptance is NOT cleared.

## 8. Exact original PLAN and prior EXEC matrix (verbatim mapping)

These are copied from the complete original audit. “NOT EXECUTED” describes original/full acceptance; this task's local fixture/smoke results above are separate. Do not infer new execution from these rows.


Every planned mutation scenario below requires a independently verified isolated hosted environment and synthetic hospitals/users. “NOT EXECUTED” is intentional, not a pass. Read-only browser and fixture results are separately labelled; they do not replace business acceptance.

| Test ID | Module | Workflow / preconditions | Role | Expected result | Actual / evidence | Result | Severity | Related issue |
|---|---|---|---|---|---|---|---|---|

| PLAN-001 | Dashboard | Module cards/deep links; Existing admin session | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Only permitted routes render | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-03/04 |

| PLAN-002 | Dashboard | Metric/source/date reconciliation; Specified operational KPI contract | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | No failed query becomes zero; accurate count | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-16 |

| PLAN-003 | Patient Registration | Create new patient/reload; Synthetic unique patient | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Durable identity, valid demographics | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-08 |

| PLAN-004 | Patient Registration | Name/mobile/empty/error search; Shared family phone and two identities | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Correct family results, errors not empty | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-08/09 |

| PLAN-005 | Patient Registration | Select/edit/history preservation; Two patients with prior visits | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | No late response or lost identity/history | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-08 |

| PLAN-006 | Patient Registration | Concurrent duplicate registration; Two sessions matching demographics | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Defined duplicate policy without blocking family phone | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-08 |

| PLAN-007 | Clinic Management | Book doctor/last slot/token; Two synthetic callers/one slot | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Capacity and token cannot duplicate | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-07 |

| PLAN-008 | Clinic Management | Cancel/reschedule/history; Booked synthetic appointment | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | One confirmed transition, history retained | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-07 |

| PLAN-009 | Clinic Management | Queue cross-device/new booking; Second device adds appointment | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | New entry appears; no cancelled resurrection | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-07 |

| PLAN-010 | Clinic Management | Vitals/consultation/Rx save and clear; Network failure/stale editor | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | No false success or lost prescription | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-05/06 |

| PLAN-011 | Clinic Management | Slot edit booked IDs/overlap; Booked slots and concurrent editor | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Preserved IDs/counts and overlap rejected | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-07 |

| PLAN-012 | Day Care | Patient/procedure/create/cancel; Synthetic referral and treatments | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Correct identity and retained history | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-13/17 |

| PLAN-013 | Day Care | Generate bill/line failure/retry; Multiple treatment lines | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Atomic complete bill, no duplicate | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-13 |

| PLAN-014 | Day Care | Split/partial/full collect/refund; Lost response and existing balance | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Exactly once collection and proper role | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-11/15 |

| PLAN-015 | Day Care | Separate diagnostics settlement; Unpaid linked lab/treatment bill | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Treatment collection never marks lab paid | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-12 |

| PLAN-016 | Day Care | Issue/return/exchange stock; Synthetic batch and two sessions | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Balanced stock and immutable evidence | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-01/33 |

| PLAN-017 | IPD | Admission/bed/duplicate race; Two callers available bed/patient | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | One admission/bed/existing ledger | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-19 |

| PLAN-018 | IPD | Bed transfer/history; Synthetic active admission | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Atomic bed release/allocation and audit | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-19 |

| PLAN-019 | IPD | Advance/split/pay/refund retry; Lost response/concurrent collection | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Exact request-safe balances/events | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-20/21 |

| PLAN-020 | IPD | MAR/observations/clinical approval; Doctor/nurse roles and synthetic doses | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Authorized immutable dose and clinical record | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-03 |

| PLAN-021 | IPD | Finalize/discharge with due; Approved payload/final ledger | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Never auto-collect, explicit due approval, bed release | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-18/20 |

| PLAN-022 | IPD | Pharmacy partial/return sync; Two issues and refund | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Every source economy counted once | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-18 |

| PLAN-023 | Accounts & Revenue | Every source/ownership; Synthetic OPD/DC/lab/IPD/Pharmacy journey | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Single owning charge, no overlaps/omissions | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-22/24 |

| PLAN-024 | Accounts & Revenue | Collections/refunds/advances; Credit/partial/later payment | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Invoice is not cash, proper event period | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-20/22/27 |

| PLAN-025 | Accounts & Revenue | GST/report reconciliation; Full/partial returns/IST boundaries | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Correct signed tax and complete rows | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-23 |

| PLAN-026 | Accounts & Revenue | Failed page/timeouts/print; Second page fails/large report | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | No partial totals, retry and readable print | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-42 |

| PLAN-027 | Diagnostics | Order/sample/results/access; Lab/cashier/staff A/B roles | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Authorized server-enforced transitions | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-26 |

| PLAN-028 | Diagnostics | Result/reference replace failure; Old results and ranges with revisions | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Atomic save, history never lost | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-25/29 |

| PLAN-029 | Diagnostics | Cancel concurrent completion; Two sessions same lab order | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Conflict instead of false success | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-28 |

| PLAN-030 | Diagnostics | Collect/credit/cancel/refund; Credit, price correction, partial refund | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Recorded events, not status flags | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-27 |

| PLAN-031 | Diagnostics | Qualitative/ambiguous numeric range; Invalid numeric and overlapping ranges | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Unclassified or error, no inferred critical | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-29 |

| PLAN-032 | Inventory | Add/edit/archive master/reload; Synthetic stock item | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Durable authorized master/history | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-30 |

| PLAN-033 | Inventory | Purchase/receipt/new batch; Invoice duplicates and immutable identities | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Separate batches, no duplicate receiving | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-33 |

| PLAN-034 | Inventory | Adjustment request/review A/B; Explicit roles in two hospitals | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Target hospital authorization and actor audit | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-01 |

| PLAN-035 | Inventory | Negative/excess/null/historical input; Malformed synthetic adjustment | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Fail atomically; no changed stock/history | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-01 |

| PLAN-036 | Inventory | Concurrent approve/transfer; Same pending item/two reviewers | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | One balanced movement and immutable result | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-01/30 |

| PLAN-037 | Pharmacy | Prescription/save/accept/complete; Doctor/pharmacist target hospital | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Clinical complete cannot repost stock | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-18 |

| PLAN-038 | Pharmacy | Sale/dispense quantity/batch/tax; Duplicate lines/expired and inactive | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Exact quantity, correct tariff/tax and no negative stock | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-31/32 |

| PLAN-039 | Pharmacy | Sale request retry/concurrency; Lost response/two sales last stock | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | One posting and exact movements/events | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-32 |

| PLAN-040 | Pharmacy | Return/refund residual/legacy; Quantity 3/net ₹1 and legacy sale | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Exact paise, cap and safe legacy refusal | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-31/33 |

| PLAN-041 | Pharmacy | Supplier invoice/payment/advance; A+B memberships and mismatched target | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Authorized correct vendor/bill and ledger | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-34 |

| PLAN-042 | Pharmacy | Accounts/IPD reconciliation; Partial issues and later refunds | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | All events once, balances agree | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-18/22/24 |

| PLAN-043 | Staff & Payroll | Create/edit/deactivate/history; Synthetic staff and attributed children | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | No cascade/history loss | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-35 |

| PLAN-044 | Staff & Payroll | Attendance/leave uniqueness/corrections; Two submissions and role limits | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | No duplicates, audit corrections | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-35 |

| PLAN-045 | Staff & Payroll | Salary/advance/recovery posting; Approved payroll rules/events | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | No fabricated expense, immutable payments | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-35 |

| PLAN-046 | Staff & Payroll | PII/multi-hospital directory; A admin/B nurse and failures | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Minimized summaries, correct selected scope | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-36 |

| PLAN-047 | Users & Roles | Create/assign/edit/reset; A/B admin/doctor/staff | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Only manageable target roles, no self-grants | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-04/37 |

| PLAN-048 | Users & Roles | Deactivate/revoke/reactivate/session; Shared identity/hospital history | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Membership revoked, other tenant retained | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-37 |

| PLAN-049 | Users & Roles | Reverse scope response/directory pages; A/B responses out of order | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Only current scope complete directory | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-37 |

| PLAN-050 | Users & Roles | Audit and rollback; Denied action/history fixture | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Immutable attribution and safe rollback | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-42 |

| PLAN-051 | Hospital Setup | Atomic info/doctor/service save; Expected timestamp and two editors | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | No split identity/profile or lost update | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-42 |

| PLAN-052 | Hospital Setup | Upload/private replacement; Owned and foreign media paths | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Private files retained and foreign path denied | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-42 |

| PLAN-053 | Hospital Setup | Publish/customer OP booking contract; Approved synthetic public snapshot | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Allowlist public data, unpublished/private hidden | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-42 |

| PLAN-054 | Hospital Setup | Media expiry/revocation/offline; Old signed URL and replacement | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Expired/revoked access behaves safely | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-42 |

| PLAN-055 | Support | Create/reply/retry/transition; Hospital admin/platform and two sessions | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | One durable write, state CAS and immutable events | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-38 |

| PLAN-056 | Support | Internal notes/A-B privacy; Two hospitals and all roles | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Foreign tickets and internal notes hidden | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-38 |

| PLAN-057 | Support | Archive/reopen/notifications; Synthetic ticket/history | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | History retained and notices correct | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-42 |

| PLAN-058 | Support | Messages/ties/attachments/cap; More than one page at same timestamp | Hospital admin plus authorized module role; unauthorized staff and Hospital B control | Every record once, complete checked file reads | No isolated hosted execution; see findings/source | NOT EXECUTED | P1 | FRS-39/40 |

| PLAN-059 | Cross-module | Direct REST/RPC Hospital A versus B for each clinical/financial/staff/support table; verified isolated fixture and controlled fault setup | A/B admin, doctor, nurse, lab technician, pharmacist, cashier/receptionist, staff, anonymous, revoked | Denied foreign access; no data returned or mutated | Not attempted on production | NOT EXECUTED | P0 | FRS-01–42 as relevant |

| PLAN-060 | Cross-module | Rapid logout/login and expired/revoked session; verified isolated fixture and controlled fault setup | A/B admin, doctor, nurse, lab technician, pharmacist, cashier/receptionist, staff, anonymous, revoked | No previous identity data or permission response; safe login/retry | Not attempted on production | NOT EXECUTED | P1 | FRS-01–42 as relevant |

| PLAN-061 | Cross-module | Network lost after commit, API timeout, double-click; verified isolated fixture and controlled fault setup | A/B admin, doctor, nurse, lab technician, pharmacist, cashier/receptionist, staff, anonymous, revoked | Same request result exactly once; never false success | Not attempted on production | NOT EXECUTED | P1 | FRS-01–42 as relevant |

| PLAN-062 | Cross-module | Two simultaneous booking/stock/payment/review sessions; verified isolated fixture and controlled fault setup | A/B admin, doctor, nurse, lab technician, pharmacist, cashier/receptionist, staff, anonymous, revoked | Invariant balances and identity preserved without duplicates | Not attempted on production | NOT EXECUTED | P1 | FRS-01–42 as relevant |

| PLAN-063 | Cross-module | Repeated navigation/large lists/subscription cleanup; verified isolated fixture and controlled fault setup | A/B admin, doctor, nurse, lab technician, pharmacist, cashier/receptionist, staff, anonymous, revoked | Bounded requests/listeners and complete paginated results | Not attempted on production | NOT EXECUTED | P2 | FRS-01–42 as relevant |

| PLAN-064 | Cross-module | 360/390/tablet/desktop dialogs/printing/keyboard; verified isolated fixture and controlled fault setup | A/B admin, doctor, nurse, lab technician, pharmacist, cashier/receptionist, staff, anonymous, revoked | All critical controls reachable and text not clipped | Not attempted on production | NOT EXECUTED | P2 | FRS-01–42 as relevant |

| PLAN-065 | Cross-module | Reviewed rollback and backup restore/storage recovery; verified isolated fixture and controlled fault setup | A/B admin, doctor, nurse, lab technician, pharmacist, cashier/receptionist, staff, anonymous, revoked | Recovered schema/data/app match and private files restored | Not attempted on production | NOT EXECUTED | P1 | FRS-01–42 as relevant |


### Executed check matrix (narrow evidence only)

| Test ID | Module | Preconditions / role | Expected | Actual and evidence | Result | Severity / related |
|---|---|---|---|---|---|---|
| EXEC-01 | Shared | Current source; isolated mocks/PGlite | All existing tests execute | 156 passed, 15 skipped, suite exit 1 | FAIL full suite | P1 / FRS-32 |
| EXEC-02 | Shared routes | Existing injected admin, guarded writes, 3 viewports | 13 primary routes show main content | 39 checks; 0 page exceptions/body overflow | PASS route smoke only | P2 / FRS-41 |
| EXEC-03 | Shared routes | Reviewed read calls allowed, desktop/phone | Pages reach settled state | 26 checks; no HTTP errors/page exceptions | PASS loading smoke only | P2 |
| EXEC-04 | 8 tabbed modules | Admin; write interceptor | Tab becomes active/nonempty | 46 settled switches, no page errors; usage RPC blocked | PASS tab smoke; usage NOT EXECUTED | P2 |
| EXEC-05 | Registration | Unique unmatched search/admin | Registration option, no record mutation | Exact observed option and screenshot; no submit | PASS no-match read | P2 / FRS-08 |
| EXEC-06 | Inventory | Read catalog/before-after row | Valid adjustment unchanged | Full-row hash stable; linked batch stock49 and timestamp unchanged | PASS scoped preservation | P1 / FRS-01 |
| EXEC-07 | Database | Privileged read-only catalogs | Relevant tables RLS/buckets private | 111 RLS, 7 private | PASS structural, not attack test | P0 planned auth |
| EXEC-08 | Live stock/IPD | Aggregate SQL | No negative/conflicting stock/bed ownership | 0 negative; duplicate beds/patients/mismatches remain | FAIL operational integrity | P1 / FRS-19 |
| EXEC-09 | Accounts | SQL aggregate/source join | Snapshot and ledger agree | Quantified net/paid discrepancies and omitted labs | FAIL reconciliation | P1 / FRS-20/22/24 |
| EXEC-10 | Users & Roles | Synthetic PGlite current 0024 | Isolated guards/rollback work | All 18 tests passed, includes rollback/reapply fixture | PASS local only | P1 / FRS-42 |
| EXEC-11 | Security | Unchanged revision, quick/deep scans | No material findings | 3 warnings and reference-catalog info | FAIL safety clearance | P1 / FRS-09/14 |
| EXEC-12 | Mobile Inventory | Screenshot inspection at 390 | Header actions reachable | Internal action clipping despite body-width pass | FAIL presentation check | P2 / FRS-41 |


## 9. Exact migration identity inventory

Fresh production read-only ledger matches all25 checked-in hashes and local draft ledger. Timestamp is ledger created_at, not independently observed transaction completion time. No migrations created/applied here.

| File | Journal/ledger UTC | SHA256 |
|---|---|---|
| `drizzle/migrations/0000_clinic_atomic_slot_configuration.sql` | 2026-11-12T05:31:42.304000+00:00 | `603bbc629beb526cd13fe72df95e34a1e7d8713d1ad4a26be0148be1340c6cb1` |
| `drizzle/migrations/0001_guard_op_queue_start_cancel.sql` | 2026-11-12T06:11:26.653000+00:00 | `3a09e981bec75e175c9206e64fdfce60d819696a15ffa5505478a0441c482b0a` |
| `drizzle/migrations/0002_ipd_atomic_admission_integrity.sql` | 2026-11-12T06:51:42.430000+00:00 | `5c32a4518da935a6ea7ee83d7c1740e3002947f09fe1c54aca8695af28821440` |
| `drizzle/migrations/0003_ipd_payment_retry_and_permission_guards.sql` | 2026-11-12T06:52:50.806000+00:00 | `7664211a6f538a1631b306857ebbad8d380825947527028785d6cc079c11c7af` |
| `drizzle/migrations/0004_ipd_discharge_approval_and_history_protection.sql` | 2026-11-12T06:54:30.263000+00:00 | `f81be0d101100f5ddf9309bac36f317bac1b93a0c536e5823096a18b36ec5f9e` |
| `drizzle/migrations/0005_ipd_structured_medication_administration_and_vitals.sql` | 2026-11-12T06:56:25.885000+00:00 | `09bb8a51d35e1147eaf47dbe8c38b6029e0a345e077ca556723b960a6e84c359` |
| `drizzle/migrations/0006_ipd_clinical_corrections_and_reconciliation_review.sql` | 2026-11-12T06:57:57.484000+00:00 | `d265ef9c2d306f7d71622d77e79c57308610a9b1c1aefb3e2218ed29313015e4` |
| `drizzle/migrations/0007_ipd_admission_cancellation_and_clinical_audit.sql` | 2026-11-12T07:02:40.791000+00:00 | `c64c8962d89045b4b5d608c57cec742b936a9fc920cd71d8e99ccacaa265ffb0` |
| `drizzle/migrations/0008_restrict_chronic_conditions_read.sql` | 2026-11-13T06:48:00.484000+00:00 | `226ede7d0d7cd5266b7a7b8d3afb8767e62e5def415bbdc373818449ce4a5687` |
| `drizzle/migrations/0009_tenant_checks_and_billing_guards.sql` | 2026-11-14T07:59:50.929000+00:00 | `25e6b0d337a9b790002a51056ae595e081c0f83074db8b8d6044622dd8d82c25` |
| `drizzle/migrations/0010_hospital_setup_transactional_profiles.sql` | 2026-11-15T10:13:27.519000+00:00 | `008daf9a56ec4c3f34a522291b8cdbf056875caeccb781579978c01d0228eadf` |
| `drizzle/migrations/0011_hospital_setup_link_and_tariff_validation.sql` | 2026-11-15T10:17:34.861000+00:00 | `ce43680b1165e707e416c0a53d47fb0d52142cd28bff068da760e9e61659c563` |
| `drizzle/migrations/0012_p0_stock_adjustment_tenant_authorization.sql` | 2026-11-16T05:24:13.882000+00:00 | `6faa40df9ce39b997e45988978d4e7c6217cb0ff12c72778e94c232701645c51` |
| `drizzle/migrations/0013_p0_stock_audit_explicit_grant_lockdown.sql` | 2026-11-16T05:25:49.721000+00:00 | `2412be6235194be1e2bdd8cce3c5cb1296a31e4146bda2f5fa7c130d46726f50` |
| `drizzle/migrations/0014_pharmacy_prescription_integrity.sql` | 2026-11-16T05:56:08.884000+00:00 | `684d457e8529f9cb7c963dcc3c104ba06111545361eb4751dd01889e933d16bc` |
| `drizzle/migrations/0015_pharmacy_batch_stock_integrity.sql` | 2026-11-16T05:56:42.050000+00:00 | `b9153f9b86f3582950a0789e3371e30f74658b15a5e3b4d6c1a6db4ab26a0be8` |
| `drizzle/migrations/0016_pharmacy_atomic_sale_return_payment.sql` | 2026-11-16T05:58:22.447000+00:00 | `7357459f9c39be18fb3c00df39c74c0981d30117f4fc51c2a8f389b59c5d240e` |
| `drizzle/migrations/0017_pharmacy_procurement_security_audit.sql` | 2026-11-16T05:59:38.115000+00:00 | `79d7508671499190e5095b1d9c5b1e99387631b585c9b36c44cb6425d4a99199` |
| `drizzle/migrations/0018_pharmacy_supplier_retry_adjustment_guards.sql` | 2026-11-16T06:01:18.120000+00:00 | `369d000386c3fc394ce8b38b63d0bc3b96d9943a7572b5c57c5a963b226a7852` |
| `drizzle/migrations/0019_security_charges_appointments.sql` | 2026-11-17T18:13:02.830000+00:00 | `88aa8e3ac310ff5c6a574114fef6e5746fb42aaf7814717c2c33e36501672313` |
| `drizzle/migrations/0020_support_core_security_history_audit.sql` | 2026-11-17T19:02:47.177000+00:00 | `f37530ab75d16c0d2ea2c97f250c0456bd70b60da8eea6990d459da89a2059df` |
| `drizzle/migrations/0021_support_workflow_rpcs.sql` | 2026-11-17T19:04:54.917000+00:00 | `2958c9c6849403e0f02bb5f885e0202bc754d769e18db7b1d181db8382d4d0b1` |
| `drizzle/migrations/0022_support_attachments.sql` | 2026-11-17T19:05:26.587000+00:00 | `fbe903331be874ddbe6b29b572dbc9aab1c02de95f9d1276010e3e958700d8b1` |
| `drizzle/migrations/0023_support_attachment_storage_helpers.sql` | 2026-11-17T19:07:40.927000+00:00 | `99ba912a4da4a26d0abdd3383153a985df1f3f9ff8e05c3032cbdcc52ecc0829` |
| `drizzle/migrations/0024_users_roles_remediation.sql` | 2026-11-18T02:36:37.242000+00:00 | `068b40cca52d3c4959e92a2c8cfaab01a41706110d8d2eddf91c80d38077c5a1` |

## 10. Source evidence and execution trace

Evidence retained in `docs/release/phase2-first-execution/`: sanitized route results/script, before/final test transcripts, migration SHA256 JSON, issue register JSON and this report. No tokens, private patient rows, auth sessions, raw credentials or copied screenshots with actual hospital records are committed. Production changes: NONE. Draft hosted mutations: local session mint only; no business rows, storage or settings changed. Test fixture mutations: memory-only synthetic SQL. Source baseline preserved in git history; existing migration bytes unchanged.
