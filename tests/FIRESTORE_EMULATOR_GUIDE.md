# Running TASKVERSE AI Firestore Security Rules Emulator Tests

Because JDK 11+ (`java`) and `@firebase/rules-unit-testing` are not installed in the hosted build container, the emulator test suite (`/tests/firestore.rules.test.mjs`) must be run locally or in CI with Java 11+.

## Isolated Local Test Config
Use `/firebase.emulator.json` (project root) so Firebase CLI can resolve `firestore.rules` cleanly without altering production config or deploying rules.

## Prerequisites
- Node.js 20+
- JDK 11+ (`java -version`)
- Firebase CLI (`firebase --version`)

## Steps
```bash
# 1. Install the test helper temporarily (do not alter production lockfile unless desired)
npm install --no-save @firebase/rules-unit-testing

# 2. Run the Firestore Emulator with isolated local config and execute all 19 checks
firebase emulators:exec --config firebase.emulator.json \
  --only firestore --project taskverse-ai-118c5 \
  "node tests/firestore.rules.test.mjs"
```

## Expected Result
All 19 test suites should print `PASS` and exit with code `0`:
1. Unauthenticated read/write denial
2. Cross-workspace isolation (outsider vs Workspace A)
3. Owner cannot upgrade plan, reassign `ownerId`, or delete workspace
4. Atomic owner workspace + membership bootstrap enforces `Free Demo Plan`
5. User PII protection & self-elevation denial
6. Member can create/update projects and operational task fields; delete & approval-gate stay restricted
7. Member can submit reviews and draft workflows, cannot create/activate `Active` or delete workflows
8. Outsider cannot create or update projects, tasks, reviews, or workflows in Workspace A
9. Atomic verified invitation acceptance (+ unverified email & role tampering denial)
10. Chat immutable body + append-only `readByIds` receipts
11. Append-only `reviews` & `activity_logs`
12. Notification read toggle without modifying body
13. Guest/Viewer role boundary (`firestore.rules` schema permits `Owner`/`Admin`/`Manager`/`Member` only; Viewer denied contributor writes; unlisted guest denied reads)
14. Agents RBAC (Admin+ configure; Member/Manager read-only; `createdBy`/`workspaceId` immutability)
15. `workspace_members` privilege escalation denial, Owner protection, and role hierarchy
16. Invitations RBAC (Admin/Owner create & revoke; Member/Manager denied; role ceilings)
17. Raw `Reviewer` role rejected by schema (app maps Reviewer → Manager) and `Revoked` members denied all workspace access
18. Cross-workspace isolation for all Workspace A roles (`Owner`/`Admin`/`Manager`/`Member`) against Workspace B + `createdBy`/`workspaceId` immutability
19. Workspace `allow list` query rules (`memberIds` `array-contains`, `ownerId ==`, outsider empty result, cross-user and unscoped query denial)

## Important Rule
Do **not** deploy production rules from this container or without explicit approval after all 19 checks pass.
