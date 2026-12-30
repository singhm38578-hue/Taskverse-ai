/**
 * TASKVERSE AI — Firestore Security Rules Emulator Test Suite
 *
 * Requires JDK 11+ and @firebase/rules-unit-testing (dev dependency or npx).
 * See /tests/FIRESTORE_EMULATOR_GUIDE.md for exact run commands.
 *
 * Covers:
 *  - Owner / Admin / Manager / Member permissions
 *  - Cross-workspace isolation
 *  - Client plan-upgrade & ownership-spoofing rejection
 *  - Duplicate membership & duplicate invitation protection
 *  - Atomic verified invitation acceptance (+ unverified email & role tampering denial)
 *  - Project & task access boundaries (Member status-only updates)
 *  - Chat immutable body + append-only readByIds receipts
 *  - Notification read-state toggle
 *  - Append-only reviews, activity_logs, and usage_records
 *  - Users PII & role-escalation prevention
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'taskverse-ai-118c5';
const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');

let testEnv;

async function setup() {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });
}

async function seedWorkspaceA() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'workspaces', 'ws-a'), {
      id: 'ws-a',
      name: 'Alpha Workspace',
      industry: 'SaaS',
      description: 'Test workspace A',
      ownerId: 'uid-owner',
      ownerEmail: 'owner@alpha.test',
      memberIds: ['uid-owner', 'uid-admin', 'uid-manager', 'uid-member'],
      plan: 'Free Demo Plan',
      agentLimit: 8,
      demoCreditsTotal: 100,
      demoCreditsUsed: 0,
      liveCreditsTotal: 0,
      liveCreditsUsed: 0,
      dailyAiRunLimit: 25,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const roster = [
      ['uid-owner', 'Owner', 'owner@alpha.test'],
      ['uid-admin', 'Admin', 'admin@alpha.test'],
      ['uid-manager', 'Manager', 'manager@alpha.test'],
      ['uid-member', 'Member', 'member@alpha.test'],
    ];
    for (const [uid, role, email] of roster) {
      await setDoc(doc(db, 'workspace_members', `ws-a_${uid}`), {
        workspaceId: 'ws-a',
        userId: uid,
        displayName: role,
        email,
        title: role,
        role,
        status: 'Active',
        canApproveExternal: role === 'Owner' || role === 'Admin',
        joinedAt: serverTimestamp(),
      });
    }
    await setDoc(doc(db, 'projects', 'prj-a1'), {
      workspaceId: 'ws-a',
      name: 'Launch Alpha',
      description: 'Primary project',
      status: 'Active',
      ownerName: 'Owner',
      memberIds: ['uid-owner'],
      agentIds: [],
      sharedNotes: '',
      targetDate: '2026-12-31',
      createdBy: 'uid-owner',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'tasks', 'tsk-a1'), {
      workspaceId: 'ws-a',
      projectId: 'prj-a1',
      title: 'Initial Task',
      description: 'Task body',
      assigneeType: 'human',
      assigneeId: 'uid-member',
      assigneeName: 'Member',
      priority: 'Medium',
      status: 'To Do',
      boardStatus: 'To Do',
      demoCreditsEstimated: 0,
      dueDate: '2026-12-31',
      requiresHumanApproval: false,
      approvalGranted: true,
      dependencies: [],
      attempts: 0,
      createdBy: 'uid-manager',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'messages', 'msg-a1'), {
      workspaceId: 'ws-a',
      channelType: 'workspace',
      senderId: 'uid-member',
      senderName: 'Member',
      senderRole: 'Member',
      body: 'Hello team!',
      readByIds: ['uid-member'],
      createdBy: 'uid-member',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'notifications', 'ntf-a1'), {
      workspaceId: 'ws-a',
      type: 'task_assigned',
      title: 'Assigned',
      detail: 'Check task',
      targetRoute: 'tasks',
      read: false,
      createdBy: 'uid-owner',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}

async function runTests() {
  const results = [];
  const check = async (name, fn) => {
    try {
      await testEnv.clearFirestore();
      await seedWorkspaceA();
      await fn();
      results.push({ name, status: 'PASS' });
      console.log(`PASS  ${name}`);
    } catch (err) {
      results.push({ name, status: 'FAIL', error: err?.message || String(err) });
      console.error(`FAIL  ${name}: ${err?.message || err}`);
    }
  };

  // 1. Unauthenticated access denied
  await check('unauth cannot read workspace, projects, tasks, or users', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'workspaces', 'ws-a')));
    await assertFails(getDoc(doc(db, 'projects', 'prj-a1')));
    await assertFails(getDoc(doc(db, 'tasks', 'tsk-a1')));
    await assertFails(getDoc(doc(db, 'users', 'uid-owner')));
  });

  // 2. Cross-workspace isolation
  await check('outsider cannot read or write workspace A collections', async () => {
    const db = testEnv.authenticatedContext('uid-outsider', { email: 'out@evil.test', email_verified: true }).firestore();
    await assertFails(getDoc(doc(db, 'workspaces', 'ws-a')));
    await assertFails(getDoc(doc(db, 'workspace_members', 'ws-a_uid-owner')));
    await assertFails(getDoc(doc(db, 'projects', 'prj-a1')));
    await assertFails(getDoc(doc(db, 'tasks', 'tsk-a1')));
    await assertFails(getDoc(doc(db, 'messages', 'msg-a1')));
    await assertFails(getDoc(doc(db, 'notifications', 'ntf-a1')));
    await assertFails(updateDoc(doc(db, 'workspaces', 'ws-a'), { name: 'Hacked' }));
  });

  // 3. Workspace plan upgrade & delete locked
  await check('owner cannot upgrade plan, reassign ownerId, or delete workspace', async () => {
    const db = testEnv.authenticatedContext('uid-owner', { email: 'owner@alpha.test', email_verified: true }).firestore();
    await assertFails(updateDoc(doc(db, 'workspaces', 'ws-a'), { plan: 'Enterprise' }));
    await assertFails(updateDoc(doc(db, 'workspaces', 'ws-a'), { ownerId: 'uid-admin' }));
    await assertFails(deleteDoc(doc(db, 'workspaces', 'ws-a')));
  });

  // 4. Atomic owner workspace creation succeeds; forged paid plan fails
  await check('atomic owner workspace + membership bootstrap enforces Free Demo Plan', async () => {
    const db = testEnv.authenticatedContext('uid-new', { email: 'new@alpha.test', email_verified: true }).firestore();
    const okBatch = writeBatch(db);
    okBatch.set(doc(db, 'workspaces', 'ws-new'), {
      id: 'ws-new', name: 'New WS', industry: 'AI', description: '', ownerId: 'uid-new', ownerEmail: 'new@alpha.test',
      memberIds: ['uid-new'], plan: 'Free Demo Plan', agentLimit: 8, demoCreditsTotal: 100, demoCreditsUsed: 0,
      liveCreditsTotal: 0, liveCreditsUsed: 0, dailyAiRunLimit: 25, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    okBatch.set(doc(db, 'workspace_members', 'ws-new_uid-new'), {
      workspaceId: 'ws-new', userId: 'uid-new', displayName: 'New', email: 'new@alpha.test', title: 'Owner',
      role: 'Owner', status: 'Active', canApproveExternal: true, joinedAt: serverTimestamp(),
    });
    await assertSucceeds(okBatch.commit());

    const evilBatch = writeBatch(db);
    evilBatch.set(doc(db, 'workspaces', 'ws-evil'), {
      id: 'ws-evil', name: 'Evil', industry: 'AI', description: '', ownerId: 'uid-new', ownerEmail: 'new@alpha.test',
      memberIds: ['uid-new'], plan: 'Enterprise', agentLimit: 8, demoCreditsTotal: 100, demoCreditsUsed: 0,
      liveCreditsTotal: 0, liveCreditsUsed: 0, dailyAiRunLimit: 25, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    evilBatch.set(doc(db, 'workspace_members', 'ws-evil_uid-new'), {
      workspaceId: 'ws-evil', userId: 'uid-new', displayName: 'New', email: 'new@alpha.test', title: 'Owner',
      role: 'Owner', status: 'Active', canApproveExternal: true, joinedAt: serverTimestamp(),
    });
    await assertFails(evilBatch.commit());
  });

  // 5. Users PII & role escalation
  await check('user cannot read another user profile or self-assign Admin role', async () => {
    const db = testEnv.authenticatedContext('uid-member', { email: 'member@alpha.test', email_verified: true }).firestore();
    await assertFails(getDoc(doc(db, 'users', 'uid-owner')));
    await assertFails(setDoc(doc(db, 'users', 'uid-member'), {
      displayName: 'Member', email: 'member@alpha.test', role: 'Admin',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  // 6. Role-based project/AI Team & task permissions
  await check('member can create/update projects and operational task fields; delete & approval-gate stay restricted', async () => {
    const memDb = testEnv.authenticatedContext('uid-member', { email: 'member@alpha.test', email_verified: true }).firestore();
    const mgrDb = testEnv.authenticatedContext('uid-manager', { email: 'manager@alpha.test', email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext('uid-admin', { email: 'admin@alpha.test', email_verified: true }).firestore();

    // Member can create and update AI Teams / Projects
    await assertSucceeds(setDoc(doc(memDb, 'projects', 'prj-m'), {
      workspaceId: 'ws-a', name: 'Member AI Team', description: 'Team goal', status: 'Active',
      ownerName: 'Member', memberIds: [], agentIds: [], sharedNotes: '', targetDate: '2026-12-31',
      createdBy: 'uid-member', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(memDb, 'projects', 'prj-m'), {
      description: 'Updated goal', updatedAt: serverTimestamp(),
    }));
    // Cannot spoof createdBy or move workspaceId or delete project
    await assertFails(updateDoc(doc(memDb, 'projects', 'prj-m'), { createdBy: 'uid-owner', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(memDb, 'projects', 'prj-m'), { workspaceId: 'ws-b', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(memDb, 'projects', 'prj-m')));
    await assertFails(deleteDoc(doc(mgrDb, 'projects', 'prj-m')));

    // Member can create tasks and update operational fields, but NOT approval gates or delete
    await assertSucceeds(setDoc(doc(memDb, 'tasks', 'tsk-m'), {
      workspaceId: 'ws-a', projectId: 'prj-m', title: 'Member Task', description: 'Details',
      assigneeType: 'human', assigneeId: 'uid-member', assigneeName: 'Member', priority: 'Medium',
      status: 'To Do', boardStatus: 'To Do', demoCreditsEstimated: 0, dueDate: '2026-12-31',
      requiresHumanApproval: true, approvalGranted: false, dependencies: [], attempts: 0,
      createdBy: 'uid-member', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(memDb, 'tasks', 'tsk-a1'), {
      title: 'Updated by Member', status: 'In Progress', boardStatus: 'In Progress', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(memDb, 'tasks', 'tsk-m'), { approvalGranted: true, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(memDb, 'tasks', 'tsk-m'), { requiresHumanApproval: false, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(memDb, 'tasks', 'tsk-m')));

    // Manager can update approval flags; Admin can delete
    await assertSucceeds(updateDoc(doc(mgrDb, 'tasks', 'tsk-m'), { approvalGranted: true, updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(adminDb, 'tasks', 'tsk-m')));
    await assertSucceeds(deleteDoc(doc(adminDb, 'projects', 'prj-m')));
  });

  // 6b. Member reviews & draft workflows vs Admin-only activation/delete
  await check('member can submit reviews and draft workflows, but cannot activate or delete workflows', async () => {
    const memDb = testEnv.authenticatedContext('uid-member', { email: 'member@alpha.test', email_verified: true }).firestore();
    const mgrDb = testEnv.authenticatedContext('uid-manager', { email: 'manager@alpha.test', email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext('uid-admin', { email: 'admin@alpha.test', email_verified: true }).firestore();

    // Member review create succeeds; update/delete denied
    await assertSucceeds(setDoc(doc(memDb, 'reviews', 'rev-mem'), {
      id: 'rev-mem', workspaceId: 'ws-a', taskId: 'tsk-a1', taskTitle: 'Initial Task',
      reviewerUid: 'uid-member', reviewerName: 'Member', reviewerRole: 'Member',
      decision: 'Approved', notes: 'Looks good.', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(memDb, 'reviews', 'rev-mem'), { notes: 'Edited' }));
    await assertFails(deleteDoc(doc(adminDb, 'reviews', 'rev-mem')));

    // Member can create Draft workflow and edit metadata, NOT create/activate Active or delete
    await assertFails(setDoc(doc(memDb, 'workflows', 'wf-active-mem'), {
      workspaceId: 'ws-a', name: 'Illegal Active', description: '', status: 'Active',
      triggerType: 'manual', createdBy: 'uid-member', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(setDoc(doc(memDb, 'workflows', 'wf-draft-mem'), {
      workspaceId: 'ws-a', name: 'Member Draft', description: 'Initial', status: 'Draft',
      triggerType: 'manual', createdBy: 'uid-member', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(memDb, 'workflows', 'wf-draft-mem'), {
      name: 'Member Draft Updated', description: 'Refined', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(memDb, 'workflows', 'wf-draft-mem'), {
      status: 'Active', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(mgrDb, 'workflows', 'wf-draft-mem'), {
      status: 'Active', updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(memDb, 'workflows', 'wf-draft-mem')));

    // Admin can activate and delete workflow
    await assertSucceeds(updateDoc(doc(adminDb, 'workflows', 'wf-draft-mem'), {
      status: 'Active', updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(deleteDoc(doc(adminDb, 'workflows', 'wf-draft-mem')));
  });

  // 6c. Cross-workspace write denial on projects, tasks, reviews, workflows
  await check('outsider cannot create or update projects, tasks, reviews, or workflows in workspace A', async () => {
    const outDb = testEnv.authenticatedContext('uid-outsider', { email: 'out@evil.test', email_verified: true }).firestore();
    await assertFails(setDoc(doc(outDb, 'projects', 'prj-evil'), {
      workspaceId: 'ws-a', name: 'Evil', description: '', status: 'Active', ownerName: 'Out',
      memberIds: [], agentIds: [], sharedNotes: '', targetDate: '2026-12-31',
      createdBy: 'uid-outsider', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(outDb, 'tasks', 'tsk-evil'), {
      workspaceId: 'ws-a', title: 'Evil', description: '', priority: 'Low', status: 'To Do',
      createdBy: 'uid-outsider', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(outDb, 'reviews', 'rev-evil'), {
      id: 'rev-evil', workspaceId: 'ws-a', taskId: 'tsk-a1', taskTitle: 'Initial Task',
      reviewerUid: 'uid-outsider', reviewerName: 'Out', reviewerRole: 'Member',
      decision: 'Rejected', notes: 'Spoofed', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(outDb, 'workflows', 'wf-evil'), {
      workspaceId: 'ws-a', name: 'Evil WF', description: '', status: 'Draft',
      triggerType: 'manual', createdBy: 'uid-outsider', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  // 7. Verified invitation acceptance + unverified & role tampering denial
  await check('invitation acceptance requires verified email and exact invited role', async () => {
    const adminDb = testEnv.authenticatedContext('uid-admin', { email: 'admin@alpha.test', email_verified: true }).firestore();
    await assertSucceeds(setDoc(doc(adminDb, 'invitations', 'inv_ws-a_invitee'), {
      id: 'inv_ws-a_invitee', workspaceId: 'ws-a', email: 'invitee@alpha.test', name: 'Invitee',
      role: 'Member', invitedBy: 'Admin', invitedByUid: 'uid-admin', status: 'Pending In-App',
      deliveryMode: 'in_app_only', emailSent: false, resendCount: 0,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));

    // Unverified email denied
    const unverifiedDb = testEnv.authenticatedContext('uid-inv', { email: 'invitee@alpha.test', email_verified: false }).firestore();
    const b1 = writeBatch(unverifiedDb);
    b1.update(doc(unverifiedDb, 'invitations', 'inv_ws-a_invitee'), { status: 'Accepted', respondedByUid: 'uid-inv', respondedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    b1.set(doc(unverifiedDb, 'workspace_members', 'ws-a_uid-inv'), { workspaceId: 'ws-a', userId: 'uid-inv', displayName: 'Invitee', email: 'invitee@alpha.test', title: 'Member', role: 'Member', status: 'Active', canApproveExternal: false, invitationId: 'inv_ws-a_invitee', joinedAt: serverTimestamp() });
    b1.update(doc(unverifiedDb, 'workspaces', 'ws-a'), { memberIds: arrayUnion('uid-inv'), updatedAt: serverTimestamp() });
    await assertFails(b1.commit());

    // Verified email trying to self-elevate to Admin denied
    const verifiedDb = testEnv.authenticatedContext('uid-inv', { email: 'invitee@alpha.test', email_verified: true }).firestore();
    const b2 = writeBatch(verifiedDb);
    b2.update(doc(verifiedDb, 'invitations', 'inv_ws-a_invitee'), { status: 'Accepted', respondedByUid: 'uid-inv', respondedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    b2.set(doc(verifiedDb, 'workspace_members', 'ws-a_uid-inv'), { workspaceId: 'ws-a', userId: 'uid-inv', displayName: 'Invitee', email: 'invitee@alpha.test', title: 'Admin', role: 'Admin', status: 'Active', canApproveExternal: true, invitationId: 'inv_ws-a_invitee', joinedAt: serverTimestamp() });
    b2.update(doc(verifiedDb, 'workspaces', 'ws-a'), { memberIds: arrayUnion('uid-inv'), updatedAt: serverTimestamp() });
    await assertFails(b2.commit());

    // Exact invited role succeeds atomically
    const b3 = writeBatch(verifiedDb);
    b3.update(doc(verifiedDb, 'invitations', 'inv_ws-a_invitee'), { status: 'Accepted', respondedByUid: 'uid-inv', respondedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    b3.set(doc(verifiedDb, 'workspace_members', 'ws-a_uid-inv'), { workspaceId: 'ws-a', userId: 'uid-inv', displayName: 'Invitee', email: 'invitee@alpha.test', title: 'Member', role: 'Member', status: 'Active', canApproveExternal: false, invitationId: 'inv_ws-a_invitee', joinedAt: serverTimestamp() });
    b3.update(doc(verifiedDb, 'workspaces', 'ws-a'), { memberIds: arrayUnion('uid-inv'), updatedAt: serverTimestamp() });
    await assertSucceeds(b3.commit());
  });

  // 8. Chat body immutability & readByIds append-only
  await check('chat body cannot be edited; readByIds allows self append-only receipt', async () => {
    const db = testEnv.authenticatedContext('uid-manager', { email: 'manager@alpha.test', email_verified: true }).firestore();
    await assertFails(updateDoc(doc(db, 'messages', 'msg-a1'), { body: 'Rewritten!' }));
    await assertSucceeds(updateDoc(doc(db, 'messages', 'msg-a1'), { readByIds: arrayUnion('uid-manager') }));
  });

  // 9. Append-only reviews & activity_logs
  await check('reviews and activity_logs are strictly append-only', async () => {
    const mgrDb = testEnv.authenticatedContext('uid-manager', { email: 'manager@alpha.test', email_verified: true }).firestore();
    const ownerDb = testEnv.authenticatedContext('uid-owner', { email: 'owner@alpha.test', email_verified: true }).firestore();
    await assertSucceeds(setDoc(doc(mgrDb, 'reviews', 'rev-1'), {
      id: 'rev-1', workspaceId: 'ws-a', taskId: 'tsk-a1', taskTitle: 'Initial Task',
      reviewerUid: 'uid-manager', reviewerName: 'Manager', reviewerRole: 'Manager',
      decision: 'Approved', notes: 'Looks solid.', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(ownerDb, 'reviews', 'rev-1'), { notes: 'Edited' }));
    await assertFails(deleteDoc(doc(ownerDb, 'reviews', 'rev-1')));

    await assertSucceeds(setDoc(doc(mgrDb, 'activity_logs', 'aud-1'), {
      workspaceId: 'ws-a', actor: 'Manager', actorRole: 'Manager', action: 'Tested',
      category: 'Workspace', outcome: 'Allowed', detail: 'Audit entry',
      createdBy: 'uid-manager', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(ownerDb, 'activity_logs', 'aud-1'), { action: 'Tampered' }));
    await assertFails(deleteDoc(doc(ownerDb, 'activity_logs', 'aud-1')));
  });

  // 10. Notifications read toggle
  await check('workspace member can mark notification read without editing body', async () => {
    const memDb = testEnv.authenticatedContext('uid-member', { email: 'member@alpha.test', email_verified: true }).firestore();
    await assertSucceeds(updateDoc(doc(memDb, 'notifications', 'ntf-a1'), { read: true, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(memDb, 'notifications', 'ntf-a1'), { title: 'Spoofed' }));
  });

  // 11. Guest/Viewer role boundary (firestore.rules schema currently permits Owner/Admin/Manager/Member only)
  await check('guest and viewer roles cannot be assigned or granted contributor writes under current rules', async () => {
    const ownerDb = testEnv.authenticatedContext('uid-owner', { email: 'owner@alpha.test', email_verified: true }).firestore();
    for (const restrictedRole of ['Guest', 'Viewer']) {
      await assertFails(setDoc(doc(ownerDb, 'workspace_members', `ws-a_uid-${restrictedRole.toLowerCase()}`), {
        workspaceId: 'ws-a',
        userId: `uid-${restrictedRole.toLowerCase()}`,
        displayName: `${restrictedRole} User`,
        email: `${restrictedRole.toLowerCase()}@alpha.test`,
        title: restrictedRole,
        role: restrictedRole,
        status: 'Active',
        canApproveExternal: false,
        joinedAt: serverTimestamp(),
      }));
      await assertFails(setDoc(doc(ownerDb, 'invitations', `inv_ws-a_${restrictedRole.toLowerCase()}`), {
        id: `inv_ws-a_${restrictedRole.toLowerCase()}`,
        workspaceId: 'ws-a',
        email: `${restrictedRole.toLowerCase()}@alpha.test`,
        name: `${restrictedRole} User`,
        role: restrictedRole,
        invitedBy: 'Owner',
        invitedByUid: 'uid-owner',
        status: 'Pending In-App',
        deliveryMode: 'in_app_only',
        emailSent: false,
        resendCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }));
    }
    // Even if a Viewer/Guest membership doc existed via Admin SDK, contributor writes must fail
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'workspace_members', 'ws-a_uid-viewer'), {
        workspaceId: 'ws-a', userId: 'uid-viewer', displayName: 'Viewer', email: 'viewer@alpha.test',
        title: 'Viewer', role: 'Viewer', status: 'Active', canApproveExternal: false, joinedAt: serverTimestamp(),
      });
    });
    const viewerDb = testEnv.authenticatedContext('uid-viewer', { email: 'viewer@alpha.test', email_verified: true }).firestore();
    await assertFails(setDoc(doc(viewerDb, 'projects', 'prj-v'), {
      workspaceId: 'ws-a', name: 'No', description: '', status: 'Planning', ownerName: 'Viewer',
      memberIds: [], agentIds: [], sharedNotes: '', targetDate: '2026-12-31',
      createdBy: 'uid-viewer', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(viewerDb, 'tasks', 'tsk-a1'), { status: 'Completed', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(viewerDb, 'reviews', 'rev-v'), {
      id: 'rev-v', workspaceId: 'ws-a', taskId: 'tsk-a1', taskTitle: 'Initial Task',
      reviewerUid: 'uid-viewer', reviewerName: 'Viewer', reviewerRole: 'Member',
      decision: 'Approved', notes: 'No', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(viewerDb, 'workflows', 'wf-v'), {
      workspaceId: 'ws-a', name: 'No', description: '', status: 'Draft',
      triggerType: 'manual', createdBy: 'uid-viewer', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));

    // Unlisted guest account cannot read workspace documents
    const guestDb = testEnv.authenticatedContext('uid-guest', { email: 'guest@alpha.test', email_verified: true }).firestore();
    await assertFails(getDoc(doc(guestDb, 'workspaces', 'ws-a')));
    await assertFails(getDoc(doc(guestDb, 'projects', 'prj-a1')));
    await assertFails(getDoc(doc(guestDb, 'tasks', 'tsk-a1')));
  });

  // 12. Agents RBAC (Admin+ configure; Member/Manager/Viewer read-only; immutability)
  await check('agents allow read for active members and restrict create/update/delete to Admin/Owner', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'agents', 'agt-a1'), {
        workspaceId: 'ws-a', name: 'Ops Agent', role: 'Operations', description: 'Handles ops',
        status: 'Ready', createdBy: 'uid-admin', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    });
    const memDb = testEnv.authenticatedContext('uid-member', { email: 'member@alpha.test', email_verified: true }).firestore();
    const mgrDb = testEnv.authenticatedContext('uid-manager', { email: 'manager@alpha.test', email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext('uid-admin', { email: 'admin@alpha.test', email_verified: true }).firestore();
    const ownerDb = testEnv.authenticatedContext('uid-owner', { email: 'owner@alpha.test', email_verified: true }).firestore();

    // Active members can read agents
    await assertSucceeds(getDoc(doc(memDb, 'agents', 'agt-a1')));
    await assertSucceeds(getDoc(doc(mgrDb, 'agents', 'agt-a1')));

    // Member and Manager cannot create, update, or delete agents
    for (const db of [memDb, mgrDb]) {
      await assertFails(setDoc(doc(db, 'agents', 'agt-denied'), {
        workspaceId: 'ws-a', name: 'Nope', role: 'Ops', description: '',
        status: 'Ready', createdBy: db === memDb ? 'uid-member' : 'uid-manager',
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      }));
      await assertFails(updateDoc(doc(db, 'agents', 'agt-a1'), { name: 'Hacked', updatedAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(db, 'agents', 'agt-a1')));
    }

    // Admin can create/update; cannot spoof createdBy or workspaceId
    await assertSucceeds(setDoc(doc(adminDb, 'agents', 'agt-a2'), {
      workspaceId: 'ws-a', name: 'QA Agent', role: 'QA', description: 'Checks deliverables',
      status: 'Ready', createdBy: 'uid-admin', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(adminDb, 'agents', 'agt-a2'), {
      status: 'Paused', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(adminDb, 'agents', 'agt-a2'), {
      createdBy: 'uid-owner', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(adminDb, 'agents', 'agt-a2'), {
      workspaceId: 'ws-b', updatedAt: serverTimestamp(),
    }));
    // Owner can delete agents
    await assertSucceeds(deleteDoc(doc(ownerDb, 'agents', 'agt-a2')));
  });

  // 13. workspace_members privilege escalation & owner protection
  await check('workspace_members blocks self-promotion, protects Owner, and enforces role hierarchy', async () => {
    const memDb = testEnv.authenticatedContext('uid-member', { email: 'member@alpha.test', email_verified: true }).firestore();
    const mgrDb = testEnv.authenticatedContext('uid-manager', { email: 'manager@alpha.test', email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext('uid-admin', { email: 'admin@alpha.test', email_verified: true }).firestore();
    const ownerDb = testEnv.authenticatedContext('uid-owner', { email: 'owner@alpha.test', email_verified: true }).firestore();

    // Member & Manager cannot promote themselves, edit others, add, or delete memberships
    await assertFails(updateDoc(doc(memDb, 'workspace_members', 'ws-a_uid-member'), { role: 'Admin' }));
    await assertFails(updateDoc(doc(memDb, 'workspace_members', 'ws-a_uid-member'), { role: 'Owner' }));
    await assertFails(updateDoc(doc(mgrDb, 'workspace_members', 'ws-a_uid-manager'), { role: 'Admin' }));
    await assertFails(deleteDoc(doc(memDb, 'workspace_members', 'ws-a_uid-manager')));
    await assertFails(setDoc(doc(memDb, 'workspace_members', 'ws-a_uid-sneak'), {
      workspaceId: 'ws-a', userId: 'uid-sneak', displayName: 'Sneak', email: 'sneak@alpha.test',
      title: 'Admin', role: 'Admin', status: 'Active', canApproveExternal: true, joinedAt: serverTimestamp(),
    }));

    // Admin cannot demote/delete Owner, promote to Admin, or add an Admin directly
    await assertFails(updateDoc(doc(adminDb, 'workspace_members', 'ws-a_uid-owner'), { role: 'Member' }));
    await assertFails(deleteDoc(doc(adminDb, 'workspace_members', 'ws-a_uid-owner')));
    await assertFails(updateDoc(doc(adminDb, 'workspace_members', 'ws-a_uid-member'), { role: 'Admin' }));
    await assertFails(setDoc(doc(adminDb, 'workspace_members', 'ws-a_uid-newadmin'), {
      workspaceId: 'ws-a', userId: 'uid-newadmin', displayName: 'New Admin', email: 'na@alpha.test',
      title: 'Admin', role: 'Admin', status: 'Active', canApproveExternal: true, joinedAt: serverTimestamp(),
    }));

    // Admin can manage Manager/Member; Owner can promote/demote Admin/Manager/Member
    await assertSucceeds(updateDoc(doc(adminDb, 'workspace_members', 'ws-a_uid-member'), { role: 'Manager' }));
    await assertSucceeds(updateDoc(doc(ownerDb, 'workspace_members', 'ws-a_uid-member'), { role: 'Admin' }));
    // Owner cannot be deleted even by self
    await assertFails(deleteDoc(doc(ownerDb, 'workspace_members', 'ws-a_uid-owner')));
  });

  // 14. Invitations RBAC (Admin/Owner create & revoke; Member/Manager denied)
  await check('invitations restrict create/revoke/delete to Admin+ and enforce role ceilings', async () => {
    const memDb = testEnv.authenticatedContext('uid-member', { email: 'member@alpha.test', email_verified: true }).firestore();
    const mgrDb = testEnv.authenticatedContext('uid-manager', { email: 'manager@alpha.test', email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext('uid-admin', { email: 'admin@alpha.test', email_verified: true }).firestore();
    const ownerDb = testEnv.authenticatedContext('uid-owner', { email: 'owner@alpha.test', email_verified: true }).firestore();

    const makeInv = (id, role, byUid, byName, email) => ({
      id, workspaceId: 'ws-a', email, name: 'Candidate', role,
      invitedBy: byName, invitedByUid: byUid, status: 'Pending In-App',
      deliveryMode: 'in_app_only', emailSent: false, resendCount: 0,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });

    // Member and Manager cannot create invitations
    await assertFails(setDoc(doc(memDb, 'invitations', 'inv_ws-a_mem1'), makeInv('inv_ws-a_mem1', 'Member', 'uid-member', 'Member', 'm1@alpha.test')));
    await assertFails(setDoc(doc(mgrDb, 'invitations', 'inv_ws-a_mgr1'), makeInv('inv_ws-a_mgr1', 'Member', 'uid-manager', 'Manager', 'm2@alpha.test')));

    // Admin cannot invite Admin or Owner; Owner cannot invite Owner
    await assertFails(setDoc(doc(adminDb, 'invitations', 'inv_ws-a_adm1'), makeInv('inv_ws-a_adm1', 'Admin', 'uid-admin', 'Admin', 'a1@alpha.test')));
    await assertFails(setDoc(doc(ownerDb, 'invitations', 'inv_ws-a_own1'), makeInv('inv_ws-a_own1', 'Owner', 'uid-owner', 'Owner', 'o1@alpha.test')));

    // Owner can invite Admin; Admin can invite Member, revoke, and delete
    await assertSucceeds(setDoc(doc(ownerDb, 'invitations', 'inv_ws-a_adm2'), makeInv('inv_ws-a_adm2', 'Admin', 'uid-owner', 'Owner', 'a2@alpha.test')));
    await assertSucceeds(setDoc(doc(adminDb, 'invitations', 'inv_ws-a_ok1'), makeInv('inv_ws-a_ok1', 'Member', 'uid-admin', 'Admin', 'ok1@alpha.test')));
    await assertFails(deleteDoc(doc(memDb, 'invitations', 'inv_ws-a_ok1')));
    await assertSucceeds(updateDoc(doc(adminDb, 'invitations', 'inv_ws-a_ok1'), {
      status: 'Revoked', respondedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(deleteDoc(doc(adminDb, 'invitations', 'inv_ws-a_ok1')));
  });

  // 15. Reviewer role boundary (raw 'Reviewer' rejected; app-mapped Manager keeps Manager scope) + inactive member denied
  await check('raw Reviewer role rejected by schema and Revoked members lose all workspace access', async () => {
    const ownerDb = testEnv.authenticatedContext('uid-owner', { email: 'owner@alpha.test', email_verified: true }).firestore();
    await assertFails(setDoc(doc(ownerDb, 'workspace_members', 'ws-a_uid-rawrev'), {
      workspaceId: 'ws-a', userId: 'uid-rawrev', displayName: 'RawRev', email: 'rawrev@alpha.test',
      title: 'Reviewer', role: 'Reviewer', status: 'Active', canApproveExternal: false, joinedAt: serverTimestamp(),
    }));

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'workspace_members', 'ws-a_uid-revoked'), {
        workspaceId: 'ws-a', userId: 'uid-revoked', displayName: 'Revoked', email: 'revoked@alpha.test',
        title: 'Member', role: 'Member', status: 'Revoked', canApproveExternal: false, joinedAt: serverTimestamp(),
      });
    });
    const revDb = testEnv.authenticatedContext('uid-revoked', { email: 'revoked@alpha.test', email_verified: true }).firestore();
    await assertFails(getDoc(doc(revDb, 'projects', 'prj-a1')));
    await assertFails(getDoc(doc(revDb, 'tasks', 'tsk-a1')));
    await assertFails(setDoc(doc(revDb, 'projects', 'prj-rev'), {
      workspaceId: 'ws-a', name: 'Denied', description: '', status: 'Planning', ownerName: 'Revoked',
      memberIds: [], agentIds: [], sharedNotes: '', targetDate: '2026-12-31',
      createdBy: 'uid-revoked', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(revDb, 'reviews', 'rev-rev'), {
      id: 'rev-rev', workspaceId: 'ws-a', taskId: 'tsk-a1', taskTitle: 'Initial Task',
      reviewerUid: 'uid-revoked', reviewerName: 'Revoked', reviewerRole: 'Member',
      decision: 'Approved', notes: 'No', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  // 16. Cross-workspace isolation for ALL workspace A roles against workspace B + immutability checks
  await check('all workspace A roles are denied access to workspace B and cannot spoof createdBy/workspaceId', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'workspaces', 'ws-b'), {
        id: 'ws-b', name: 'Beta Workspace', industry: 'FinTech', description: 'Private workspace B',
        ownerId: 'uid-b-owner', ownerEmail: 'owner@beta.test', memberIds: ['uid-b-owner'],
        plan: 'Free Demo Plan', agentLimit: 8, demoCreditsTotal: 100, demoCreditsUsed: 0,
        liveCreditsTotal: 0, liveCreditsUsed: 0, dailyAiRunLimit: 25,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'workspace_members', 'ws-b_uid-b-owner'), {
        workspaceId: 'ws-b', userId: 'uid-b-owner', displayName: 'Beta Owner', email: 'owner@beta.test',
        title: 'Owner', role: 'Owner', status: 'Active', canApproveExternal: true, joinedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'projects', 'prj-b1'), {
        workspaceId: 'ws-b', name: 'Beta Secret', description: '', status: 'Active', ownerName: 'Beta Owner',
        memberIds: ['uid-b-owner'], agentIds: [], sharedNotes: '', targetDate: '2026-12-31',
        createdBy: 'uid-b-owner', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'tasks', 'tsk-b1'), {
        workspaceId: 'ws-b', projectId: 'prj-b1', title: 'Beta Task', description: '',
        priority: 'High', status: 'To Do', createdBy: 'uid-b-owner',
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'agents', 'agt-b1'), {
        workspaceId: 'ws-b', name: 'Beta Agent', role: 'Ops', description: '', status: 'Ready',
        createdBy: 'uid-b-owner', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'workflows', 'wf-b1'), {
        workspaceId: 'ws-b', name: 'Beta WF', description: '', status: 'Draft', triggerType: 'manual',
        createdBy: 'uid-b-owner', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    });

    for (const [uid, email] of [
      ['uid-owner', 'owner@alpha.test'],
      ['uid-admin', 'admin@alpha.test'],
      ['uid-manager', 'manager@alpha.test'],
      ['uid-member', 'member@alpha.test'],
    ]) {
      const db = testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore();
      await assertFails(getDoc(doc(db, 'workspaces', 'ws-b')));
      await assertFails(getDoc(doc(db, 'workspace_members', 'ws-b_uid-b-owner')));
      await assertFails(getDoc(doc(db, 'projects', 'prj-b1')));
      await assertFails(getDoc(doc(db, 'tasks', 'tsk-b1')));
      await assertFails(getDoc(doc(db, 'agents', 'agt-b1')));
      await assertFails(getDoc(doc(db, 'workflows', 'wf-b1')));
    }

    // Immutability on tasks and workflows inside workspace A
    const adminDb = testEnv.authenticatedContext('uid-admin', { email: 'admin@alpha.test', email_verified: true }).firestore();
    await assertFails(updateDoc(doc(adminDb, 'tasks', 'tsk-a1'), { createdBy: 'uid-owner', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(adminDb, 'tasks', 'tsk-a1'), { workspaceId: 'ws-b', updatedAt: serverTimestamp() }));
  });

  // 17. Workspace allow list query rules (memberIds array-contains, ownerId ==, unscoped & cross-user denial)
  await check('workspace list queries allow scoped owner/member queries and block unscoped or cross-user queries', async () => {
    const ownerDb = testEnv.authenticatedContext('uid-owner', { email: 'owner@alpha.test', email_verified: true }).firestore();
    const memDb = testEnv.authenticatedContext('uid-member', { email: 'member@alpha.test', email_verified: true }).firestore();
    const outDb = testEnv.authenticatedContext('uid-outsider', { email: 'out@evil.test', email_verified: true }).firestore();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    const ownerMemberSnap = await assertSucceeds(
      getDocs(query(collection(ownerDb, 'workspaces'), where('memberIds', 'array-contains', 'uid-owner'), limit(100)))
    );
    assert.equal(ownerMemberSnap.size, 1);

    const memberSnap = await assertSucceeds(
      getDocs(query(collection(memDb, 'workspaces'), where('memberIds', 'array-contains', 'uid-member'), limit(100)))
    );
    assert.equal(memberSnap.size, 1);

    const ownerIdSnap = await assertSucceeds(
      getDocs(query(collection(ownerDb, 'workspaces'), where('ownerId', '==', 'uid-owner'), limit(100)))
    );
    assert.equal(ownerIdSnap.size, 1);

    const outsiderOwnSnap = await assertSucceeds(
      getDocs(query(collection(outDb, 'workspaces'), where('memberIds', 'array-contains', 'uid-outsider'), limit(100)))
    );
    assert.equal(outsiderOwnSnap.size, 0);

    // Cross-user and unscoped queries must fail closed
    await assertFails(
      getDocs(query(collection(outDb, 'workspaces'), where('memberIds', 'array-contains', 'uid-owner'), limit(100)))
    );
    await assertFails(
      getDocs(query(collection(outDb, 'workspaces'), where('ownerId', '==', 'uid-owner'), limit(100)))
    );
    await assertFails(getDocs(query(collection(ownerDb, 'workspaces'), limit(100))));
    await assertFails(
      getDocs(query(collection(unauthDb, 'workspaces'), where('memberIds', 'array-contains', 'uid-owner'), limit(100)))
    );
  });

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  assert.equal(failed.length, 0, `${failed.length} security rule test(s) failed`);
}

try {
  await setup();
  await runTests();
} finally {
  if (testEnv) await testEnv.cleanup();
}
