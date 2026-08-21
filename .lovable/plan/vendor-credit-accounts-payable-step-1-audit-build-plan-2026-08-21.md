# Vendor Credit / Accounts Payable — Step 1 Audit + Build Plan

## A. What already exists (audit)

**Inventory master (single source of truth)**
- `inventory_items` (stock, batch_no, expiry_date, unit_price, selling_price, gst_percent, item_class Medicine/Consumable) + `medicines` for pharmacy.
- Stock movement already handled by existing RPCs (pharmacy sale, day care issue/return, transfers). No new inventory needed.

**Purchase entry**
- `purchase_bills` (vendor as free text, invoice_no, bill_date, subtotal, gst_amount, discount, total_amount, net_payable, payment_mode, payment_status, approval/verify/import audit columns, source_files, manual_corrections, warnings).
- `purchase_bill_items` (medicine_id, batch_no, expiry_date, quantity, free_quantity, purchase_rate, mrp, gst, amount).
- `import_purchase_invoice(_supplier,_invoice,_items,_audit)` RPC — atomic: creates bill + items and increases stock exactly once. Used by the AI Purchase Invoice wizard (`UniversalScanner`) and shown in `PurchaseInvoiceRepository`.

**Supplier**
- `vendors` table exists (name, contact, email, gst_no, categories, rating, avg_delivery_days, last_order_date) with `inventoryService.getVendors/createVendor/updateVendor`. Currently no UI screen and not linked to `purchase_bills` (vendor stored as text).

**Payments / Accounts**
- There is **no** `payment_transactions` ledger table — the "centralized payment engine" is currently per-module (pharmacy_orders, daycare_bills, lab_orders, appointments each hold payment_mode/status).
- `accountsService.getExpenses` already pulls `purchase_bills` as "Purchase" expenses; `getRevenue` aggregates patient revenue. Accounts page renders P&L from these.

## B. What is reused (no duplicates)
- `vendors` table → extended into Supplier Master (no new supplier table).
- `purchase_bills` / `purchase_bill_items` / `import_purchase_invoice` → extended for credit terms & payable (no new purchase system).
- `inventory_items` stock engine → untouched; returns reuse the same update path.
- `accountsService` → payable figures added as a separate read, no re-calculation of existing revenue.

## C. Minimum changes required

**Database (additive only)**
1. `vendors`: add `contact_person`, `mobile`, `address`, `payment_terms`, `credit_days` (default 30), `status` ('Active'/'Inactive').
2. `purchase_bills`: add `vendor_id` (FK vendors, nullable), `received_date`, `po_number`, `payment_terms`, `credit_days`, `due_date`, `paid_amount` (default 0), `outstanding_amount`, keep existing `payment_status` but standardise values UNPAID / PARTIALLY PAID / PAID / OVERDUE.
3. New `vendor_payments` — one row per payment split (bill_id nullable for advances, vendor_id, amount, mode, ref_no, paid_on, created_by, notes). This is the payable-side ledger; patient-side flows are untouched.
4. New `purchase_returns` + `purchase_return_items` — item, batch, qty, reason, value; reduces stock and creates a supplier credit. Original invoice never modified.
5. RPCs (SECURITY DEFINER, atomic):
   - `record_vendor_payment(_vendor_id,_bill_id,_splits jsonb,_notes)` — inserts splits, recalculates paid/outstanding/status on the bill.
   - `create_purchase_return(_bill_id,_items jsonb,_reason)` — decreases stock, creates return + credit, adjusts payable.
   - `allocate_vendor_advance(_vendor_id,_bill_id,_amount)`.
   - Trigger to set `due_date = bill_date + credit_days` and keep status/OVERDUE consistent.
6. Audit: `vendor_ledger_audit` rows written by each RPC (user, time, action, reference, amount). No hard deletes — reversals only.

**Frontend**
- `src/modules/payables/` — types, services, hooks (mirrors existing module structure).
- Inventory page: new **Suppliers** tab (CRUD + search + activate/deactivate) and **Payables** tab (supplier ledger, filters by date/supplier/status, summary cards: Total Purchases / Paid / Outstanding / Overdue / Advances / Returns).
- `VendorPaymentDialog` — split payment rows (Cash/UPI/Card/Bank/Other), full/partial, validates total ≤ outstanding.
- `PurchaseReturnDialog` — pick bill items, qty ≤ purchased, reason.
- `PurchaseInvoiceRepository`: add Due Date / Paid / Outstanding / Status columns and Pay / Return actions (existing view untouched otherwise).
- Purchase invoice wizard: add Supplier picker (from vendors), Received Date, PO No., Payment Terms, Credit Days.
- Accounts page: a **Payables** section showing purchases, supplier payments, outstanding, overdue, advances, returns — read from the new service, patient revenue untouched.

**Rollout order**: Stage 2 (supplier master) → 3/4 (invoice + credit terms, verify stock increments once) → 5 (payments) → 6 (ledger) → 7 (returns) → 8 (advances) → 9 (accounts) → 10 (audit) → 11 regression pass over pharmacy sale, prescription order, day care medicine/consumable, lab payment, OP/IP billing, inventory movement.

## D. Architecture note to confirm
The prompt assumes a centralized payment engine exists. It does not yet — payments live per module. Plan: keep vendor payments in a dedicated `vendor_payments` ledger built to the same shape, so a future unified ledger can absorb it without rework. Payables stay strictly separate from patient revenue.
