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
- [ ] Atomic admission and bed allocation, independent admission numbers, authorization and audit protection.
- [ ] Payment locking, idempotency, financial permissions and reliable billing reads.
- [ ] Admission lifecycle, bed synchronization and reviewed historical conflict reconciliation.
- [ ] Clinical sign-off/correction, admission-linked vitals and structured medication administration.
- [ ] Pharmacy/lab retry, return and synchronization regression verification.
- [ ] Discharge approval, authorized due discharge, finalization and historical correction.
- [ ] Isolated regression/security/integration testing and implementation/readiness report.
- [ ] Production backup, staging-copy migration and rollback verification (requires verified backup/staging access).