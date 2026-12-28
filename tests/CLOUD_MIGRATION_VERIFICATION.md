# Cloud Migration Read-Only Verification Checklist

**Project:** `taskverse-ai-118c5`  
**Database:** `(default)`  
**Primary Account to Inspect:** `singhm38578@gmail.com`  
**Safety Rule:** **Read-only inspection only.** Do **not** delete, overwrite, or run migration until every check below is completed and approved.

---

## 1. Confirm User UID in Firebase Authentication
1. Open Firebase Console → **Project `taskverse-ai-118c5`** → **Authentication** → **Users**.
2. Locate `singhm38578@gmail.com`.
3. Copy the exact **User UID** (call this `<UID>`).
4. Confirm the email is verified (`Email verified` status).

## 2. Check Legacy Shared Seed Workspace (Read-Only)
1. Open **Firestore Database** → **`(default)`** → collection **`workspaces`**.
2. Check if document **`ws-studio-north`** exists.
   - **If it does NOT exist:** That explains why `getDoc(workspaces/ws-studio-north)` returned `permission-denied` (the security rule reads `existing().memberIds`, which fails when `resource` is missing).
   - **If it EXISTS:** Inspect fields `ownerId`, `ownerEmail`, and `memberIds`.
     - Verify whether `ownerId == <UID>` and `<UID>` is inside `memberIds`.
     - Do **not** overwrite if owned by a different UID.

## 3. Check Membership Document (Read-Only)
1. Open collection **`workspace_members`**.
2. Check if document **`ws-studio-north_<UID>`** exists.
   - Confirm `workspaceId == "ws-studio-north"`, `userId == "<UID>"`, `role == "Owner"`, and `status == "Active"`.
3. Also check if any user-scoped workspace already exists matching `ws-studio-north-<8-hex-tag>` (created by the updated `firestoreMigrator.ts`).

## 4. Check Existing Child Documents (If `ws-studio-north` Exists)
Inspect whether any legacy shared seed IDs exist and check `workspaceId` / `createdBy`:
- `projects`: `prj-winter-drop`, `prj-support-ops`
- `tasks`: `tsk-101`, `tsk-102`, `tsk-103`, `tsk-104`
- `messages`: `msg-1`, `msg-2`
- `notifications`: `ntf-1`, `ntf-2`, `ntf-3`

## 5. Check Published Security Rules vs Local `firestore.rules`
1. Open **Firestore Database** → **Rules**.
2. Confirm the published rules match local `/firestore.rules` (do **not** deploy changes from this checklist).
3. Note: Current local `firestore.rules` permits `role in ['Owner', 'Admin', 'Manager', 'Member']` (`Guest` is **not** permitted by schema validation).

## 6. Safe Decision Before Any Retry
| Console Finding | Safe Action |
|---|---|
| `ws-studio-north` does **not** exist | Safe to run updated `firestoreMigrator.ts` **after explicit owner approval**. It now queries owned workspaces via `where('memberIds', 'array-contains', uid)` and maps `ws-studio-north` to a user-scoped ID (`ws-studio-north-<tag>`). |
| `ws-studio-north` exists and `ownerId == <UID>` + `workspace_members/ws-studio-north_<UID>` is Active | Updated migrator detects ownership via member query, preserves `ws-studio-north`, skips existing docs, and only adds missing records. |
| `ws-studio-north` exists and belongs to a **different** UID | Do **not** touch `ws-studio-north`. Updated migrator scopes your local seed data to `ws-studio-north-<your-tag>`, isolating both accounts. |
| `users/<UID>` write blocked during registration | Fixed in `src/lib/firebaseAuth.ts` (caught gracefully); inspect published `users` rules if profile sync is desired. |
