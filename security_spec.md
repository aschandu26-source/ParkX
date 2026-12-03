# PARKX Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity & Email Verification**: Every read and write on `/users/{userId}`, `/users/{userId}/savedPlaces/{placeId}`, and `/reservations/{reservationId}` requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: User profile documents (`/users/{userId}`) contain PII (`email`, `phone`, `vehiclePlate`). Single-document `get` and updates are restricted strictly to `isOwner(userId)` or `isAdmin()`. Blanket `list` queries by non-admins are forbidden.
3. **Master Gate**: A document in `/users/{userId}/savedPlaces/{placeId}` can only be created or modified when the parent `/users/{userId}` document exists and belongs to `request.auth.uid`.
4. **Immutable Ownership & Temporal Integrity**: `uid`, `ownerUid`, and `createdAt` cannot be modified after creation. `createdAt` on create and `updatedAt` on update must equal `request.time`.
5. **Terminal State Locking**: Once a reservation reaches `status == 'Cancelled'` or `status == 'Parked'`, non-admin updates are rejected.
6. **Strict Key Allowlisting & Size Bounds**: Shadow/unknown fields, oversized strings, and malformed document IDs are rejected via `hasAll()`, `hasOnly()`, `affectedKeys().hasOnly()`, `.size()`, and regex checks.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `GET /users/userA` or `POST /reservations/PKX-1` with `auth == null`.
2. **Unverified Email Spoof**: Write `/users/userA` with `token.email == 'allasrichandu9@gmail.com'` and `token.email_verified == false`.
3. **Cross-User PII Read**: Authenticated `userB` requesting `GET /users/userA`.
4. **Blanket User List Scrape**: Non-admin `userB` running `LIST /users`.
5. **Shadow / Ghost Field Injection**: `CREATE /users/userA` including extra field `isAdmin: true` or `role: 'admin'`.
6. **Identity Spoofing on Reservation Create**: `userB` creating `/reservations/PKX-9999` with `ownerUid: 'userA'`.
7. **State Shortcutting on Create**: Creating `/reservations/PKX-9999` directly with `status: 'Parked'` instead of `'Confirmed'`.
8. **Terminal State Re-opening**: Updating `/reservations/PKX-4821` from `'Cancelled'` back to `'Confirmed'`.
9. **Unauthorized Field Mutation**: Updating `totalAmount` or `ownerUid` on an existing reservation as the owner.
10. **Orphaned SavedPlace Create**: Creating `/users/userA/savedPlaces/place1` when parent `/users/userA` does not exist.
11. **Path ID Poisoning**: Writing `/reservations/../../bad$id` or a 250-char document ID failing `isValidId()`.
12. **Denial-of-Wallet String Bloat**: Updating `displayName` or `title` with a 5,000-character string exceeding schema `maxLength`.
