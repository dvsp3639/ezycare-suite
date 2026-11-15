# Hospital Setup complete implementation

## Outcome
Complete the existing Basic, Branding, Configuration, Billing Master, Compliance and Signatures sections. Preserve hospital IDs, settings, prices, appointments, signatures and documents. Keep the purple-and-white appearance; leave Patient Registration and unrelated modules unchanged.

## Starting issues confirmed
- Six hospitals and three profiles exist, with no duplicate profile ownership. Two profiles have the public-listing flag enabled; no versioned publishing flow or Patient App API was found in this repository.
- Reads discard errors and choose the first hospital membership. Saving updates two records separately, ignores the hospital-update result and can report misleading success.
- Gallery, insurance, detailed operating information and structured compliance are missing from the editor despite existing supporting profile fields.
- Hospital assets are private. Uploads lack file validation and reliable preview-error handling.
- Existing compliance records are objects despite an array default; preserve legacy shapes and unknown fields.

## Controlled implementation phases
### 1. Reliable and authorized foundation
Add explicit hospital context, loading/error/retry, unsaved-edit protection, duplicate-submit guards and field validation. Save through one authorized transaction with membership checks, conflict detection and immutable actor-attributed audit. Require confirmed results and preserve existing JSON fields.

### 2. Complete profile and configuration
Extend existing fields for legal identity, contact details, Indian phone/PIN validation, location correction, languages, day-wise hours and closures. Keep hospital hours separate from doctor schedules. Connect booking settings to existing authoritative rules without creating schedules, cancelling appointments or presenting unenforced settings as active.

### 3. Gallery and branding
Add genuine multi-image upload, previews, categories/captions, ordering, replacement/removal and cover selection within Branding. Validate and optimize files, show actual upload states and preserve valid media on failure. Keep signatures/documents private and allow controlled access only to approved public media.

### 4. Insurance, facilities, compliance and signatures
Manage multiple configured insurers/TPAs, cashless/reimbursement details and coverage disclaimers without invented verification. Link existing specialties, departments and doctors rather than adding another master. Add certificate dates, private documents, expiry handling and separate verification permissions. Preserve signature files; manage signatory role and authorization independently from image uploads.

### 5. Publishing and Patient App interface
Separate drafts from explicitly approved, versioned public snapshots. Add required-field checks, preview, publish/unpublish, timestamps and failure states. Use an explicit public-field allowlist excluding tariffs, private documents, signatures and administrative notes. Failed publishing preserves the last successful version. Verify the real Patient App contract when access is available; HMS-only checks do not prove synchronization.

### 6. Regression and readiness
Audit Billing Master validation without changing prices, tax policy or past bills. Run focused tests after each phase, then synthetic isolated permission, concurrency, upload-failure, public-information-leak and publishing checks. Verify six sections at 1280px, 1024px, tablet and 390px. Regress booking and Clinic Management without live patient writes. Deliver implementation, migration, security evidence, manual-review needs, rollback guidance and exact blockers using the brief's readiness outcomes.

## Technical approach and data protection
- Reuse `hospital_profiles` and `hospitals` with additive extensions; audit/publication history is not a second editable profile system.
- Validate on client and server. Privileged operations verify identity, target membership and action permission; ordinary profile edits cannot set verification status.
- New public tables include explicit grants and RLS. Scope storage ownership and action permissions; never make the mixed private-assets bucket public.
- Inventory current profile/report consumers before changing saving. Preserve operational report branding while keeping unpublished public drafts private.
- Document migrations and rollback before applying changes. Do not merge/delete records, change prices, auto-publish existing records or fabricate missing details.
- Run destructive, financial and concurrency scenarios only on isolated synthetic data. Use local database tests where possible; live inventory stays read-only.

## Outstanding evidence
The backup answer was “yes,” without a timestamp or recovery evidence. Backup existence is user-reported, not verified; storage recovery is also unverified. Patient App access was not supplied. Continue implementation and automated/local isolated checks, but do not claim acceptance or run destructive live tests based on either gap.