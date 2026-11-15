# Hospital Setup migration and rollback

Scope: additive profile publication metadata, append-only audit and authorized functions. Preserve all existing IDs, profile JSON, files, prices and appointments. Existing listing flags are not automatically converted to approved snapshots.

Before application: read-only inventory found 6 hospitals, 3 profiles, no duplicate hospital ownership, 2 legacy listing flags; existing compliance is object-shaped. No historical records will be backfilled, merged or automatically published.

Storage: new private hospital-private bucket for supporting compliance/insurance evidence. Existing hospital-assets stays private. Narrow only Hospital Setup asset mutations to hospital administrators; clinical report asset reads remain hospital-scoped. Preserve old files on replacement/removal; physical cleanup requires separate reviewed retention policy.

Rollback: use a compatibility frontend that retains the transactional save service. The previous frontend's direct profile writes are intentionally blocked, so blindly restoring that release would not restore saving. Retain added columns/audit history/bucket; do not drop or delete them. Do not weaken newly tightened access policies during rollback. Disable new publishing interface if necessary; snapshots remain inaccessible when unpublished. Database daily backups do not include storage. A full restore loses later data and must match the app's schema; use only a user-verified backup with a separately verified file backup.

Evidence pending: latest backup UTC timestamp, isolated hosted restore, actual Patient App integration contract. Local synthetic SQL tests are not evidence of production restore or external app synchronization.
