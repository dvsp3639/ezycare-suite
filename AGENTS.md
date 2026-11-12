# Architecture rules
- Clinic slot configuration saves through a transactional, RLS-respecting database function that preserves booked slot IDs and counts; delete-and-recreate saves can lose bookings on failure.
- Doctor Slots uses 30-minute token booking windows independently of consultation duration; preserve existing consultation metadata when saving sessions.
- Clinic slot configuration validation lives in the clinic module and is regression-tested; overlapping sessions must not silently choose conflicting token limits.
- Queue status writes use the existing appointment API with compare-and-set, awaited confirmation, per-appointment in-flight guards and failure refetch; database triggers validate Start/Cancel to prevent stale sessions or direct writes from resurrecting cancelled visits.
- Queue status convergence uses appointment-only polling and focus refresh; it must not invoke schedule creation or overwrite unsaved clinical fields.