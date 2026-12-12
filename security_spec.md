# Firestore Security Specification

## 1. Data Invariants
1. Every document ID must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
2. Student profiles (`/students/{studentId}`) and private contact info (`/students/{studentId}/private/contact`) are strictly readable/writable only by the owning UID (`ownerUid == request.auth.uid`) or a verified Head Administrator (`isAdmin()`).
3. Prayer attendance (`/prayerAttendance/{attendanceId}`) cannot be created or updated for another student (`ownerUid == request.auth.uid`), cannot set `createdAt` or `updatedAt` to spoofed client timestamps (`request.time` required), and only allows valid prayer names and status enums.
4. Users cannot self-assign `role: 'head_admin'` on `/users/{userId}` or `/admins/{adminId}`.
5. Audit logs (`/auditLogs/{auditLogId}`) are append-only by verified Head Administrators and cannot be modified or deleted.
6. Blanket `list` queries without `resource.data.ownerUid == request.auth.uid` (or `isAdmin()`) are forbidden.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/students/st_1` -> PERMISSION_DENIED
2. Authenticated student A reading `/students/st_B` -> PERMISSION_DENIED
3. Authenticated student A reading `/students/st_B/private/contact` -> PERMISSION_DENIED
4. Student creating `/users/{uid}` with `role: "head_admin"` -> PERMISSION_DENIED
5. Student creating `/admins/{uid}` directly -> PERMISSION_DENIED
6. Student updating `/students/{id}` with shadow field `isVerified: true` -> PERMISSION_DENIED
7. Student creating `/prayerAttendance/{id}` with `ownerUid` belonging to someone else -> PERMISSION_DENIED
8. Student updating `/prayerAttendance/{id}` with spoofed `updatedAt` != `request.time` -> PERMISSION_DENIED
9. Student updating `/prayerAttendance/{id}` with invalid prayer status `"cheated"` -> PERMISSION_DENIED
10. Unverified email (`email_verified == false`) attempting write -> PERMISSION_DENIED
11. Student listing `/prayerAttendance` without owner constraint -> PERMISSION_DENIED
12. Student deleting `/auditLogs/{id}` -> PERMISSION_DENIED
