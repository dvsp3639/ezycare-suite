# EzyOp HMS — Users & Roles: Phase 1 Read-Only Audit (17/11/2026)

Scope: read-only inspection of code, edge function and live database definitions. No code, schema, policy or record was changed. No synthetic accounts were created and no tests were executed (all tests below are PLANNED, not passed).

## 1. Architecture map
| Layer | Object |
|---|---|
| Route | `/users-roles` → `AdminRoute` (hospital_admin OR super_admin, client-side) → `src/pages/UsersRoles.tsx` |
| API | Edge function `admin-api`, paths `hospital-users` (GET/POST), `hospital-users/:roleId` (PUT edit, PATCH password, DELETE) using the service-role client |
| Identity | `auth.users` → `profiles` (user_id UNIQUE, FK CASCADE) |
| Role / tenancy | `user_roles(user_id, role, hospital_id)` UNIQUE(user_id, role, hospital_id); FK to auth.users and hospitals, both ON DELETE CASCADE |
| Module access | `user_module_permissions(user_id, hospital_id, module_id)` UNIQUE(user_id, module_id) |
| Session bootstrap | `admin-api/me` returns roles + `allowed_modules` → `AuthContext` → `AppSidebar` / `DashboardPage` filter modules |
| Helpers | `has_role`, `get_user_hospital_id`, `user_in_hospital` (all SECURITY DEFINER, search_path=public, no anon execute) |
| Related | Staff & Payroll "Create Login Access" calls the same endpoint; `staff_members` is a separate HR table (no user link constraint) |

Dependency with other modules: every module's data RLS keys on `get_user_hospital_id`/`user_in_hospital` + `has_role`. **Module permissions are only used to hide sidebar/dashboard tiles**; no module route (Pharmacy, Accounts, IPD, Staff & Payroll, Diagnostics, Inventory, etc.) or table policy checks `user_module_permissions`.

## 2. Actual role model
Enum `app_role`: super_admin, hospital_admin, doctor, nurse, staff, lab_technician, pharmacist, receptionist. There is no "Accounts Staff", "Inventory Staff" or custom hospital-defined role. Live counts: hospital_admin 3, doctor 9, lab_technician 3, nurse 2, pharmacist 1, receptionist 1, super_admin 1; 76 module-permission rows; 0 users in multiple hospitals; 0 non-super-admin roles without hospital; 20 profiles where id ≠ user_id.

Effective permission matrix (from code/policies; not yet tested):
| Capability | hospital_admin | doctor/nurse/staff/lab/pharm/reception | super_admin |
|---|---|---|---|
| View Users & Roles page | Yes (own hospital) | Redirected (client only) | Notice → Master Console |
| Create/edit/delete hospital users | Yes via admin-api | No via admin-api | Not via this page |
| Write `user_roles` directly | No | No | Yes |
| Write `user_module_permissions` directly | **Yes, any hospital (see F-01)** | **Yes, own hospital incl. self (F-02)** | Yes |
| Open any module by URL | Yes | **Yes, regardless of permissions (F-03)** | Yes |
Action-level (approve/export) permissions do not exist as a model.

## 3. Findings register
| ID | Sev | Finding | Root cause / object | Recommended correction |
|---|---|---|---|---|
| UR-01 | **P0** | A hospital administrator of Hospital A can insert, update and delete module-permission rows for Hospital B users | `user_module_permissions_admin_insert/update/delete` check only `has_role(hospital_admin)` with no hospital condition; permissive policies OR together | Replace with policies requiring `user_in_hospital(auth.uid(), hospital_id)` AND hospital_admin in that hospital, on USING and WITH CHECK |
| UR-02 | **P0/P1** | Any hospital member (doctor, receptionist…) can grant themselves or colleagues any module permission in their own hospital | `hospital_access_user_module_permissions` is `FOR ALL` with only `hospital_id = get_user_hospital_id()` | Make member access SELECT-own only; writes admin-only via a validated function |
| UR-03 | P1 | Module permissions are cosmetic: hidden modules remain reachable by URL and their data by API | `ProtectedRoute` ignores `allowedModules`; table RLS ignores module grants | Add route guard per module now; define server-side module enforcement (helper used in RLS/RPCs) as a staged phase |
| UR-04 | P1 | Deleting a staff user permanently deletes the shared login, all their roles, permissions and profile (cascade), including memberships at any other hospital | `admin-api` DELETE calls `auth.admin.deleteUser`; FKs ON DELETE CASCADE | Replace with deactivation: revoke this hospital's role/permissions, ban login only if no other membership, keep identity |
| UR-05 | P1 | Deactivated/deleted users keep working until their token expires; no deactivation state exists | No `is_active`/ban; no session revocation | Add membership status + `auth.admin` ban/sign-out on revoke |
| UR-06 | P1 | Provisioning is not atomic and can report false success | POST ignores errors from profile update and permission insert; auth user created before role insert with no rollback; no idempotency | Check every result; on failure delete the just-created identity or return partial state; request key |
| UR-07 | P1 | Edit/role change and password reset ignore DB errors and still return success | PUT does not check `update` errors; profile update errors ignored | Check and propagate errors |
| UR-08 | P1 | Promotion to hospital_admin is blocked, but PUT/PATCH/DELETE check only the target row's hospital, not its role: an admin who knows a peer administrator's role ID can demote, reset the password of, or delete that administrator (or themselves) | admin-api `hospital-users/:id` lacks a target-role check against `HOSPITAL_ADMIN_MANAGEABLE_ROLES` | Reject targets whose role is not manageable; block self-delete |
| UR-09 | P1 | Admin-api picks the caller's hospital with `.maybeSingle()` on hospital_admin rows; a user admin in two hospitals errors or acts on an arbitrary one | No explicit hospital context | Pass target hospital explicitly and verify membership |
| UR-10 | P1 | No audit trail for user creation, role/permission change, password reset, deletion or failed attempts | No audit table/trigger | Append-only `user_access_audit` written in the same operation |
| UR-11 | P2 | Edit dialog cannot change module permissions; permissions only set at creation | UI/API gap | Add permission editor through the secured function |
| UR-12 | P2 | User list does N sequential `getUserById` calls, no pagination, no search by phone/email server-side | admin-api GET | Batch/paginate |
| UR-13 | P2 | Password minimum 6 characters; admin sets password directly (no invite/reset email) | admin-api | Raise policy; prefer invite link |
| UR-14 | P2 | Delete dialog says "cannot be undone" and toasts "removed" — correct today, but action is destructive (see UR-04) | UI | Change to deactivate wording after UR-04 |
| UR-15 | P2 | `user_module_permissions` UNIQUE(user_id, module_id) ignores hospital → blocks a future multi-hospital user | Constraint | Make UNIQUE(user_id, hospital_id, module_id) |
| UR-16 | P2 | 20 profiles have id ≠ user_id (historic) | Data | Review only; no automatic change |
| UR-17 | P2 | `staff_members` not linked to login identities; Staff & Payroll and Users & Roles can drift | Schema | Optional link column, later |
| UR-18 | P3 | `AdminRoute`/sidebar authorization is client-side; acceptable only because admin-api re-checks | — | Keep server checks authoritative |

Already safe (by inspection): `user_roles` writes are super-admin only (no self-promotion via direct DB); `profiles` users can only touch their own row; helper functions are SECURITY DEFINER with fixed search_path and no anon execute; admin-api verifies the caller token and checks the target role row's hospital before PUT/PATCH/DELETE.

Counts: P0 2 (UR-01, UR-02), P1 8, P2 7, P3 1.

## 4. Test plan (none executed yet)
Requires two synthetic hospitals and accounts in an isolated draft database. Each test records ID, scenario, account/role, expected, actual, pass/fail, evidence, severity.
- A Auth: deactivated user login; revoked user with old token (UR-05).
- B/C/D Role & module: doctor opens /accounts by URL and reads accounts tables (UR-03); receptionist grants self Accounts module (UR-02); permission persists after edit.
- E Cross-hospital: Admin A GET/PUT/PATCH/DELETE Hospital B roleId → 403; Admin A inserts/updates permission row for B user via direct REST (UR-01); staff changes hospital_id in request body.
- F Provisioning: duplicate email; forced failure after auth creation (UR-06); double-click/concurrent create; retry.
- G Deactivation: user with membership in A and B deleted by Admin A (UR-04); clinical/financial attribution kept.
- H RLS: every policy on user_roles, user_module_permissions, profiles, staff_members as anon, member, admin A, admin B, super admin.
- I SECURITY DEFINER: has_role/get_user_hospital_id/user_in_hospital with foreign IDs.
- J/K UI: counts, search, filters, errors shown, no early success toast; 390/768/1280 widths.
- L Audit: each sensitive action writes one immutable row (after UR-10).

## 5. Proposed remediation order (awaiting approval)
1. UR-01/UR-02 policy fix (small reversible migration + rollback SQL; no data change).
2. UR-06/UR-07 error handling and atomic provisioning in admin-api.
3. UR-04/UR-05 deactivation instead of delete, session revocation.
4. UR-10 audit table; UR-08/UR-09 target-privilege and explicit hospital context.
5. UR-03 module enforcement (route guards, then server-side).
Blockers before any database change: a verified backup timestamp and an isolated test copy (draft) for the Hospital A/B tests.

## 6. Status
**NOT READY** — 2 P0 and 8 P1 open; 0 tests executed.
