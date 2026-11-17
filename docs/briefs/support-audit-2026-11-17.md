# EzyOp HMS — Support Module Audit (Phase 1, read-only)

1. **Audit date:** 17/11/2026 (18:52 UTC)
2. **Source version:** git `a309467`
3. **Environment inspected:** project source, plus the live connected database via read-only catalogue and count queries. No records, policies, functions, storage or settings were changed. No synthetic accounts were created. No mutation tests were run. No authenticated browser session was used.

**Status: NOT READY** — **Readiness 4/10**

Isolation between hospitals for reading tickets is basically sound (RLS fails closed). The module is not ready because hospital administrators can directly edit fields that only the platform should control, there is no audit trail or notifications, the "live" updates do nothing, attachments don't exist, and support history can be deleted in bulk.

---

## 4. Architecture map (evidence)

| Layer | Object | Notes |
|---|---|---|
| Route | `/support` → `src/pages/Support.tsx` wrapped in `AdminRoute` (`src/App.tsx:93`) | Only hospital_admin or super_admin. Other roles are redirected to /dashboard |
| Module tile | `src/data/modules.ts:43` | |
| Hospital UI | `src/pages/Support.tsx` (183 lines) | List, New Ticket dialog, thread pane |
| Shared thread | `src/components/support/TicketThread.tsx` (178 lines) | Messages, composer, internal-note toggle, Resolve/Close (super_admin only) |
| Platform UI | `src/components/superadmin/SupportTab.tsx`, tab in `src/pages/SuperAdminConsole.tsx:269/393` | Cross-hospital list, client-side search/status filter |
| Table | `public.support_tickets` (20 cols) | FK hospital_id → hospitals **ON DELETE CASCADE**; unique `ticket_no` |
| Table | `public.support_ticket_messages` (8 cols, incl. unused `attachments jsonb`) | FK ticket_id → support_tickets **ON DELETE CASCADE** |
| Enums | `ticket_status` (open, in_progress, waiting_customer, resolved, closed), `ticket_priority`, `ticket_category` | |
| Triggers | `trg_ticket_defaults` → `assign_ticket_defaults()` (ticket no., SLA due time); `trg_ticket_msg_after_insert` → `on_ticket_message_insert()` (last message time, first response, unread counts, auto status); `trg_support_tickets_updated` | None is SECURITY DEFINER |
| RLS tickets | `super_admin_all_tickets` (ALL), `hospital_read_own_tickets` (SELECT), `hospital_admin_create_tickets` (INSERT), `hospital_admin_update_own_tickets` (UPDATE) | |
| RLS messages | `super_admin_all_ticket_msgs` (ALL), `hospital_read_own_ticket_msgs` (SELECT, internal_note=false), `hospital_reply_own_ticket_msgs` (INSERT), restrictive no-update/no-delete for non-super-admins | |
| Storage | bucket `support-attachments` private, **no size or file-type limit**, 0 objects; policies `support_attach_super_admin_all`, `support_attach_hospital_admin_own` (folder = hospital id) | No UI uses it |
| Realtime | Code subscribes to both tables, **but neither table is in the realtime publication** | Subscriptions receive nothing |
| Edge functions / notifications | None for Support | |
| Grants | Migration grants SELECT/INSERT/UPDATE on tickets and SELECT/INSERT on messages to `authenticated` | Live grant check returned no rows to the read-only role: **unverified** |

**Live data:** 4 tickets across 2 hospitals (2 open/high, 2 resolved/urgent), **0 messages**, 0 internal notes, 0 assigned, 0 attachments, 0 orphans, 0 invalid hospital links. 1 ticket (TKT-2026-1009) was created by a user who no longer belongs to that hospital. None of the 4 has a first response recorded. 0 users currently belong to more than one hospital.

## 5. Feature inventory

| # | Capability | Status |
|---|---|---|
| 1 | Create ticket | Exists (hospital_admin only) |
| 2 | Subject | Exists, required (client and NOT NULL) |
| 3 | Description | Exists, optional, no length limit |
| 4 | Category | Exists (enum) |
| 5 | Priority | Exists — chosen by the hospital, which sets the SLA |
| 6 | Attachments | **Missing** (column and bucket exist, no UI) |
| 7 | Submit | Exists; success shows only after the database returns the row ✔ |
| 8 | View details | Exists |
| 9–10 | Reply / receive response | Exists; responses appear only after reselecting or reloading (no working live updates) |
| 11 | Change status | super_admin UI only (Resolve/Close). Backend also lets hospital_admin change it (see SUP-01) |
| 12 | Close | super_admin UI |
| 13 | Reopen | Only implicitly: a hospital reply to a *resolved* ticket sets it to open. Closed tickets cannot be reopened from the UI |
| 14 | Previous tickets | Exists (unpaginated) |
| — | Assignment, escalation, agent queue, `waiting_customer` use | **Missing** (columns/enum value exist, nothing writes them) |
| — | Hospital-side search/filter | **Missing** (platform side has client-only search) |
| — | Unread indicators | Counters are maintained but never shown or reset |
| — | Duplicate-submit guard | Button disabled while saving only; no request key |

## 6. Ticket lifecycle (actual)

`open` → (support reply) `in_progress` → (support button) `resolved` → (hospital reply) `open`; any → `closed` (support button). `waiting_customer` is never set. Transitions are **not enforced in the database**; any permitted updater can set any status. Closed tickets: the composer is hidden in the UI, but the insert policy does **not** check status, so a direct request can still reply.

## 7. Actual role permissions (backend)

| Action | super_admin | hospital_admin | doctor / nurse / staff / lab_technician / pharmacist / receptionist |
|---|---|---|---|
| Open /support page | ✔ | ✔ | ✘ (UI redirect) |
| Read own-hospital tickets | ✔ all hospitals | ✔ | **✔ via direct request** (SELECT policy has no role check) |
| Create ticket | ✔ | ✔ | ✘ |
| Reply | ✔ (any sender_id) | ✔ | **✔ via direct request** (insert policy has no role check) |
| Update ticket (any column) | ✔ | **✔ any column** | ✘ |
| Delete ticket | ✔ (cascades messages) | ✘ | ✘ |
| Internal notes | ✔ read/write | ✘ hidden ✔ | ✘ hidden ✔ |
| Edit/delete messages | ✔ | ✘ | ✘ |
| Attachments (storage) | ✔ | own-hospital folder, any file | ✘ |

There is no separate platform "support agent" role; all platform support = full super_admin.

## 8–9. Isolation, RLS and storage findings

Isolation between hospitals relies on `get_user_hospital_id()`, which returns NULL unless the user belongs to exactly one hospital. This **fails closed**, so Hospital A cannot read, reply to or update Hospital B tickets, and changing `hospital_id` or a ticket ID in a request is blocked by the WITH CHECK clauses. *Established by inspection, not by execution.* Hidden tickets are protected by RLS, not just by the UI. Internal notes are excluded server-side.

## 10–14. Integrity, notifications, UX, performance and audit

See register. Summary: no notifications of any kind; no audit table; dates use browser locale, not dd/mm/yyyy; load errors are silently shown as "No tickets yet"; no pagination; live updates inert.

---

## 15. Issue counts

**P0: 0 · P1: 5 · P2: 10 · P3: 4**

## 16. Findings register

All findings come from source/catalogue inspection. **None were reproduced by execution.**

| ID | Sev | Finding | Root cause / objects | Impact | Recommended correction | Regression test |
|---|---|---|---|---|---|---|
| SUP-01 | P1 | Hospital admins can directly change any ticket column: status, priority, `sla_due_at`, `first_response_at`, `assigned_to`, unread counts, `created_by`, `ticket_no`, `closed_at` | `hospital_admin_update_own_tickets` has no column restriction; no guard trigger | Falsified SLA/response records, self-closing or un-closing, impersonating the creator | Revoke direct UPDATE; move changes into SECURITY DEFINER functions (e.g. hospital may only reopen/close own ticket) plus a guard trigger | T-G05, T-C04 |
| SUP-02 | P1 | Read and reply have no role check: any hospital role can read every ticket in its hospital and post replies through direct requests, even though the page is admin-only | `hospital_read_own_tickets`, `hospital_reply_own_ticket_msgs` | Clinical staff see billing/admin tickets; access is inconsistent with the UI | Decide policy (admin-only vs creator + admin); enforce role in RLS | T-G02, T-G03 |
| SUP-03 | P1 | Deleting a hospital or a ticket permanently deletes all its conversation history; super_admin may delete tickets | FK `ON DELETE CASCADE` ×2; `super_admin_all_*` ALL | Irrecoverable loss of support history | Change to RESTRICT, archive instead of delete, remove DELETE from super_admin policies | T-J04 |
| SUP-04 | P1 | No audit trail for creation, status/priority changes, assignment, closure, reopening or admin access | No audit table/trigger | Disputes and SLA claims cannot be evidenced | Append-only `support_ticket_events` written by triggers/functions | T-N01–N05 |
| SUP-05 | P1 | Replies to closed tickets are blocked only in the UI | Insert policy ignores status | Workflow bypass | Add status check (or a reply function) in the database | T-D04 |
| SUP-06 | P2 | "Live" updates never fire: neither table is published for realtime | Publication missing; subscriptions in `Support.tsx`, `TicketThread.tsx`, `SupportTab.tsx` | Users miss replies until they re-open the ticket | Either add a scoped publication or use polling plus focus refresh | T-D06 |
| SUP-07 | P2 | No notifications (in-app, email, push) for any support event | None implemented | Hospitals and support team aren't told about replies | Emit through existing notification engine, without message bodies | T-I01–I06 |
| SUP-08 | P2 | Attachments not implemented; bucket has no size/file-type limit; storage policy is not tied to a ticket | `support-attachments` config/policies | If enabled as is: any file of any size, orphans | Set limits, path `hospital/ticket/file`, check ticket ownership, use signed URLs | T-E01–E08 |
| SUP-09 | P2 | Load errors are ignored and shown as an empty list | `load()` in Support.tsx, SupportTab.tsx, TicketThread.tsx discards `error` | False "No tickets yet" | Show error and retry | T-A06 |
| SUP-10 | P2 | Thread header keeps showing the old status after Resolve/Close, and new replies don't refresh the badge | `selected` is a stale snapshot | Misleading status | Re-select from the refreshed list | T-C06 |
| SUP-11 | P2 | Status changes are blind writes with client-side timestamps; no compare-and-set | `statusUpdate()` | Concurrent agents overwrite each other; clock skew | Server function with expected-status check and `now()` | T-K03 |
| SUP-12 | P2 | No duplicate-submission protection beyond a disabled button | No request key/unique constraint | Duplicate tickets on retry | Client request key + unique index | T-K01 |
| SUP-13 | P2 | Hospital chooses priority, which directly sets SLA; no triage | `assign_ticket_defaults` | Everything marked urgent | Support-side triage/override | T-C05 |
| SUP-14 | P2 | No pagination for tickets or messages; platform search is client-side | `.select("*")` without range | Degrades with volume | Server pagination/filters | T-M01–M03 |
| SUP-15 | P2 | Super admin can post messages with any `sender_id`/`sender_role`; messages show only "Support"/"Hospital", no names | ALL policy; free-text sender_role | Weak attribution | Set sender from `auth.uid()` server-side; check-constrain role | T-G08 |
| SUP-16 | P3 | Timestamps use browser locale, not dd/mm/yyyy | `toLocaleString()` | Inconsistent with app rule | Use shared formatter | — |
| SUP-17 | P3 | Fixed-height two-column grid stacks on mobile, so both panes share one screen height | `h-[calc(100vh-220px)]` | Cramped on phones | Show list or thread on mobile | T-L01–L03 |
| SUP-18 | P3 | Unread counters are kept but never displayed/reset; `admin_unread_count` defaults to 1 | Schema/trigger | Unused data | Show and reset, or remove | — |
| SUP-19 | P3 | Free-text description has no length limit or patient-data warning | Form/schema | Patient data may be pasted into tickets | Length limit and "don't include patient details" hint | — |

**Review notes (no change made):** TKT-2026-1009's creator is no longer a member of that hospital. None of the 4 tickets has a first response recorded, and 2 were resolved with no messages at all.

## 17. Planned test suite — all PLANNED — NOT EXECUTED

Test data: synthetic Hospital A (Admin A, Doctor A, Receptionist A) and Hospital B (Admin B, Doctor B), plus one super_admin, in an isolated copy only.

| ID | Scenario | Role / context | Expected | Pass criteria |
|---|---|---|---|---|
| T-A01 | Create valid ticket | Admin A | Row in A, ticket no. assigned, success after DB reply | Exactly 1 row |
| T-A02 | Empty subject / contact | Admin A | Rejected | No row |
| T-A03 | Insert with hospital_id = B | Admin A | RLS denial | No row |
| T-A04 | Insert with created_by = other user | Admin A | Denied | No row |
| T-A05 | Create ticket | Doctor A direct request | Denied | No row |
| T-A06 | List load fails | Admin A | Error, not "No tickets" | Error visible |
| T-C01–C03 | Open→in_progress→resolved→reopen→closed | super_admin / Admin A | Only allowed transitions | Matches model |
| T-C04 | Admin A sets priority/SLA/first_response directly | Admin A | Denied | Unchanged |
| T-C05 | Support re-triages priority | super_admin | Allowed, audited | Event row |
| T-C06 | Header status after Resolve | super_admin | Updates immediately | Badge correct |
| T-D01 | Reply to own ticket | Admin A | Saved, attributed | sender = Admin A |
| T-D02 | Empty/whitespace reply | any | Rejected | No row |
| T-D03 | Reply to B ticket | Admin A | Denied | No row |
| T-D04 | Reply to closed ticket via direct request | Admin A | Denied | No row |
| T-D05 | Internal note visibility | Admin A, Doctor A | Not returned | 0 rows |
| T-D06 | Reply appears on other device | super_admin → Admin A | Appears without reload | ≤ poll interval |
| T-E01–E08 | Upload size/type, cross-hospital path, download B file, public URL, signed URL expiry, orphan on failure | Admin A/B | Denied / limited | No access |
| T-F01–F09 | The 9 isolation cases in the brief (view, read, modify, reply, download, URL ID swap, hospital_id swap, direct request, impersonation) | Admin A vs B | All denied | 0 rows/denied |
| T-G01–G08 | Each role × create/read/reply/update/close/internal/assign/priority; super_admin sender spoof | all roles | Matches agreed matrix | Matrix match |
| T-H01–H03 | Platform agent cross-hospital access; hospital admin cannot reach console | super_admin, Admin A | Only platform role | Redirect + RLS denial |
| T-I01–I06 | Notification per event, no duplicates, no body leakage | all | One notice, right recipient | Exactly 1 |
| T-J01–J04 | Orphans, bad references, ticket no. uniqueness, delete blocked | DB | Constraints hold | Error raised |
| T-K01–K03 | Double submit, concurrent replies, concurrent status change | Admin A, 2× super_admin | No duplicates, conflict detected | 1 row, 1 winner |
| T-L01–L03 | 390 / 768 / 1280 px create and reply | Admin A | Usable, no overflow | Screenshots |
| T-M01–M03 | 5,000 tickets / 1,000 messages | — | Paged, < 1 s queries | Timings |
| T-N01–N05 | Audit rows for each event; users cannot edit/delete them | all | Immutable | Denied |

## 18. Recommended remediation order

1. SUP-01, SUP-05, SUP-11: ticket changes go through database functions only, with allowed transitions.
2. SUP-03, SUP-04: stop cascading deletes and add an append-only event history.
3. SUP-02: agree the role matrix and enforce it in RLS (and replace `has_role` + `get_user_hospital_id` with `user_in_hospital`, per project rules).
4. SUP-06, SUP-07, SUP-09, SUP-10: reliable refresh, notifications and error states.
5. SUP-12–15: duplicates, triage, pagination, attribution.
6. SUP-08 attachments (only once storage rules are fixed). Then the P3 items.

## 19. Deployment blockers

SUP-01 to SUP-05; no executed isolation/role tests (§17); no verified database backup; live grant list unverified.

## 20. Final readiness score

**4/10 — NOT READY**
