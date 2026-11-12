# Architecture rules
- Clinic slot configuration saves through a transactional, RLS-respecting database function that preserves booked slot IDs and counts; delete-and-recreate saves can lose bookings on failure.
- Doctor Slots uses 30-minute token booking windows independently of consultation duration; preserve existing consultation metadata when saving sessions.
- Clinic slot configuration validation lives in the clinic module and is regression-tested; overlapping sessions must not silently choose conflicting token limits.