import crypto from 'crypto';

export type EmailProviderKind = 'resend' | 'sendgrid' | 'none';

export interface EmailHealthStatus {
  configured: boolean;
  connected: boolean;
  provider: EmailProviderKind;
  fromConfigured: boolean;
  status: 'not_configured' | 'configured_unverified';
}

export interface SendInvitationEmailInput {
  toEmail: string;
  toName?: string;
  workspaceName: string;
  role: 'Admin' | 'Manager' | 'Member';
  inviterName: string;
  appUrl: string;
  userId: string;
  workspaceId: string;
}

export interface SendEmailResult {
  sent: boolean;
  deliveryMode: 'email' | 'in_app_only';
  provider: EmailProviderKind;
  messageId?: string;
  code?: 'EMAIL_NOT_CONFIGURED' | 'EMAIL_INVALID' | 'RATE_LIMITED' | 'PROVIDER_ERROR';
  error?: string;
  statusCode: number;
}

const EMAIL_RE = /^[^\s@<>]{1,64}@[^\s@<>]{1,180}\.[^\s@<>]{2,32}$/;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const MAX_EMAILS_PER_HOUR = 10;
const MAX_RATE_BUCKETS = 5_000;

const inviteEmailBuckets = new Map<string, number[]>();

export function escapeEmailHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeAppUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.origin}/#/auth`;
    }
  } catch {
    // ignore invalid URL
  }
  return 'https://taskverse-ai-365799447579.asia-southeast1.run.app/#/auth';
}

function detectProvider(): { provider: EmailProviderKind; apiKey: string; fromAddress: string } {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const sendgridKey = (process.env.SENDGRID_API_KEY || '').trim();
  const fromAddress = (process.env.EMAIL_FROM || process.env.SMTP_FROM || '').trim();
  if (resendKey) {
    return { provider: 'resend', apiKey: resendKey, fromAddress: fromAddress || 'TASKVERSE AI <onboarding@resend.dev>' };
  }
  if (sendgridKey) {
    return { provider: 'sendgrid', apiKey: sendgridKey, fromAddress };
  }
  return { provider: 'none', apiKey: '', fromAddress };
}

export function getEmailServiceHealth(): EmailHealthStatus {
  const { provider, fromAddress } = detectProvider();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const configured = provider !== 'none' || Boolean(smtpHost);
  // Never report connected: true without a live provider delivery verification.
  return {
    configured,
    connected: false,
    provider,
    fromConfigured: Boolean(fromAddress),
    status: configured ? 'configured_unverified' : 'not_configured',
  };
}

function checkRateLimit(userId: string, workspaceId: string): boolean {
  const now = Date.now();
  const bucketKey = crypto
    .createHash('sha256')
    .update(`${workspaceId}:${userId}`)
    .digest('hex')
    .slice(0, 24);
  const recent = (inviteEmailBuckets.get(bucketKey) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= MAX_EMAILS_PER_HOUR) {
    inviteEmailBuckets.set(bucketKey, recent);
    return false;
  }
  if (!inviteEmailBuckets.has(bucketKey) && inviteEmailBuckets.size >= MAX_RATE_BUCKETS) {
    for (const [k, list] of inviteEmailBuckets) {
      const alive = list.filter((t) => now - t < RATE_WINDOW_MS);
      if (alive.length === 0) inviteEmailBuckets.delete(k);
      else inviteEmailBuckets.set(k, alive);
    }
    if (inviteEmailBuckets.size >= MAX_RATE_BUCKETS) {
      const oldest = inviteEmailBuckets.keys().next().value;
      if (oldest !== undefined) inviteEmailBuckets.delete(oldest);
    }
  }
  recent.push(now);
  inviteEmailBuckets.set(bucketKey, recent);
  return true;
}

export function clearEmailRateLimitsForTest(): void {
  inviteEmailBuckets.clear();
}

export async function sendWorkspaceInvitationEmail(
  input: SendInvitationEmailInput
): Promise<SendEmailResult> {
  const toEmail = String(input.toEmail || '').trim().toLowerCase();
  if (!EMAIL_RE.test(toEmail) || toEmail.length > 160) {
    return {
      sent: false,
      deliveryMode: 'in_app_only',
      provider: 'none',
      code: 'EMAIL_INVALID',
      error: 'Enter a valid recipient email address.',
      statusCode: 400,
    };
  }

  const { provider, apiKey, fromAddress } = detectProvider();
  if (provider === 'none' || !apiKey || (provider === 'sendgrid' && !fromAddress)) {
    return {
      sent: false,
      deliveryMode: 'in_app_only',
      provider: 'none',
      code: 'EMAIL_NOT_CONFIGURED',
      error:
        'Transactional email provider is not configured (set RESEND_API_KEY, or SENDGRID_API_KEY + EMAIL_FROM). Invitation remains available in-app.',
      statusCode: 503,
    };
  }

  if (!checkRateLimit(input.userId, input.workspaceId)) {
    return {
      sent: false,
      deliveryMode: 'in_app_only',
      provider,
      code: 'RATE_LIMITED',
      error: 'Invitation email limit reached (10 per hour per workspace). Try again later.',
      statusCode: 429,
    };
  }

  const safeName = escapeEmailHtml((input.toName || toEmail.split('@')[0]).slice(0, 80));
  const safeWorkspace = escapeEmailHtml(input.workspaceName.slice(0, 100));
  const safeInviter = escapeEmailHtml(input.inviterName.slice(0, 80));
  const safeRole = escapeEmailHtml(input.role);
  const joinUrl = sanitizeSafeAppUrl(input.appUrl);

  const subject = `You're invited to ${input.workspaceName.slice(0, 80)} on TASKVERSE AI`;
  const textBody = [
    `Hi ${input.toName || toEmail.split('@')[0]},`,
    '',
    `${input.inviterName} invited you to join the "${input.workspaceName}" workspace on TASKVERSE AI as ${input.role}.`,
    '',
    `Sign in with ${toEmail} and verify your email to accept:`,
    joinUrl,
  ].join('\n');

  const htmlBody = [
    `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">`,
    `<h2 style="margin:0 0 12px;color:#0f172a;">Workspace Invitation</h2>`,
    `<p style="color:#334155;font-size:14px;line-height:1.5;">Hi ${safeName},</p>`,
    `<p style="color:#334155;font-size:14px;line-height:1.5;"><strong>${safeInviter}</strong> invited you to join <strong>${safeWorkspace}</strong> on TASKVERSE AI with the role <strong>${safeRole}</strong>.</p>`,
    `<p style="margin:24px 0;"><a href="${escapeEmailHtml(joinUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px;">Accept Invitation</a></p>`,
    `<p style="color:#64748b;font-size:12px;">Sign in using the same email address and verify it to activate your workspace access.</p>`,
    `</div>`,
  ].join('');

  try {
    if (provider === 'resend') {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [toEmail],
          subject,
          text: textBody,
          html: htmlBody,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!resp.ok) {
        return {
          sent: false,
          deliveryMode: 'in_app_only',
          provider,
          code: 'PROVIDER_ERROR',
          error: `Resend rejected delivery (HTTP ${resp.status}). Verify sender domain and API key.`,
          statusCode: 502,
        };
      }
      const data = (await resp.json().catch(() => ({}))) as { id?: string };
      return {
        sent: true,
        deliveryMode: 'email',
        provider,
        messageId: typeof data.id === 'string' ? data.id : undefined,
        statusCode: 200,
      };
    }

    const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: toEmail, name: (input.toName || '').slice(0, 80) || undefined }] }],
        from: { email: fromAddress },
        subject,
        content: [
          { type: 'text/plain', value: textBody },
          { type: 'text/html', value: htmlBody },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) {
      return {
        sent: false,
        deliveryMode: 'in_app_only',
        provider,
        code: 'PROVIDER_ERROR',
        error: `SendGrid rejected delivery (HTTP ${resp.status}). Verify sender identity and API key.`,
        statusCode: 502,
      };
    }
    return {
      sent: true,
      deliveryMode: 'email',
      provider,
      messageId: resp.headers.get('x-message-id') || undefined,
      statusCode: 200,
    };
  } catch {
    return {
      sent: false,
      deliveryMode: 'in_app_only',
      provider,
      code: 'PROVIDER_ERROR',
      error: 'Email provider request timed out or could not be reached.',
      statusCode: 502,
    };
  }
}
