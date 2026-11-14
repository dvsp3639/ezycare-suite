# Accounts & Revenue remediation

## Outcome
Repair the existing Accounts and Payables workflows rather than create a new accounting system. Preserve the current navigation, hospital design, financial history and stronger IPD controls. Every original finding, ARQA-01 through ARQA-24, gets a recorded fix and verification status.

## Safety gates
- The current backend serves both preview and the published hospital application. **Do not apply unverified financial migrations there.** First establish an isolated backend copy, synthetic test hospital and role-specific test sessions, and verify a recent backup plus restore procedure.
- Historical duplicate invoices, discharge snapshot discrepancies and incomplete payment evidence remain unchanged. Produce review lists, not automatic repairs.
- Obtain accountant/admin agreement on permission assignments, charge ownership, accounting recognition, return valuation/free-unit handling and GST treatment. Where evidence is incomplete, show provisional or unavailable figures rather than invent transactions or final profit.
- The attachment ends mid-item in its final readiness-report section. Deliver the report described below using the complete acceptance requirements present in the brief.

## Implementation stages

### 1. Baseline and recognition contract
Complete inspection of originating OPD, IPD, Pharmacy, Diagnostics, Day Care, payroll and procurement workflows, including all relevant functions, overloads, grants, triggers, constraints and indexes. Save a findings-to-fix checklist covering every original finding.

Map each source's charge, discount, tax, net amount, collection, reversal, balance, hospital, stable source ID and charge/payment timestamps. Distinguish imported allocations from new collections. Existing sources without durable collection-date or refund evidence must be flagged explicitly; an order date or Paid status is not a verified cash event.

### 2. Authorization and protected posting
Use existing role and module-permission infrastructure, with separate financial action permissions. Keep roles out of profiles. Validate hospital membership and each operation on the server; fail closed. Close self-granted module-permission paths that would bypass the financial permission matrix while preserving legitimate staff administration.

Restrict direct posting, alteration and deletion of supplier/payment/return/audit records. Preserve approved procurement, IPD and clinical workflows. Add actor-attributed, immutable audit entries for financial creation, approval, correction, cancellation, refund and export where required.

### 3. Supplier, procurement and reversal integrity
Harden existing supplier functions with consistent lock ordering, latest-balance validation and durable request keys retained across uncertain retries. Check vendor, invoice, hospital and invoice/vendor relationships independently, including billless advances. Allocate only available same-vendor advance funds.

Lock return lines and stock; reject excessive purchased/previously returned/free quantities and insufficient stock. Derive credit from approved original purchase economics, never caller-supplied rates. Post stock movement, supplier credit and audit atomically.

Detect historical normalized invoice duplicates without merging them. Guard future posting under serialized invoice identity checks until an approved historical review allows stronger uniqueness constraints. Replace Accounts header-only purchase entry with the existing validated procurement flow. Replace hard deletion with reasoned, server-confirmed cancellation/reversal preserving history. Harden IPD refund retries without weakening existing locks or approval checks. Route future Day Care collection through its detailed collector; flag legacy evidence gaps.

### 4. Authoritative reporting and reconciliation
Read current IPD totals and actual payments from the existing ledger, including active admissions and post-discharge payments. Keep discharge summaries as snapshots and show differences separately.

Recognize imported source charges once, and original cash collections once. Preserve source references, item-level Pharmacy linkage and IPD discounts/tax without blindly subtracting full source invoices from an IPD net bill. Include Diagnostics-owned Day Care lab collections once; preserve existing zero-priced case items.

Show billed, collected, refunded and outstanding separately, including Credit and partial balances. Payment-mode reporting uses actual split collection amounts. Add source, snapshot, supplier and legacy payment-evidence reconciliation reports.

Separate cash-basis operational reporting from provisional accrual reporting. Supplier settlements are cash outflows, not automatic COGS; inventory purchases and salary advances are not automatically operating expenses. Finalized profit waits for approved policies and reliable consumption/cost evidence. GST uses recorded transaction-level tax, including credit signs and IPD tax; do not infer CGST/SGST, exemption or jurisdiction.

### 5. Existing screen reliability
Keep all seven existing tabs. Repair wrapping/access, period filters, paise display, source errors, loading/empty states, report freshness and tenant-scoped caching. Use explicit IST half-open timestamp ranges. Clearly separate period activity from all-time/as-of supplier balances.

Use complete server aggregates with paginated details rather than totals derived from capped lists. Refresh Accounts and Payables only after confirmed mutations. Export valid CSV with quote/newline escaping and retained formula defense. Add a scoped printable report that is not hidden by Diagnostics print rules. Reports include hospital, period, accounting basis and generation timestamp.

### 6. Isolated acceptance and delivery
Run synthetic end-to-end tests against the isolated backend, not real financial records. Exercise retries, two-session concurrency, direct API restrictions, tenant isolation, complete source journeys, large datasets, timezone boundaries, error recovery, export/print and restore/rollback evidence. Inspect desktop and mobile output.

Deliver a readiness report containing original finding ID, root cause, changed files/database objects, applied-versus-staged migration status, test evidence, historical review items, remaining blockers and deployment decision. A successful toast, unit test or migration-tool result alone is not production readiness.

## Findings-to-fix checklist

| Finding | Required correction |
|---|---|
| ARQA-01 | Current IPD ledger, actual payment events and snapshot reconciliation |
| ARQA-02 | Stable-source exactly-once charge/collection recognition |
| ARQA-03 | Include Diagnostics-owned Day Care investigations once |
| ARQA-04 | Actual partial/Credit balances and split-mode collections |
| ARQA-05 | Separate cash/accrual basis; provisional result, not invented profit/COGS |
| ARQA-06 | Server-enforced granular financial viewing and mutation permissions |
| ARQA-07 | RPC-only protected supplier/return/audit posting |
| ARQA-08 | Supplier locking, durable request identity and retry/concurrency safety |
| ARQA-09 | Same-vendor advance allocation, locked available balance |
| ARQA-10 | Tenant-scoped vendor lookup and reference validation |
| ARQA-11 | Locked eligible quantities/stock and original-economics return credit |
| ARQA-12 | Historical duplicate review; safe future invoice identity protection |
| ARQA-13 | Reuse validated procurement instead of arbitrary paid headers |
| ARQA-14 | Preserve history with audited reversal/cancellation and confirmed outcomes |
| ARQA-15 | Fail incomplete reports closed; surface source/loading/errors |
| ARQA-16 | Retry-safe refunds and explicit reversal ownership/evidence |
| ARQA-17 | Detailed future Day Care payment events; legacy evidence review |
| ARQA-18 | Recorded tax and credit-note reconciliation; no invented jurisdiction |
| ARQA-19 | IST charge/payment dates and consistent report scope |
| ARQA-20 | Complete authorized aggregates and independent detail pagination |
| ARQA-21 | Valid CSV encoding with retained formula protection |
| ARQA-22 | Visible scoped print output matching filtered report |
| ARQA-23 | Accessible seven-tab desktop/mobile navigation |
| ARQA-24 | Audited financial actions, currency precision and tenant-aware freshness |

## Acceptance values
- ₹1,000 billed / ₹400 collected → ₹600 due; modes total ₹400, not ₹1,000.
- ₹10,000 billed / ₹4,000 collected → ₹6,000 due.
- ₹10,000 billed / ₹2,000 Cash + ₹3,000 UPI + ₹1,000 Card → ₹4,000 due.
- ₹20,000 IPD ledger / ₹15,000 collected → ₹5,000 due, irrespective of discharge snapshot.
- Day Care diagnostic collection and IPD-imported diagnostic charge each appear once under their approved ownership.
- Wrong-vendor/overallocated advances and insufficient-stock/excess-quantity returns fail atomically.
- Same request replay returns the same posting; changed payload and competing overpayments fail without duplicate money or stock movement.

## Technical approach
React/Vite remains the frontend; existing backend tables and ledgers remain authoritative. Use backward-compatible SQL functions, indexes and guards through the migration tool **only against a verified isolated backend first**. Reuse existing Accounts/Payables services and action dialogs. Keep calculation, recognition and serialization helpers small and regression-tested; PostgreSQL numeric values remain authoritative, with minor-unit arithmetic for display aggregations. Document structural rules in AGENTS.md and maintain roadmap status throughout implementation.