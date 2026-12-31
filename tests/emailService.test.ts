import assert from 'node:assert/strict';
import {
  clearEmailRateLimitsForTest,
  escapeEmailHtml,
  getEmailServiceHealth,
  sendWorkspaceInvitationEmail,
} from '../server/emailService.ts';

async function runTests() {
  let passed = 0;
  const check = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  };

  const origResend = process.env.RESEND_API_KEY;
  const origSendgrid = process.env.SENDGRID_API_KEY;
  const origFrom = process.env.EMAIL_FROM;
  const origFetch = globalThis.fetch;

  try {
    await check('escapeEmailHtml neutralizes HTML injection characters', () => {
      assert.equal(
        escapeEmailHtml('<script>alert("x")</script> & \'y\''),
        '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;'
      );
    });

    await check('invalid recipient email returns 400 EMAIL_INVALID', async () => {
      const res = await sendWorkspaceInvitationEmail({
        toEmail: 'not-an-email',
        workspaceName: 'Alpha',
        role: 'Member',
        inviterName: 'Owner',
        appUrl: 'https://taskverse-ai-365799447579.asia-southeast1.run.app',
        userId: 'u1',
        workspaceId: 'ws-1',
      });
      assert.equal(res.sent, false);
      assert.equal(res.statusCode, 400);
      assert.equal(res.code, 'EMAIL_INVALID');
    });

    await check('unconfigured provider reports honest not_configured and 503 in_app_only', async () => {
      delete process.env.RESEND_API_KEY;
      delete process.env.SENDGRID_API_KEY;
      delete process.env.EMAIL_FROM;
      const health = getEmailServiceHealth();
      assert.equal(health.configured, false);
      assert.equal(health.connected, false);
      assert.equal(health.status, 'not_configured');

      const res = await sendWorkspaceInvitationEmail({
        toEmail: 'teammate@example.com',
        workspaceName: 'Alpha',
        role: 'Member',
        inviterName: 'Owner',
        appUrl: 'https://taskverse-ai-365799447579.asia-southeast1.run.app',
        userId: 'u1',
        workspaceId: 'ws-1',
      });
      assert.equal(res.sent, false);
      assert.equal(res.deliveryMode, 'in_app_only');
      assert.equal(res.statusCode, 503);
      assert.equal(res.code, 'EMAIL_NOT_CONFIGURED');
    });

    await check('Resend provider succeeds with mocked 200 response and escapes HTML', async () => {
      clearEmailRateLimitsForTest();
      process.env.RESEND_API_KEY = 're_test_dummy_value';
      process.env.EMAIL_FROM = 'TASKVERSE AI <noreply@example.com>';
      let capturedBody = '';
      globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
        capturedBody = String(init?.body || '');
        return new Response(JSON.stringify({ id: 'msg_123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch;

      const health = getEmailServiceHealth();
      assert.equal(health.configured, true);
      assert.equal(health.provider, 'resend');
      assert.equal(health.connected, false); // never claim connected without live verification

      const res = await sendWorkspaceInvitationEmail({
        toEmail: 'new@example.com',
        toName: '<b>Alex</b>',
        workspaceName: 'Alpha <Team>',
        role: 'Manager',
        inviterName: 'Owner',
        appUrl: 'https://taskverse-ai-365799447579.asia-southeast1.run.app',
        userId: 'u-resend',
        workspaceId: 'ws-1',
      });
      assert.equal(res.sent, true);
      assert.equal(res.deliveryMode, 'email');
      assert.equal(res.messageId, 'msg_123');
      assert.match(capturedBody, /&lt;b&gt;Alex&lt;\/b&gt;/);
      assert.match(capturedBody, /Alpha &lt;Team&gt;/);
    });

    await check('enforces 10 invitation emails per hour per user/workspace', async () => {
      clearEmailRateLimitsForTest();
      process.env.RESEND_API_KEY = 're_test_dummy_value';
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ id: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      for (let i = 0; i < 10; i += 1) {
        const ok = await sendWorkspaceInvitationEmail({
          toEmail: `u${i}@example.com`,
          workspaceName: 'Alpha',
          role: 'Member',
          inviterName: 'Owner',
          appUrl: 'https://taskverse-ai-365799447579.asia-southeast1.run.app',
          userId: 'u-limit',
          workspaceId: 'ws-limit',
        });
        assert.equal(ok.sent, true);
      }
      const blocked = await sendWorkspaceInvitationEmail({
        toEmail: 'overflow@example.com',
        workspaceName: 'Alpha',
        role: 'Member',
        inviterName: 'Owner',
        appUrl: 'https://taskverse-ai-365799447579.asia-southeast1.run.app',
        userId: 'u-limit',
        workspaceId: 'ws-limit',
      });
      assert.equal(blocked.sent, false);
      assert.equal(blocked.statusCode, 429);
      assert.equal(blocked.code, 'RATE_LIMITED');
    });
  } finally {
    if (origResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = origResend;
    if (origSendgrid === undefined) delete process.env.SENDGRID_API_KEY;
    else process.env.SENDGRID_API_KEY = origSendgrid;
    if (origFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = origFrom;
    globalThis.fetch = origFetch;
  }

  console.log(`\nSummary: ${passed}/${passed} passed.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
