# Security Specification & Payload-First TDD (`Undian Pacu`)

## 1. Data Invariants
1. **ACC Admin Login Gate**: New user registrations in `/users/{uid}` must have `approvalStatus == 'pending'` and `role == 'user'`. Unapproved users (`approvalStatus != 'approved'`) cannot read or write `/jalur`, `/events`, `/rounds`, `/matches`, or `/announcements`.
2. **PII Isolation**: `/users/{userId}` `get` is restricted to owner or admin; `list` is restricted to `isAdmin()`.
3. **Jalur, Event, Round & Match Write Control**: Only verified admins (`isAdmin()`) can create, edit, delete, draw rounds, rename rounds, or set winners in `/jalur`, `/events`, `/rounds`, and `/matches`.
4. **Relational Integrity**: Every `/rounds` and `/matches` document requires an existing parent `/events/{eventId}` verified via `exists(...)`.
5. **Audit Log Immutability**: `/audit_logs/{logId}` is append-only by admins; update and delete are forbidden.
