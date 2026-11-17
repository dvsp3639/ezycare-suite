EZYOP HMS — SUPPORT MODULE

COMPLETE REMEDIATION, SECURITY HARDENING, FUNCTIONAL IMPLEMENTATION AND DEPLOYMENT READINESS

Act as a principal healthcare SaaS architect, senior backend engineer, Supabase/PostgreSQL security specialist, application security engineer, senior product manager, QA automation lead and production release manager.

You are working on the existing EzyOp Hospital Management System.

Your task is to remediate the Support module using the findings from:

"EzyOp HMS — Support Module Audit (Phase 1, Read-Only, 17/11/2026)"

Baseline:

- Source revision: a309467
- Current readiness: 4/10
- P0: 0
- P1: 5
- P2: 10
- P3: 4
- Total findings: 19
- No mutation tests have been executed.
- No verified backup has been established.

FINAL OBJECTIVE:

Make Support a secure, reliable, auditable, mobile-friendly hospital-to-EzyOp support system suitable for a multi-hospital healthcare SaaS platform.

This is an implementation task. Do not stop after producing recommendations.

However, implement changes in controlled stages. Never make unverified production database changes.

==================================================

1. NON-NEGOTIABLE SAFETY RULES
   ==================================================

Before implementation:

1. Inspect the current source revision.
2. Confirm the connected Supabase project and environment.
3. Establish whether the connected database is production, staging or isolated development.
4. Verify an actual backup and recovery method.
5. Inspect all current Support tables, policies, functions, triggers and storage policies.
6. Review existing migrations and their dependencies.
7. Check whether other modules depend on Support tables or functions.

Do not assume that a Lovable draft has an isolated database.

Do not:

- Disable RLS.
- Expose service-role credentials in the frontend.
- Delete existing tickets or conversations.
- Automatically modify historical support records.
- Change unrelated HMS modules.
- Claim tests passed without executing them.
- Deploy automatically.
- Publish database migrations without review and approval.

If a verified backup or safe isolated environment is unavailable, stop database mutations and report the blocker. Continue with safe code review and non-production implementation where possible.

Preserve all four existing tickets and their original timestamps, ticket numbers, creators, status and hospital associations.

==================================================
2. FIX SUP-01 — PROTECT SYSTEM-CONTROLLED TICKET FIELDS

Current vulnerability:

hospital_admin_update_own_tickets allows hospital administrators to update any ticket column.

This must be corrected.

Hospital administrators must never directly control:

- ticket_no
- created_by
- hospital_id
- sla_due_at
- first_response_at
- assigned_to
- unread counters
- system timestamps
- platform-only resolution metadata

Hospital administrators may perform only explicitly authorised actions.

Implement secure database functions for permitted operations.

Suggested operations:

- create_support_ticket
- hospital_reopen_support_ticket
- hospital_close_support_ticket, if business policy allows it
- support_agent_update_ticket
- support_agent_assign_ticket
- support_agent_change_priority
- support_agent_change_status

Use the actual existing schema and avoid creating redundant functions.

Revoke direct UPDATE privileges or restrict updates through an appropriately secure backend path.

If using SECURITY DEFINER:

- Set a fixed search_path.
- Validate auth.uid().
- Validate actor role.
- Validate hospital membership.
- Validate target ticket ownership.
- Validate every requested state change.
- Avoid trusting user-supplied actor IDs or hospital IDs.
- Restrict function execution grants.

Implement a guard trigger if necessary to protect system-managed fields from unintended updates.

Acceptance:
Hospital administrators cannot change SLA, first-response time, ticket number, creator, assignment or unread counters through direct requests.

==================================================
3. FIX SUP-02 — ESTABLISH THE SUPPORT ROLE POLICY

The existing Support page is administrator-only, but database policies currently allow other hospital roles to read and reply.

Use this explicit policy for the initial release:

HOSPITAL USERS:

- hospital_admin: create, view and reply to tickets belonging to their hospital.
- doctor: no Support module access.
- nurse: no Support module access.
- staff: no Support module access.
- lab_technician: no Support module access.
- pharmacist: no Support module access.
- receptionist: no Support module access.

PLATFORM:

- super_admin: authorised platform-wide Support administration.

Do not grant clinical staff access merely because they belong to the hospital.

Implement these restrictions in:

- Frontend routes.
- RLS SELECT policies.
- RLS INSERT policies.
- RLS UPDATE policies.
- Database functions.
- Storage policies.

Do not rely on hiding the sidebar or redirecting the frontend.

Use user_in_hospital(auth.uid(), hospital_id) for hospital membership checks where compatible with the existing helper and security architecture.

Review every existing policy. Remember that permissive PostgreSQL policies combine using OR.

Ensure old permissive policies cannot override the new restrictions.

Acceptance:
A doctor, nurse, pharmacist, receptionist or ordinary staff member cannot access hospital Support tickets through direct REST or database requests.

==================================================
4. FIX SUP-03 — PRESERVE SUPPORT HISTORY

Current problem:

Deleting a hospital or ticket can permanently cascade-delete support conversations.

Support history must be preserved.

Implement safe archival rather than destructive deletion.

Required behaviour:

- Hospital administrators cannot delete tickets.
- Platform support users cannot casually delete tickets.
- Tickets can be closed or archived.
- Archived tickets remain available to authorised users.
- Messages remain linked to their original tickets.
- Hospital deletion must not silently destroy support history.

Review foreign keys:

- support_tickets.hospital_id
- support_ticket_messages.ticket_id

Replace unsafe cascading deletion with an appropriate restrictive or archival design.

If hospital deletion is a supported business operation, define a safe archival process first.

Do not break existing foreign-key relationships or delete historical rows.

==================================================
5. FIX SUP-04 — IMPLEMENT APPEND-ONLY SUPPORT AUDIT

Create a support_ticket_events audit mechanism.

Record events such as:

- Ticket created.
- Hospital reply.
- Support reply.
- Internal note added.
- Ticket assigned.
- Priority changed.
- Status changed.
- Ticket resolved.
- Ticket closed.
- Ticket reopened.
- Ticket archived.
- Attachment uploaded.
- Attachment access or download where appropriate.
- Failed privileged actions where practical.

Each event should record:

- event_id
- ticket_id
- hospital_id
- actor_user_id
- actor_role
- event_type
- previous_value where appropriate
- new_value where appropriate
- created_at
- request_id or correlation_id where available

Audit records must be append-only.

Ordinary users must not update or delete audit records.

Use database triggers or validated backend functions to ensure events are recorded reliably.

Do not store passwords, authentication tokens or unnecessary patient data in audit records.

Critical support actions must not silently succeed when their required audit event fails.

Acceptance:
Each sensitive operation creates the correct audit event, and ordinary users cannot modify or delete event history.

==================================================
6. FIX SUP-05 — ENFORCE TICKET STATUS WORKFLOW

Current issue:

Closed tickets can receive replies through direct database requests because the restriction exists only in the UI.

Implement database-enforced status rules.

Use the existing enum values:

- open
- in_progress
- waiting_customer
- resolved
- closed

Define an explicit transition matrix.

Suggested initial workflow:

OPEN:

- Support can acknowledge and move to in_progress.
- Support can move to waiting_customer.
- Support can resolve.

IN_PROGRESS:

- Support can move to waiting_customer.
- Support can resolve.

WAITING_CUSTOMER:

- Hospital administrator can reply.
- A valid hospital reply returns the ticket to in_progress or open according to the approved workflow.

RESOLVED:

- Hospital administrator may request reopening.
- Support can close after resolution.

CLOSED:

- No further replies.
- No ordinary status updates.
- Reopening requires an explicitly authorised support operation.

The exact transition rules must be enforced server-side and database-side.

Never allow arbitrary status updates through direct table writes.

Acceptance:
A direct insert into support_ticket_messages for a closed ticket is rejected.

==================================================
7. FIX SUP-06 — RELIABLE CONVERSATION UPDATES

The current subscriptions do not work because the required tables are absent from the Realtime publication.

Choose one reliable approach:

Option A:
Enable appropriately scoped Supabase Realtime for the required tables.

Option B:
Implement controlled polling with focus refresh and cleanup.

Choose the option that is safest and most reliable for the current architecture.

Requirements:

- New support replies appear without manually reselecting the ticket.
- Ticket status updates refresh correctly.
- Unread counts remain accurate.
- Switching tickets cleans up previous subscriptions.
- Users cannot subscribe to another hospital's private data.
- No duplicate subscriptions.
- Realtime failure does not break ticket viewing.

Do not add unnecessary infrastructure.

==================================================
8. FIX SUP-07 — NOTIFICATION SYSTEM

Implement reliable notifications using an existing notification engine if one exists.

Do not create a second competing notification system.

Required events:

1. Ticket created.
2. Support team replies.
3. Hospital administrator replies.
4. Ticket assigned.
5. Priority changed.
6. Status changed.
7. Ticket resolved.
8. Ticket closed.
9. Ticket reopened.

Notification requirements:

- Correct recipient.
- Correct hospital.
- Event type.
- Ticket reference.
- Timestamp.
- Read/unread state.
- Duplicate protection.
- Delivery result where supported.

Start with in-app notifications.

Email and push notifications should be implemented only if the necessary infrastructure and configuration already exist or can be safely configured.

Do not put sensitive ticket descriptions or patient information in notification previews.

Do not report an email or push notification as delivered merely because an API request was accepted.

==================================================
9. FIX SUP-08 — SECURE ATTACHMENTS

The current private support-attachments bucket has no enforced file limits and is not connected to the UI.

Implement attachments only after the security design is complete.

Requirements:

- Private storage only.
- Maximum file size: initially 10 MB per file.
- Maximum 5 files per ticket.
- Allow only approved document and image MIME types.
- Validate file type server-side, not only by filename.
- Restrict upload to authorised hospital administrators.
- Restrict download to the ticket's authorised hospital or platform support.
- Use signed URLs with short expiry.
- Use a structured storage path containing hospital ID and ticket ID.
- Validate the parent ticket before upload or download.
- Prevent cross-hospital path manipulation.
- Handle failed uploads and orphaned objects safely.
- Never expose permanent public file URLs.

Add a patient privacy warning:

"Do not upload patient records, prescriptions, medical reports or personally identifiable health information unless specifically requested through an approved secure workflow."

If safe attachment implementation requires additional infrastructure, leave attachments disabled and report the limitation rather than enabling insecure uploads.

==================================================
10. FIX SUP-09 AND SUP-10 — ERROR HANDLING AND UI STATE

All database errors must be handled accurately.

Current problem:
Loading errors are silently displayed as an empty ticket list.

Implement:

- Loading state.
- Empty state.
- Error state.
- Retry action.
- Clear success confirmation.
- Clear failure message.

Never show "No tickets yet" when the database request failed.

Fix stale selected-ticket state.

After status changes or new replies:

- Update the selected ticket.
- Refresh the ticket list.
- Update the status badge.
- Update the unread count.
- Preserve conversation position where possible.

Success notifications must appear only after database-confirmed success.

==================================================
11. FIX SUP-11 AND SUP-12 — CONCURRENCY AND DUPLICATES

Status updates must not use blind client-side writes.

Implement server-side compare-and-set using the expected current status.

Use database timestamps rather than browser-generated timestamps for authoritative events.

Implement duplicate-ticket protection:

- Generate a client request/idempotency key.
- Enforce appropriate uniqueness.
- Handle retries safely.
- Ensure a double-click or network retry cannot create duplicate tickets.

Do not incorrectly prevent two legitimate tickets with the same subject.

Test concurrent replies and concurrent status updates.

==================================================
12. FIX SUP-13 — PRIORITY AND SLA TRIAGE

Currently, hospital administrators select priority, and this directly determines SLA.

Retain hospital input as an initial requested priority, but introduce platform-side triage.

Distinguish:

- Requested priority.
- Confirmed operational priority.
- SLA target.
- SLA status.

Only authorised platform support users may change the confirmed priority and SLA policy.

Do not allow hospitals to falsify first-response timestamps or SLA completion.

Define how existing tickets are treated. Do not rewrite historical SLA data.

==================================================
13. FIX SUP-14 — PAGINATION AND PERFORMANCE

Implement server-side pagination for tickets and messages.

Hospital-side filters:

- Status.
- Category.
- Priority.
- Date range.
- Search by ticket number or subject.

Platform-side filters:

- Hospital.
- Status.
- Priority.
- Category.
- Assignment.
- Date range.
- Ticket number.

Requirements:

- Avoid SELECT * where unnecessary.
- Avoid N+1 queries.
- Add appropriate indexes.
- Preserve tenant scoping in every query.
- Paginate large message threads.
- Keep current ticket selection stable during refresh.

Do not introduce expensive infrastructure for the current data volume.

==================================================
14. FIX SUP-15 — MESSAGE ATTRIBUTION AND INTERNAL NOTES

Current issue:

Platform support messages can use arbitrary sender_id and sender_role values.

Correct this.

The authenticated identity must determine the sender.

The server must derive:

- sender_id
- sender_role
- hospital_id where applicable
- message type

Do not trust these values from the browser.

Validate internal-note permissions.

Internal notes must:

- Be visible only to authorised platform support personnel.
- Never appear in hospital-side ticket responses.
- Never be included in hospital notifications.
- Never be accessible through hospital direct REST requests.

Display reliable sender identity and timestamp in the conversation.

Do not expose unnecessary user profile information.

==================================================
15. FIX P3 FINDINGS SUP-16 TO SUP-19

SUP-16:
Use the shared EzyOp date formatter.

Display dates consistently using dd/mm/yyyy where the application standard requires it.

SUP-17:
Improve the mobile layout.

At 390px:

- Show ticket list first.
- Open selected ticket as a separate mobile view.
- Provide a clear back-to-list action.
- Keep the message composer accessible.
- Avoid fixed-height nested panels.

At 768px and 1280px:

- Preserve a clean two-column layout where appropriate.

SUP-18:
Display accurate unread indicators and implement safe read-state updates.

If unread counters are no longer required, propose a safe migration instead of silently removing existing data.

SUP-19:
Add a sensible maximum description length.

Display the limit to the user.

Add a clear warning against including patient-identifiable health information or uploading clinical documents.

==================================================
16. HISTORICAL DATA RECONCILIATION

There are currently four tickets across two hospitals.

One ticket, TKT-2026-1009, was created by a user who no longer belongs to that hospital.

Investigate this record.

Do not delete it.

Preserve:

- Ticket number.
- Original creator ID.
- Hospital association.
- Created timestamp.
- Status.
- Existing content.

Do not change historical creator attribution to a different user.

Determine how authorised administrators and platform support can access historical tickets created by former members.

Two tickets are resolved without recorded messages, and none of the four has a first response recorded.

Do not invent missing messages or timestamps.

Create a historical-data exception report.

==================================================
17. EXECUTE A COMPLETE TEST SUITE

Use an isolated test environment with synthetic Hospital A and Hospital B.

Create:

- Admin A.
- Doctor A.
- Receptionist A.
- Admin B.
- Doctor B.
- Super Admin.

Execute all planned tests from the Phase 1 audit.

At minimum:

SECURITY:

- Cross-hospital ticket access.
- Cross-hospital message access.
- Hospital ID manipulation.
- Ticket ID manipulation.
- Direct REST requests.
- Direct database requests.
- Internal-note visibility.
- Unauthorized ticket updates.
- Unauthorized priority changes.
- Unauthorized SLA changes.

WORKFLOW:

- Ticket creation.
- Valid replies.
- Empty replies.
- Closed-ticket reply rejection.
- Resolve.
- Reopen.
- Close.
- Invalid status transitions.
- Concurrent status changes.

DATA INTEGRITY:

- Duplicate ticket creation.
- Duplicate request retry.
- Ticket-message relationships.
- Audit event creation.
- Ticket archival.
- Existing historical ticket preservation.

ATTACHMENTS:

- File size restrictions.
- File type restrictions.
- Cross-hospital download denial.
- Signed URL expiry.
- Orphan prevention.

NOTIFICATIONS:

- Correct recipients.
- No duplicates.
- No internal-note leakage.
- Correct read state.

UX:

- 390px mobile.
- 768px tablet.
- 1280px desktop.

PERFORMANCE:

- Synthetic large ticket list.
- Large conversation pagination.
- Query performance.

Record:

- Test ID.
- Actual result.
- Expected result.
- Pass/fail.
- Evidence.
- Defect severity.

Do not count skipped tests as passed.

==================================================
18. CONTROLLED IMPLEMENTATION ORDER

Implement in this sequence:

Stage 1: SUP-01, SUP-02 and SUP-05 — critical authorization and workflow protections.

Stage 2: SUP-03 and SUP-04 — history preservation and append-only audit.

Stage 3: SUP-11, SUP-12 and SUP-15 — concurrency, duplicate prevention and sender attribution.

Stage 4: SUP-06, SUP-09 and SUP-10 — reliable updates and error handling.

Stage 5: SUP-07 — notifications.

Stage 6: SUP-14 and SUP-13 — pagination and support triage.

Stage 7: SUP-08 — secure attachments.

Stage 8: SUP-16 to SUP-19 — usability improvements.

Stage 9: Full regression testing and deployment review.

After each stage:

- Review the source diff.
- Review SQL migration diff.
- Execute relevant tests.
- Confirm no unrelated module changes.
- Update the findings register.

Do not combine all changes into one unreviewed production migration.

==================================================
19. DEPLOYMENT ACCEPTANCE CRITERIA

Do not declare production