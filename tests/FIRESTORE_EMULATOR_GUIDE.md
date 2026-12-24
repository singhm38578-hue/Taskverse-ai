# Running TASKVERSE AI Firestore Security Rules Emulator Tests

Because JDK 11+ is not installed in the hosted build container, the emulator test suite (`/tests/firestore.rules.test.mjs`) must be run locally or in CI with Java 11+.

## Prerequisites
- Node.js 20+
- JDK 11+ (`java -version`)
- Firebase CLI (`npm i -g firebase-tools`)

## Steps
```bash
# 1. Install the test helper temporarily (or as a dev dependency)
npm install --no-save @firebase/rules-unit-testing

# 2. Run the Firestore Emulator with local rules and execute tests
firebase emulators:exec --only firestore --project taskverse-ai-118c5 \
  "node tests/firestore.rules.test.mjs"
```

## Expected Result
All 10 test suites should print `PASS` and exit with code `0`:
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

## Do NOT Deploy Until Passing
Only deploy rules after all 10 emulator checks pass:
```bash
firebase deploy --only firestore:rules --project taskverse-ai-118c5
```
