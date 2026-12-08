# Security Specification & Payload-First TDD (`Undian Pacu`)

## 1. Data Invariants
1. **Verified Identity & ACC Admin Login Gate**: Every write requires `request.auth.token.email_verified == true`. New user registrations in `/users/{uid}` must have `approvalStatus == 'pending'` and `role == 'user'`, unless bootstrapped by verified `alkissaputra@gmail.com`. Unapproved users (`approvalStatus != 'approved'`) cannot read or write `/jalur`, `/events`, `/rounds`, `/matches`, `/announcements`, or `/app_settings/watermark`.
2. **PII Isolation**: `/users/{userId}` `get` is restricted to verified owner or admin; `list` is restricted to `isAdmin()`.
3. **Jalur, Event, Round & Match Write Control**: Only verified admins (`isAdmin()`) can create, edit, delete, draw rounds, rename rounds, toggle `isRacing`, or set winners in `/jalur`, `/events`, `/rounds`, `/matches`, and `/app_settings`.
4. **Relational Integrity**: Every `/rounds` and `/matches` document requires an existing parent `/events/{eventId}` (and `/rounds/{roundId}` for matches) verified via `existsAfter(...)`.
5. **Audit Log Immutability**: `/audit_logs/{logId}` is append-only by admins; update and delete are forbidden.
