# Security Specification — Undian Pacu Firestore Rules (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path not explicitly matched is denied for all reads and writes.
2. **Email Verification Gate**: Standard operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Self-Registration Integrity**: Users may only create `/users/{userId}` where `userId == request.auth.uid`, `uid == request.auth.uid`, `role == 'user'`, `status == 'active'`, `approvalStatus == 'pending'`, and `createdAt == request.time`. Only `alkissaputra@gmail.com` with verified email may bootstrap `/admins/{userId}` and an approved admin `/users/{userId}` atomically via `existsAfter()`.
4. **PII Isolation**: Only the owner (`request.auth.uid == userId`) or an Admin (`isAdmin()`) can `get` a `/users/{userId}` document; only Admins can `list` `/users`.
5. **Non-Owner Profile Update Whitelist**: Users updating their own `/users/{userId}` cannot change `role`, `status`, `approvalStatus`, `uid`, `email`, or `createdAt` (`affectedKeys().hasOnly(['displayName', 'department', 'phone', 'photoURL', 'updatedAt'])`).
6. **Parent Integrity**: `jalur_photos` requires `exists(/databases/.../jalur/{jalurId})`; `rounds` requires `exists(/databases/.../events/{eventId})`; `matches` requires `exists` on both parent `eventId` and `roundId`.
7. **List Query Enforcement**: Non-admin approved users listing `/announcements` must filter `published == true` (`resource.data.published == true`).
8. **Immutable Audit Trail**: `/audit_logs` allows `create` by verified Admins only with `actorId == request.auth.uid` and `createdAt == request.time`; `update` and `delete` are denied unconditionally.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Promotion on Sign-Up**: Unprivileged user creates `/users/{uid}` with `role: "admin"`, `approvalStatus: "approved"` -> `PERMISSION_DENIED`.
2. **Spoofed UID**: User `alice` creates `/users/bob` with `uid: "bob"` -> `PERMISSION_DENIED`.
3. **Unverified Email Bypass**: User with `email_verified: false` reads `/jalur` or creates `/users/{uid}` -> `PERMISSION_DENIED`.
4. **Ghost Field / Shadow Update**: Approved user updates `/users/{uid}` adding `{ "isSuperAdmin": true }` -> `PERMISSION_DENIED`.
5. **Status Tampering by Owner**: User updates own `/users/{uid}` changing `approvalStatus` from `"pending"` to `"approved"` -> `PERMISSION_DENIED`.
6. **PII Scraping**: Approved non-admin user runs `list` on `/users` or `get` on `/users/{otherUid}` -> `PERMISSION_DENIED`.
7. **Orphaned Match Creation**: Admin attempts to create `/matches/{id}` referencing nonexistent `eventId` or `roundId` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Creating `/jalur/../../etc/passwd` or 150-char document ID -> `PERMISSION_DENIED`.
9. **Resource Exhaustion Array**: Creating `/events/{id}` with `participantIds` containing 500 elements or non-string first element -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Creating `/audit_logs/{id}` with hardcoded numeric `createdAt: 1700000000` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Audit Log Tampering**: Even an Admin attempts to `update` or `delete` `/audit_logs/{id}` -> `PERMISSION_DENIED`.
12. **Draft Announcement Leak**: Non-admin approved user attempts `get` or unfiltered `list` on `/announcements` containing `published: false` -> `PERMISSION_DENIED`.
