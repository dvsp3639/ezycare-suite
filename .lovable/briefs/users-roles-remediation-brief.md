EZYOP HMS — USERS & ROLES

COMPLETE SECURITY REMEDIATION, FUNCTIONAL REPAIR AND PRODUCTION DEPLOYMENT

Act as a principal enterprise healthcare SaaS architect, application security engineer, Supabase/PostgreSQL specialist, senior full-stack developer, QA automation engineer and production release manager.

You are working on the existing EzyOp Hospital Management System (HMS).

Your task is to FIX the existing Users & Roles module based on the Phase 1 Read-Only Audit dated 17/11/2026.

This is an implementation task, not another audit-only exercise.

The final objective is to make Users & Roles secure, functionally reliable, multi-hospital compatible, fully tested and eligible for controlled production deployment.

Do not simply produce recommendations. Implement the approved corrections in the available safe development environment, execute tests and provide evidence.

==================================================

1. BASELINE — EXISTING AUDIT FINDINGS
   ==================================================

Fix every finding below.

P0:

- UR-01: Cross-hospital module permission modification.
- UR-02: Self-granting and unauthorised module permissions.

P1:

- UR-03: Module permissions are cosmetic; direct routes and data access are not adequately enforced.
- UR-04: Destructive user deletion and shared authentication identity deletion.
- UR-05: Deactivated users and existing sessions remain accessible.
- UR-06: Non-atomic account provisioning and false success.
- UR-07: Database errors ignored during user edits and password resets.
- UR-08: Administrators can manipulate protected peer administrator accounts.
- UR-09: Ambiguous hospital context in multi-hospital administration.
- UR-10: Missing user-access audit trail.

P2:

- UR-11: Module permissions cannot be edited after user creation.
- UR-12: Inefficient user listing, sequential authentication lookups and missing server-side search/pagination.
- UR-13: Weak password policy and no invitation/reset workflow.
- UR-14: Destructive delete terminology and confirmation workflow.
- UR-15: Incorrect uniqueness constraint for future multi-hospital membership.
- UR-16: Twenty historical profiles where id differs from user_id.
- UR-17: Staff & Payroll identities are not linked reliably to login identities.

P3:

- UR-18: Client-side-only AdminRoute authorization.

Do not omit findings because they require architecture changes. If a finding cannot safely be resolved in this release, report it as an explicit blocker.

==================================================
2. NON-NEGOTIABLE SAFETY REQUIREMENTS

Before making changes:

1. Identify the connected Supabase project and environment.
2. Determine whether it is production, staging or an isolated development database.
3. Confirm the latest verified backup and recovery method.
4. Check the current migration history.
5. Identify all affected tables, functions, triggers, policies and frontend files.
6. Verify the exact database schema before writing migrations.
7. Confirm whether the current environment shares production data.

Do not assume that a Lovable draft has an isolated database.

If the connected environment is production and there is no verified recovery method, do not run schema-changing migrations or destructive operations.

You may proceed with code changes and isolated tests where safe.

Never:

- Disable RLS to make features work.
- Expose service-role credentials in frontend code.
- Delete existing users or historical clinical records.
- Automatically merge user identities.
- Automatically rewrite the 20 mismatched historical profiles.
- Remove existing policies without checking policy interactions.
- Publish or deploy without final acceptance.
- Claim a test passed without executing it.

==================================================
3. FIX UR-01 AND UR-02 — P0 PERMISSION SECURITY

This is the highest priority.

Inspect all existing policies on user_module_permissions.

Correct cross-hospital permission writes.

Required behaviour:

- Hospital A administrator can manage permissions only for users belonging to Hospital A.
- Hospital A administrator cannot read or modify Hospital B users' permissions.
- Hospital A administrator cannot insert permission records for Hospital B.
- Hospital A administrator cannot delete Hospital B permissions.
- Ordinary hospital members cannot grant themselves permissions.
- Doctors, nurses, receptionists, pharmacists and other ordinary members cannot grant permissions to colleagues.
- A user cannot modify their own permission records directly.
- Super-admin operations must use a separate, explicitly validated administrative path.

Implement secure database authorization.

Validate:

- auth.uid().
- Actor's active hospital membership.
- Actor's role in the target hospital.
- Target user's membership in that hospital.
- Requested module permission.
- Operation type.

Use secure USING and WITH CHECK conditions.

Review all permissive policies because PostgreSQL combines permissive policies using OR.

If necessary, consolidate conflicting policies and remove obsolete policies only after documenting dependencies.

Use a validated RPC or backend operation for privileged permission changes.

The service-role client must never be treated as a substitute for authorization. Every admin-api operation must independently validate the authenticated actor and target resource.

Acceptance:
Hospital A administrator cannot change Hospital B permissions.
A receptionist cannot grant themselves Accounts access.
A doctor cannot promote themselves.
All prohibited writes fail closed.

==================================================
4. FIX UR-03 AND UR-18 — REAL MODULE ACCESS ENFORCEMENT

Module permissions must control actual access, not merely sidebar visibility.

Implement a consistent authorization model across:

A. Navigation.
B. Frontend routes.
C. Backend API and Edge Functions.
D. Database RLS policies.
E. Sensitive RPC operations.

Required behaviour:

- A user without Accounts permission cannot access Accounts through a direct URL.
- A user without Pharmacy permission cannot retrieve restricted Pharmacy data.
- A user without IPD permission cannot retrieve restricted IPD data.
- A user cannot bypass permission checks by modifying frontend state or request parameters.
- A user's own role and permissions cannot be self-modified.
- Hospital administrators can only grant permissions allowed by the system's role policy.

Do not break existing hospital workflows.

Do not blindly add a permission check to every database table without reviewing the business relationships and existing policies.

Distinguish:

- Authentication.
- Hospital membership.
- Role authorization.
- Module authorization.
- Record-level authorization.

Use shared, testable authorization helpers where appropriate.

Client-side route guards improve UX but are not security boundaries.

==================================================
5. FIX UR-04 AND UR-05 — SAFE USER DEACTIVATION

Replace destructive deletion with safe membership deactivation.

The system must distinguish global identity from hospital membership.

Preserve the existing identity architecture wherever possible.

Required behaviour:

- Deactivating a user at Hospital A does not delete their global login.
- It does not delete their profile.
- It does not remove their Hospital B membership.
- It does not destroy clinical, financial or operational attribution.
- Deactivated membership cannot access Hospital A data or operations.
- Reactivation requires an authorised administrator.
- All changes are recorded in an audit trail.

Implement membership status only after verifying the existing schema and migration compatibility.

Handle session revocation:

- Revoke or invalidate access after deactivation.
- Test existing refresh tokens and access tokens.
- Verify that stale sessions cannot continue accessing protected hospital resources.
- Do not assume banning an auth identity is safe when the identity has other active hospital memberships.

If the identity has another active membership, revoke only the relevant hospital membership.

Replace Delete User with Deactivate Access in the UI.

Require confirmation before deactivation.

==================================================
6. FIX UR-06 — RELIABLE ACCOUNT PROVISIONING

Make user creation reliable and retry-safe.

Current problem:
Authentication user creation, profile updates, role assignment and module permission insertion can partially succeed while the API reports success.

Implement a robust provisioning workflow.

Required steps:

1. Validate input.
2. Validate the actor's hospital authority.
3. Validate duplicate identity and membership conditions.
4. Create or reuse an appropriate global identity safely.
5. Create hospital membership.
6. Assign the authorised role.
7. Assign approved module permissions.
8. Verify every database operation.
9. Return success only after required steps are confirmed.

Use idempotency or equivalent retry protection.

Handle:

- Duplicate email.
- Duplicate membership.
- Double-click submission.
- Concurrent creation.
- Network interruption.
- Partial database failure.
- Retry after failure.

Do not delete an existing shared identity as compensation for a failed membership operation.

Implement safe compensation or resumable recovery.

If provisioning partially fails, return an accurate error and retain enough operational information to recover safely.

==================================================
7. FIX UR-07, UR-08 AND UR-09 — ADMIN API AUTHORIZATION

Review admin-api paths:

- hospital-users GET.
- hospital-users POST.
- hospital-users/:roleId PUT.
- hospital-users/:roleId PATCH.
- hospital-users/:roleId DELETE.

Validate the actor for every request.

UR-07:
Check all database and authentication operation errors.
Do not return success when an update or password reset fails.

UR-08:
Prevent an administrator from:

- Demoting another protected administrator.
- Resetting another protected administrator's password without an approved process.
- Deleting or deactivating protected administrator accounts.
- Deleting or deactivating themselves through an unsafe path.

Define and enforce HOSPITAL_ADMIN_MANAGEABLE_ROLES based on the existing approved role model.

Do not allow privilege escalation.

UR-09:
Require explicit hospital context for administrative operations.

Validate that the actor is authorised for the requested hospital.

Never choose a hospital using an ambiguous maybeSingle() result when a user can have multiple hospital memberships.

Return an explicit forbidden response when the hospital context is missing or unauthorised.

==================================================
8. FIX UR-10 — APPEND-ONLY AUDIT LOGGING

Implement a reliable user access audit mechanism.

Record:

- User creation.
- Role changes.
- Module permission changes.
- Deactivation.
- Reactivation.
- Password reset initiation and result.
- Hospital membership changes.
- Failed privileged operations.
- Unauthorised access attempts where practical.

Each event should include:

- Event ID.
- Actor user ID.
- Target user ID.
- Hospital ID.
- Action.
- Previous state where appropriate.
- New state where appropriate.
- Timestamp.
- Result.
- Request/correlation ID where available.

Audit records must be protected from modification or deletion by ordinary application users.

Use an appropriate privileged server-side write path.

Ensure audit insertion failures are not silently ignored for security-critical changes.

Do not store passwords, tokens, secrets or unnecessary sensitive patient information in audit records.

==================================================
9. FIX UR-11 TO UR-17 — FUNCTIONAL AND DATA QUALITY

UR-11:
Implement secure permission editing after staff creation.

The editor must:

- Show current permissions.
- Enforce role-specific allowed permissions.
- Save through the validated backend operation.
- Display database-confirmed results.
- Log the permission change.

UR-12:
Improve user listing:

- Server-side pagination.
- Server-side search by name, email and phone.
- Efficient authentication/profile lookup.
- Correct hospital scoping.
- Accurate role counts.
- Loading and error states.

Avoid sequential getUserById calls when a safer efficient approach exists.

UR-13:
Improve authentication security:

- Apply a stronger password policy consistent with the authentication provider.
- Prefer secure invitation or password setup flows.
- Never expose passwords in logs or responses.
- Avoid unnecessary password handling by administrators.

UR-14:
Replace destructive delete wording and confirmation flows with clear deactivation terminology.

UR-15:
Review the current unique constraint:
UNIQUE(user_id, module_id).

Determine whether multi-hospital membership requires:
UNIQUE(user_id, hospital_id, module_id).

Before modifying the constraint:

- Identify duplicate data.
- Check foreign keys and application dependencies.
- Prepare a reversible migration.
- Verify existing permission rows.

UR-16:
Investigate all 20 profiles where id differs from user_id.

Prepare a record-level reconciliation report.

Do not update, merge or delete these records automatically.

UR-17:
Review the Staff & Payroll relationship with login identities.

Design a safe optional link between staff_members and the global user identity.

Preserve HR records for employees who do not need login access.

Avoid creating duplicate staff identities.

==================================================
10. EXISTING ROLE MODEL — PRESERVE AND VALIDATE

The audited enum is:

- super_admin
- hospital_admin
- doctor
- nurse
- staff
- lab_technician
- pharmacist
- receptionist

Do not invent Accounts Staff, Inventory Staff or other roles.

Preserve the existing role model unless a separately approved architectural change is necessary.

Create an effective role-to-module permission matrix based on the actual supported modules and role requirements.

Do not give every hospital administrator unrestricted access to every sensitive action by default.

Separate view, create, edit, delete, approve and export capabilities where required.

==================================================
11. COMPLETE TESTING REQUIREMENTS

Create synthetic test data in a genuinely isolated test environment.

Use:

Hospital A:

- Administrator A.
- Doctor A.
- Receptionist A.

Hospital B:

- Administrator B.
- Doctor B.

Execute all tests.

A. Cross-hospital security:

- Admin A attempts to modify Hospital B permissions.
- Admin A attempts to edit Hospital B staff.
- Hospital A user changes hospital_id in the request.
- Direct database requests attempt cross-tenant access.

B. Self-escalation:

- Receptionist grants themselves Accounts.
- Doctor grants themselves Pharmacy.
- Staff promotes themselves to administrator.
- User attempts direct permission table modification.

C. Module access:

- Doctor attempts Accounts URL and data access.
- Receptionist attempts Pharmacy data access.
- User attempts restricted API requests.
- User attempts restricted RPC operations.

D. Account lifecycle:

- Deactivate a Hospital A member.
- Verify Hospital B membership remains intact.
- Attempt access using an existing session.
- Reactivate and verify authorised access.

E. Provisioning:

- Duplicate email.
- Duplicate membership.
- Concurrent creation.
- Network failure.
- Partial database failure.
- Retry after failure.

F. Administrator protection:

- Demote protected administrator.
- Reset protected administrator password.
- Attempt self-deactivation.
- Attempt cross-hospital administrator management.

G. Audit:

- Verify every sensitive action creates the expected event.
- Verify ordinary users cannot alter audit records.
- Verify failures are represented accurately.

H. Regression:

- Users & Roles screen.
- Staff & Payroll Create Login Access.
- Dashboard.
- Sidebar.
- Hospital Setup.
- Existing user login.
- Existing hospital memberships.
- All affected module routes.

I. Responsive QA:

- 390px mobile.
- 768px tablet.
- 1280px desktop.

Record actual results, not expected results alone.

Do not count skipped tests as passed.

==================================================
12. DEPLOYMENT ACCEPTANCE CRITERIA

The module cannot be declared production-ready until all of the following are verified:

1. UR-01 and UR-02 are fixed and tested.
2. No unresolved P0 security issue remains.
3. No unresolved P1 security or account-integrity issue remains.
4. Cross-hospital isolation tests pass.
5. Self-permission escalation tests pass.
6. Module route, API and database authorization tests pass.
7. Deactivation and session revocation tests pass.
8. Provisioning and error-handling tests pass.
9. Administrator protection tests pass.
10. Audit logging tests pass.
11. Existing Staff & Payroll login workflow passes.
12. Historical identities and memberships are preserved.
13. No unintended regression occurs in dependent modules.
14. All critical tests are executed, not skipped.
15. A verified backup and documented recovery process exist.
16. Migration results are verified.
17. Production configuration and secrets are checked.
18. Mobile and desktop UI regression tests pass.

If any required test fails, deployment status remains NOT READY.

==================================================
13. IMPLEMENTATION AND RELEASE PROCESS

Implement in controlled stages:

Stage 1: P0 RLS and permission security.

Stage 2: Admin API and administrator protection.

Stage 3: User provisioning reliability.

Stage 4: Membership deactivation and session revocation.

Stage 5: Audit trail.

Stage 6: Module route, API and database enforcement.

Stage 7: Remaining P2 fixes.

Stage 8: Full regression and security testing.

Stage 9: Staging acceptance.

Stage 10: Controlled production release.

After every stage:

- Review code changes.
- Review SQL migration diff.
- Run affected tests.
- Confirm no unrelated module regression.
- Update the findings register.

Do not combine all migrations into one blind production operation.

Do not deploy automatically.

==================================================
14. FINAL DELIVERABLE

Provide a final evidence-based report containing:

1. Every finding UR-01 to UR-18 and its status.
2. Files modified.
3. Database objects modified.
4. Migration names and execution status.
5. RLS policies before and after.
6. Effective role and module permission matrix.
7. Cross-hospital test results.
8. Self-escalation test results.
9. Account lifecycle test results.
10. Provisioning test results.
11. Audit logging test results.
12. Regression results.
13. Failed and skipped tests.
14. Backup and recovery evidence.
15. Remaining risks.
16. Final readiness score out of 10.

Use exactly one of these final statuses:

NOT READY
READY FOR STAGING
READY FOR CONTROLLED PILOT
READY FOR PRODUCTION

Never label the module READY FOR PRODUCTION simply because the code compiles or the UI works.

The final status must be supported by executed tests, database verification and documented release evidence.

FINAL OBJECTIVE:

Deliver a secure, reliable, auditable Users & Roles module for a multi-hospital healthcare SaaS platform while preserving existing EzyOp HMS data, user identities and working hospital operations.