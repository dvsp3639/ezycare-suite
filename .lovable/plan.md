# Fix IPD Refresh Charges upsert

## Scope
Correct only the existing IPD billing refresh path and its ledger schema; keep the current billing ledger as the financial source of truth.

## Implementation
1. Add explicit source identity fields to imported ledger rows where missing: admission, patient, source module, source table, and source transaction ID.
2. Before enforcing uniqueness, audit duplicate source keys. The current database contains no duplicate imported source keys; the only ledger row is a custom charge with no source identity and remains untouched.
3. Replace the partial index that PostgreSQL cannot infer from the current `ON CONFLICT` clause with an exact unique source-identity index for `(bill_id, source_module, source_ref_table, source_ref_id)`. Null source IDs remain allowed for custom charges.
4. Update `ipd_bill_sync_charges` so its conflict target exactly matches that index and imported rows retain admission/patient/source metadata. Keep `ON CONFLICT`; do not suppress database errors.
5. Update charge snapshots to pass the current admission and patient identity while retaining module-specific immutable transaction IDs.

## Verification
- Run database linting.
- Exercise the real refresh function repeatedly on one draft bill and confirm first import adds rows while subsequent imports add none and totals remain unchanged.
- Add two distinct source IDs in the verification transaction and confirm neither is merged.
- Confirm Billing and Discharge read the same bill ledger; run existing billing regression tests.

## Technical note
The failure is caused by `ipd_bill_items`: `ON CONFLICT (bill_id, source_ref_table, source_ref_id)` does not infer its partial unique index because the statement has no matching predicate. The repaired key includes source module to avoid cross-module collisions and is scoped to the admission through its one-to-one bill.
