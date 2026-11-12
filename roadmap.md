# Clinic Management QA audit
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