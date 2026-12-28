# Running TASKVERSE AI Firestore Security Rules Emulator Tests

Because JDK 11+ (`java`) and `@firebase/rules-unit-testing` are not installed in the hosted build container, the emulator test suite (`/tests/firestore.rules.test.mjs`) must be run locally or in CI with Java 11+.

## Isolated Local Test Config
Use `/tests/firebase.emulator.json` so production configuration files are never created or modified.

## Prerequisites
- Node.js 20+
- JDK 11+ (`java -version`)
- Firebase CLI (`firebase --version`)

## Steps
```bash
# 1. Install the test helper temporarily (do not alter production lockfile unless desired)
npm install --no-save @firebase/rules-unit-testing

# 2. Run the Firestore Emulator with isolated local config and execute all 11 checks
firebase emulators:exec --config tests/firebase.emulator.json \
  --only firestore --project taskverse-ai-118c5 \
  "node tests/firestore.rules.test.mjs"
```

## Expected Result
All 11 test suites should print `PASS` and exit with code `0`:
1. Unauthenticated read/write denial
2. Cross-workspace isolation
3. Owner cannot upgrade plan, reassign `ownerId`, or delete workspace
4. Atomic owner workspace + membership bootstrap enforces `Free Demo Plan`
5. User PII protection & self-elevation denial
6. Role-based project & task permissions (Member status-only)
7. Atomic verified invitation acceptance (+ unverified email & role tampering denial)
8. Chat immutable body + append-only `readByIds` receipts
9. Append-only `reviews` & `activity_logs`
10. Notification read toggle without modifying body
11. Guest role boundary (`firestore.rules` schema currently allows `Owner`/`Admin`/`Manager`/`Member` only; unlisted guest denied reads)

## Important Rule
Do **not** deploy production rules from this container or without explicit approval after all 11 checks pass.
