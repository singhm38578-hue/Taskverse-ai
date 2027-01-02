import assert from 'node:assert/strict';
import {
  approveMarketingCampaign,
  createMarketingCampaign,
  createSalesOrder,
  deleteCustomer,
  deleteMarketingCampaign,
  deleteSalesOrder,
  findOverdueFollowUps,
  generateBusinessReport,
  getBusinessAutomationState,
  purgeBusinessAutomationForTest,
  updateMarketingCampaign,
  updateSalesOrder,
  upsertCustomer,
} from '../server/businessAutomationStore';
import {
  deleteWorkflowRecord,
  emitWorkspaceWorkflowEvent,
  evaluateConditionGroup,
  executeWorkflowRun,
  saveWorkflowRecord,
  setWorkflowActiveState,
} from '../server/workflowEngine';
import { purgeWorkspaceSocialDataForTest, listWorkspaceSocialPosts } from '../server/socialMediaStore';
import { WORKFLOW_TEMPLATES } from '../src/data/workflowTemplates';

const WS_A = 'ws-biz-test-alpha';
const WS_B = 'ws-biz-test-beta';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

const createdWfIds: string[] = [];

(async () => {
  try {
    await test('Business contacts, follow-up drafts & overdue detection are workspace-isolated', () => {
      const yesterday = new Date(Date.now() - 86_400_000).toISOString();
      const contact = upsertCustomer({
        workspaceId: WS_A,
        name: 'Priya Sharma',
        email: 'priya@acme.test',
        company: 'Acme Co',
        stage: 'Lead',
        followUpDueAt: yesterday,
        followUpDraft: 'Checking in on your trial setup.',
      });
      assert.equal(contact.workspaceId, WS_A);
      assert.equal(findOverdueFollowUps(WS_A).length, 1);
      assert.equal(findOverdueFollowUps(WS_B).length, 0);
      assert.equal(getBusinessAutomationState(WS_B).contacts.length, 0);

      // Update same email updates existing contact instead of duplicating
      const updated = upsertCustomer({
        workspaceId: WS_A,
        name: 'Priya Sharma',
        email: 'priya@acme.test',
        stage: 'Qualified',
      });
      assert.equal(updated.id, contact.id);
      assert.equal(updated.stage, 'Qualified');
      assert.equal(getBusinessAutomationState(WS_A).contacts.length, 1);

      assert.equal(deleteCustomer(WS_B, contact.id), false);
    });

    await test('Sales orders track stage history and compute accurate business report totals', () => {
      const ord1 = createSalesOrder({
        workspaceId: WS_A,
        title: 'Annual Plan',
        customerName: 'Priya Sharma',
        amount: 1200,
        currency: 'USD',
        stage: 'Proposal',
        actorName: 'Owner',
      });
      const ord2 = createSalesOrder({
        workspaceId: WS_A,
        title: 'Onboarding Add-on',
        customerName: 'Priya Sharma',
        amount: 300,
        currency: 'USD',
        stage: 'Paid',
        actorName: 'Owner',
      });
      const moved = updateSalesOrder({
        workspaceId: WS_A,
        id: ord1.id,
        stage: 'Confirmed',
        actorName: 'Manager',
      });
      assert.equal(moved?.history.length, 2);
      assert.equal(updateSalesOrder({ workspaceId: WS_B, id: ord1.id, stage: 'Paid' }), null);

      const report = generateBusinessReport(WS_A);
      assert.equal(report.orders.total, 2);
      assert.equal(report.orders.pipelineAmount, 1500);
      assert.equal(report.orders.paidOrFulfilledAmount, 300);
      assert.equal(deleteSalesOrder(WS_B, ord2.id), false);
    });

    await test('Marketing campaign budget approval gate blocks unapproved spend/launch', () => {
      const cmp = createMarketingCampaign({
        workspaceId: WS_A,
        name: 'Q1 Launch Push',
        objective: 'Drive sign-ups',
        channels: ['LinkedIn', 'X'],
        budgetAmount: 500,
        currency: 'USD',
      });
      assert.equal(cmp.budgetApproved, false);
      assert.equal(cmp.status, 'Pending Approval');

      // Cannot launch without approval
      const blocked = updateMarketingCampaign({
        workspaceId: WS_A,
        id: cmp.id,
        status: 'Active',
      });
      assert.equal(blocked.ok, false);
      if (!blocked.ok) assert.equal(blocked.status, 409);

      // Manager/Admin/Owner approves budget & launches
      const approved = approveMarketingCampaign({
        workspaceId: WS_A,
        id: cmp.id,
        approverName: 'Owner User',
        launchNow: true,
      });
      assert.equal(approved?.budgetApproved, true);
      assert.equal(approved?.status, 'Active');

      // Changing budget resets approval gate
      const changed = updateMarketingCampaign({
        workspaceId: WS_A,
        id: cmp.id,
        budgetAmount: 900,
      });
      assert.equal(changed.ok, true);
      if (changed.ok) {
        assert.equal(changed.campaign.budgetApproved, false);
        assert.equal(changed.campaign.status, 'Pending Approval');
      }
      assert.equal(deleteMarketingCampaign(WS_B, cmp.id), false);
    });

    await test('New condition operators starts_with and not_contains evaluate accurately', () => {
      const res = evaluateConditionGroup(
        [
          { id: '1', field: 'title', operator: 'starts_with', value: 'ORD-' },
          { id: '2', field: 'notes', operator: 'not_contains', value: 'spam' },
        ],
        'AND',
        { title: 'ORD-2027-01', notes: 'Qualified enterprise deal' }
      );
      assert.equal(res.passed, true);

      const failRes = evaluateConditionGroup(
        [{ id: '3', field: 'notes', operator: 'not_contains', value: 'spam' }],
        'AND',
        { notes: 'Contains SPAM keyword' }
      );
      assert.equal(failRes.passed, false);
    });

    await test('Workflow engine executes cross-domain social draft, CRM, order, campaign & report actions safely', async () => {
      const saved = saveWorkflowRecord({
        workspaceId: WS_A,
        actorName: 'Owner User',
        name: 'Cross-Domain Upgrade Check',
        description: 'Connects social drafts, CRM, orders, campaigns, and reports',
        triggerType: 'manual',
        nodes: [
          { id: 'n1', type: 'trigger', label: 'Start', description: '', configSummary: 'manual', triggerType: 'manual' },
          {
            id: 'n2',
            type: 'action',
            label: 'Save Social Draft',
            description: 'Creates draft only',
            configSummary: 'create_social_draft',
            actionKind: 'create_social_draft',
            actionPayload: { title: 'Launch Update Post', description: 'Excited to share our launch update!' },
          },
          {
            id: 'n3',
            type: 'action',
            label: 'Save Contact',
            description: 'Creates CRM contact',
            configSummary: 'upsert_customer_record',
            actionKind: 'upsert_customer_record',
            actionPayload: { title: 'Rahul Verma', description: 'Follow up draft only' },
          },
          {
            id: 'n4',
            type: 'action',
            label: 'Create Order',
            description: 'Creates tracked order',
            configSummary: 'create_sales_order',
            actionKind: 'create_sales_order',
            actionPayload: { title: 'Starter Package', status: 'Draft' },
          },
          {
            id: 'n5',
            type: 'action',
            label: 'Draft Campaign',
            description: 'Creates unapproved campaign',
            configSummary: 'create_marketing_campaign',
            actionKind: 'create_marketing_campaign',
            actionPayload: { title: 'Spring Promo Campaign', description: 'Test objective' },
          },
          {
            id: 'n6',
            type: 'action',
            label: 'Generate Report',
            description: 'Live snapshot',
            configSummary: 'generate_business_report',
            actionKind: 'generate_business_report',
          },
          { id: 'n7', type: 'end', label: 'Done', description: '', configSummary: 'Logged' },
        ],
        edges: [
          { id: 'e1', from: 'n1', to: 'n2' },
          { id: 'e2', from: 'n2', to: 'n3' },
          { id: 'e3', from: 'n3', to: 'n4' },
          { id: 'e4', from: 'n4', to: 'n5' },
          { id: 'e5', from: 'n5', to: 'n6' },
          { id: 'e6', from: 'n6', to: 'n7' },
        ],
      });
      assert.ok(saved.id, 'Failed to save test workflow');
      createdWfIds.push(saved.id);

      const execOut = await executeWorkflowRun({
        workflowId: saved.id,
        workspaceId: WS_A,
        actorName: 'Owner User',
        actorRole: 'Owner',
        triggerEvent: 'manual',
        mode: 'demo_simulated',
        payload: { title: 'Launch Update Post', budgetAmount: 250, amount: 499, customerEmail: 'rahul@acme.test' },
        availableAgents: [],
      });
      assert.equal(execOut.ok, true);
      assert.equal(execOut.execution?.status, 'Completed');

      // Social post saved as draft/pending_approval (NOT published)
      const socialPosts = listWorkspaceSocialPosts(WS_A);
      assert.equal(socialPosts.length, 1);
      assert.equal(socialPosts[0].status, 'pending_approval');

      // Campaign created unapproved (cannot bypass approval)
      const cmps = getBusinessAutomationState(WS_A).campaigns;
      assert.ok(cmps.some((c) => c.name === 'Spring Promo Campaign' && c.budgetApproved === false));

      // Duplicate execution protection works for event emitter
      const act = setWorkflowActiveState(saved.id, WS_A, true);
      assert.equal(act.ok, true);
      const dupKey = `dup-check-overdue-${Date.now()}`;
      const ev1 = await emitWorkspaceWorkflowEvent({
        workspaceId: WS_A,
        eventType: 'task_overdue',
        idempotencyKey: dupKey,
        summary: 'Overdue check',
        payload: { title: 'Overdue item' },
        actorName: 'Owner User',
        actorRole: 'Owner',
        availableAgents: [],
      });
      assert.equal(ev1.event.duplicateSkipped, false);
      const ev2 = await emitWorkspaceWorkflowEvent({
        workspaceId: WS_A,
        eventType: 'task_overdue',
        idempotencyKey: dupKey,
        summary: 'Overdue check',
        payload: { title: 'Overdue item' },
        actorName: 'Owner User',
        actorRole: 'Owner',
        availableAgents: [],
      });
      assert.equal(ev2.event.duplicateSkipped, true);
    });

    await test('All new workflow templates build valid graphs cleanly', () => {
      const ids = ['tpl-social-draft-pipeline', 'tpl-sales-order-tracker', 'tpl-overdue-task-escalation'];
      for (const id of ids) {
        const tpl = WORKFLOW_TEMPLATES.find((t) => t.id === id);
        assert.ok(tpl, `Missing template ${id}`);
        const draft = tpl!.buildDraft(WS_A);
        assert.ok(draft.nodes.length >= 3);
        assert.ok(draft.edges.length >= 2);
      }
    });

    console.log(`\nALL ${passed} BUSINESS/MARKETING/WORKFLOW UPGRADE TESTS PASSED`);
  } finally {
    for (const id of createdWfIds) deleteWorkflowRecord(id, WS_A);
    purgeBusinessAutomationForTest(WS_A);
    purgeBusinessAutomationForTest(WS_B);
    purgeWorkspaceSocialDataForTest(WS_A);
    purgeWorkspaceSocialDataForTest(WS_B);
  }
})();
