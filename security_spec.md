# RYGN Firebase Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Centralized Published Content (`/cms_published/{itemId}`)**
   - Public `get` and `list` are permitted only when `resource.data.isPublic == true`. Public queries MUST include `where('isPublic', '==', true)`.
   - Only verified admins (`request.auth.token.email_verified == true` and either bootstrapped admin `rygnorg@gmail.com` or an existing `/admins/{uid}` record) may create, update, or delete published items.
   - Immutable identity/structural fields (`itemId`, `pageId`, `sectionId`, `contentType`) cannot be changed on update.
   - Text values are bounded (`1..100000` chars); media values (`image`, `logo`, `banner`) must match `https://...` or `data:image/(jpeg|png|webp);base64,...` (`10..750000` chars).
   - `updatedBy`, `updatedByEmail`, and `updatedAt` are bound to `request.auth.uid`, `request.auth.token.email`, and `request.time`.

2. **Private Admin Drafts (`/cms_drafts/{itemId}`)**
   - Zero public access (`get` and `write` strictly require `isAdmin()`, and `allow list: if false;` prevents collection enumeration).
   - Immutable structural fields (`itemId`, `pageId`, `sectionId`, `contentType`) and identical volumetric validation as `cms_published`.

3. **Immutable CMS Audit History (`/cms_history/{historyId}`)**
   - Admin-only `get`, verified-admin `create`, and `update`/`delete` permanently denied (`if false`) for tamper-evident audit logging.
   - `allow list` uses no `get()`/`exists()` calls (Pillar 8 compliance), permitting bootstrapped admin listing or author-filtered queries (`updatedBy == request.auth.uid`).

4. **Legacy Configurations (`/site_config/{configId}`, `/page_texts/{pageId}`)**
   - Scoped strictly to known document IDs (`hero`, `donate`, `mission`, `leadership` and `home`, `donate`, `mission`, `leadership`).
   - Collection `list` disabled; writes restricted to verified admins with `hasOnly(...)` field whitelisting.

5. **Team Role Directory (`/admins/{adminUid}`)**
   - Contains PII (`email`) and role (`admin`, `editor`, `contributor`, `viewer`); `get` is restricted to self (`isOwner(adminUid)`) or full admins (`isFullAdmin()`).
   - `list` uses no `get()`/`exists()` calls: restricted to `isBootstrappedAdmin()` or `resource.data.grantedBy == request.auth.uid`.
   - Non-admins cannot self-assign roles except through atomic single-use acceptance of a matching pending `/member_invites/{inviteId}` bound to their verified email and exact invited role.

6. **Private User Preferences (`/users/{userId}/preferences/{prefId}`)**
   - Strictly isolated to the verified authenticated owner (`request.auth.uid == userId`).
   - `ownerId` and `createdAt` are immutable after creation; `fontScale` bounded `0.8..1.5`, `country` bounded `2..80` chars.

7. **Immutable Analytics Events (`/analytics_events/{eventId}`)**
   - Privacy-safe telemetry only (zero IP addresses, emails, or PII); strictly validated schema (`hasOnly`, bounded strings, `createdAt == request.time`).
   - Public visitors may only `create` valid append-only events; `update` and `delete` are permanently denied (`if false`).
   - Reading (`get`) requires team membership; collection queries (`list`) are strictly restricted to the verified bootstrapped admin with zero `get()`/`exists()` calls.

8. **Uploaded Cloudinary Media Metadata (`/media_assets/{assetDocId}`)**
   - Stores Cloudinary `publicId`, `secureUrl` (strictly `https://`), `resourceType`, `assetFolder`, `format`, `width`, `height`, `bytes`, `originalFilename`, `targetType`, `targetId`, `uploadedBy`, `uploadedByEmail`, and `createdAt`.
   - Editors and Admins (`create`) and verified team members (`get`/`list`); `update` and `delete` are permanently denied (`if false`) for immutable auditability.

9. **Team Member Invitations (`/member_invites/{inviteId}`)**
   - Created and revoked strictly by verified full admins (`isFullAdmin()`), with strict `hasOnly`, bounded strings, email format, role enum (`admin | editor | contributor | viewer`), and server timestamps.
   - `get` and `list` use zero `get()`/`exists()` inside `list`, restricting access to full admins / bootstrapped admin, the inviter (`invitedBy == request.auth.uid`), or the verified recipient (`email == request.auth.token.email.lower()`).
   - Recipient acceptance atomically transitions `status` from `'pending'` to `'accepted'` only when `/admins/$(request.auth.uid)` is simultaneously created in the same batch (`existsAfter`/`getAfter`).

10. **Mobile Banking & Card Donation Ledger (`/donations/{donationId}`)**
   - Contains donor PII (`donorName`, `donorEmail`, `senderAccountMasked`); public `get` and `list` are strictly denied. `get` requires verified team membership; `list` is restricted to the verified bootstrapped admin with zero `get()`/`exists()` calls.
   - Public donors may only `create` records with `status == 'pending_verification'`, strict `hasOnly` field validation, `amount > 0 && amount <= 100000000`, valid email/phone/TrxID bounds, empty review fields, and `createdAt == updatedAt == request.time`. Public clients can never self-approve `status == 'successful'`.
   - Only verified full admins (`isFullAdmin()`) may `update` `status`, `adminNote`, `reviewedBy`, `reviewedByEmail`, and `updatedAt` to approve or reject pending donations; `delete` is permanently denied (`if false`) for audit integrity.
   - PINs, OTPs, CVVs, and raw card numbers are never accepted or stored anywhere in the schema.

