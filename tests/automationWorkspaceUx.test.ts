import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  describeWorkflowFlow,
  getAssignableInviteRoles,
  getSensitiveWorkflowActions,
  toFriendlyError,
} from '../src/lib/uxCopy';
import type { WorkflowNode } from '../src/types';

let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS  ${name}`);
}

test('toFriendlyError maps technical codes to plain language and retry guidance', () => {
  assert.match(toFriendlyError('AUTH_REQUIRED (401)').summary, /sign in/i);
  assert.match(toFriendlyError('ROLE_FORBIDDEN: Only Owner or Admin').summary, /role/i);
  assert.match(toFriendlyError('WORKSPACE_FORBIDDEN 403').summary, /access/i);
  assert.match(toFriendlyError('QUOTA_EXCEEDED 429').summary, /limit/i);
  assert.match(toFriendlyError('EMAIL_NOT_CONFIGURED 503').summary, /email/i);
  assert.match(toFriendlyError('Failed to fetch timeout').summary, /reach the server/i);
  assert.match(toFriendlyError('External action not configured').summary, /blocked/i);
  assert.ok(toFriendlyError('AUTH_REQUIRED').guidance.length > 10);
});

test('getSensitiveWorkflowActions flags external, message, and data-write steps', () => {
  const nodes: WorkflowNode[] = [
    { id: '1', type: 'trigger', label: 'Start', description: '', configSummary: '', triggerType: 'manual' },
    { id: '2', type: 'agent', label: 'Draft brief', description: '', configSummary: '' },
    { id: '3', type: 'end', label: 'End', description: '', configSummary: '' },
  ];
  assert.equal(getSensitiveWorkflowActions(nodes).length, 0);

  const sensitiveNodes: WorkflowNode[] = [
    ...nodes,
    { id: '4', type: 'notification', label: 'Alert Team', description: '', configSummary: '' },
    { id: '5', type: 'action', label: 'Send Email', description: '', configSummary: '', actionKind: 'external_email', externalAction: true },
    { id: '6', type: 'action', label: 'Create Task', description: '', configSummary: '', actionKind: 'create_task' },
  ];
  const warnings = getSensitiveWorkflowActions(sensitiveNodes);
  assert.equal(warnings.length, 3);
  assert.ok(warnings.some((w) => w.severity === 'message'));
  assert.ok(warnings.some((w) => w.severity === 'external'));
  assert.ok(warnings.some((w) => w.severity === 'data'));
});

test('describeWorkflowFlow returns plain-language trigger, actions, and expected result', () => {
  const summary = describeWorkflowFlow({
    triggerType: 'task_created',
    nodes: [
      { id: '1', type: 'trigger', label: 'Task Created', description: '', configSummary: '', triggerType: 'task_created' },
      { id: '2', type: 'action', label: 'Notify', description: '', configSummary: '', actionKind: 'create_notification' },
      { id: '3', type: 'approval', label: 'Lead Check', description: '', configSummary: '', reviewerRole: 'Manager' },
      { id: '4', type: 'end', label: 'Done', description: '', configSummary: '' },
    ],
  });
  assert.match(summary.triggerText, /task is created/i);
  assert.equal(summary.actionSteps.length, 2);
  assert.match(summary.expectedResult, /approval|reviewer/i);
});

test('getAssignableInviteRoles enforces least-privilege hierarchy', () => {
  assert.deepEqual(getAssignableInviteRoles('Owner'), ['Admin', 'Manager', 'Member', 'Reviewer', 'Viewer']);
  assert.deepEqual(getAssignableInviteRoles('Admin'), ['Manager', 'Member', 'Reviewer', 'Viewer']);
  assert.deepEqual(getAssignableInviteRoles('Manager'), []);
  assert.deepEqual(getAssignableInviteRoles('Member'), []);
  assert.deepEqual(getAssignableInviteRoles('Reviewer'), []);
  assert.deepEqual(getAssignableInviteRoles('Viewer'), []);
});

test('UX screens preserve confirmations, guided flows, and empty-state shortcuts', () => {
  const wfDash = fs.readFileSync('src/pages/WorkflowsDashboardPage.tsx', 'utf8');
  assert.ok(wfDash.includes('Confirm before running'));
  assert.ok(wfDash.includes('GuidedAutomationModal'));
  assert.ok(wfDash.includes('Ready-Made Templates'));
  assert.ok(wfDash.includes('Delete "'));

  const modal = fs.readFileSync('src/components/GuidedAutomationModal.tsx', 'utf8');
  assert.ok(modal.includes('/api/workflows/generate-from-prompt'));
  assert.ok(modal.includes('Save &amp; Activate'));
  assert.ok(modal.includes('Expected result'));

  const dash = fs.readFileSync('src/pages/DashboardPage.tsx', 'utf8');
  for (const label of ['Projects', 'Tasks', 'Team Members', 'Automations', 'Meetings']) {
    assert.ok(dash.includes(label), `Missing shortcut ${label}`);
  }

  const wsPage = fs.readFileSync('src/pages/WorkspacesPage.tsx', 'utf8');
  assert.ok(wsPage.includes('Guided Workspace Setup'));

  const invPage = fs.readFileSync('src/pages/InvitationsPage.tsx', 'utf8');
  assert.ok(invPage.includes('Review Invitation'));
  assert.ok(invPage.includes('Confirm & Send Invitation'));
});

console.log(`Summary: ${passed}/${passed} UX regression checks passed.`);
