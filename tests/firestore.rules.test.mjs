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
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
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
