export type SocialPlatformId =
  | 'instagram'
  | 'facebook_pages'
  | 'youtube'
  | 'linkedin'
  | 'pinterest'
  | 'x';

export type SocialUrlDetectionResult =
  | {
      status: 'supported';
      platform: SocialPlatformId;
      platformName: string;
      handle: string;
      accountType: string;
      canonicalUrl: string;
      ownershipVerified: false;
      verificationNote: string;
    }
  | {
      status: 'unsupported';
      detectedName: string;
      canonicalUrl: string;
      reason: string;
      ownershipVerified: false;
    }
  | {
      status: 'invalid';
      reason: string;
      ownershipVerified: false;
    };

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatformId, string> = {
  instagram: 'Instagram Business',
  facebook_pages: 'Facebook Pages',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  pinterest: 'Pinterest',
  x: 'X (Twitter)',
};

export const SOCIAL_MANUAL_COMPOSE_URLS: Record<SocialPlatformId, { label: string; url: string; note: string }> = {
  instagram: {
    label: 'Open Instagram Web',
    url: 'https://www.instagram.com/',
    note: 'Instagram Graph API requires a public HTTPS image/video URL on a Business or Creator account linked to a Facebook Page. You can copy the caption and upload media directly on Instagram.',
  },
  facebook_pages: {
    label: 'Open Facebook Pages',
    url: 'https://www.facebook.com/pages/',
    note: 'Copy this draft and post directly on your Facebook Page if the Page is not yet connected via Meta OAuth.',
  },
  youtube: {
    label: 'Open YouTube Studio',
    url: 'https://studio.youtube.com/',
    note: 'YouTube direct video publishing requires a resumable video file upload. Copy the SEO title, description, and tags here and upload your video in YouTube Studio.',
  },
  linkedin: {
    label: 'Open LinkedIn Feed',
    url: 'https://www.linkedin.com/feed/',
    note: 'Copy this post and publish directly on LinkedIn (personal profile or Company Page) while OAuth is not connected.',
  },
  pinterest: {
    label: 'Open Pinterest Pin Builder',
    url: 'https://www.pinterest.com/pin-creation-tool/',
    note: 'Pinterest API requires a target Board ID and public HTTPS image URL. You can copy the title and description and create the Pin directly.',
  },
  x: {
    label: 'Open X Composer',
    url: 'https://x.com/compose/post',
    note: 'Copy your post (280-char limit on standard tier) or open X Composer directly.',
  },
};

export const SOCIAL_PERMISSION_SUMMARIES: Record<SocialPlatformId, { scope: string; plainLabel: string }[]> = {
  instagram: [
    { scope: 'instagram_basic', plainLabel: 'Read basic Instagram Business profile info' },
    { scope: 'instagram_content_publish', plainLabel: 'Publish approved image/video posts' },
    { scope: 'instagram_manage_insights', plainLabel: 'Read real account & post analytics' },
    { scope: 'pages_show_list', plainLabel: 'Find the Facebook Page linked to your Instagram' },
    { scope: 'pages_read_engagement', plainLabel: 'Read Page engagement metadata' },
  ],
  facebook_pages: [
    { scope: 'pages_show_list', plainLabel: 'List Facebook Pages you manage' },
    { scope: 'pages_read_engagement', plainLabel: 'Read Page profile and engagement stats' },
    { scope: 'pages_manage_posts', plainLabel: 'Publish approved posts to your Facebook Page' },
    { scope: 'read_insights', plainLabel: 'Read verified Facebook Page insights' },
  ],
  youtube: [
    { scope: 'https://www.googleapis.com/auth/youtube.readonly', plainLabel: 'Read your YouTube channel info & video counts' },
    { scope: 'https://www.googleapis.com/auth/youtube.upload', plainLabel: 'Upload permission (reserved for resumable video uploads)' },
    { scope: 'https://www.googleapis.com/auth/yt-analytics.readonly', plainLabel: 'Read official YouTube channel analytics' },
  ],
  linkedin: [
    { scope: 'openid', plainLabel: 'Confirm your LinkedIn identity' },
    { scope: 'profile', plainLabel: 'Read your name and profile picture' },
    { scope: 'email', plainLabel: 'Display your account email label' },
    { scope: 'w_member_social', plainLabel: 'Publish approved posts on your LinkedIn feed' },
  ],
  pinterest: [
    { scope: 'user_accounts:read', plainLabel: 'Read your Pinterest profile identity' },
    { scope: 'boards:read', plainLabel: 'List your Pinterest boards for Pin placement' },
    { scope: 'pins:read', plainLabel: 'Read Pin counts and metadata' },
    { scope: 'pins:write', plainLabel: 'Create approved Pins with public HTTPS images' },
  ],
  x: [
    { scope: 'tweet.read', plainLabel: 'Read your X posts and status' },
    { scope: 'tweet.write', plainLabel: 'Publish approved posts up to 280 characters' },
    { scope: 'users.read', plainLabel: 'Read your X username and profile avatar' },
    { scope: 'offline.access', plainLabel: 'Refresh authorization safely without asking again' },
  ],
};

export const COMMON_TIMEZONES: string[] = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const UNSUPPORTED_HOSTS: { domain: string; name: string; reason: string }[] = [
  {
    domain: 'tiktok.com',
    name: 'TikTok',
    reason: 'TikTok publishing requires TikTok Content Posting API review and video file uploads, which are not enabled in this workspace yet.',
  },
  {
    domain: 'threads.net',
    name: 'Threads',
    reason: 'Threads API publishing is not yet connected in this workspace.',
  },
  {
    domain: 'snapchat.com',
    name: 'Snapchat',
    reason: 'Snapchat does not offer a general public posting API for personal/business profiles.',
  },
  {
    domain: 'reddit.com',
    name: 'Reddit',
    reason: 'Reddit automated posting is not currently supported in TASKVERSE AI.',
  },
  {
    domain: 't.me',
    name: 'Telegram',
    reason: 'Telegram uses bot tokens rather than standard OAuth profile authorization and is not enabled here.',
  },
  {
    domain: 'whatsapp.com',
    name: 'WhatsApp',
    reason: 'WhatsApp requires Meta Business Cloud API verification and is not enabled here.',
  },
];

function isHostMatch(hostname: string, baseDomain: string): boolean {
  return hostname === baseDomain || hostname.endsWith(`.${baseDomain}`);
}

function isBlockedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost') ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
    (h.includes(':') && (h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')))
  ) {
    return true;
  }
  return false;
}

function sanitizeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg).replace(/[<>"'`\s]/g, '').slice(0, 80);
  } catch {
    return seg.replace(/[<>"'`\s]/g, '').slice(0, 80);
  }
}

const VERIFICATION_NOTE =
  'Identified from the public URL only. This does NOT prove ownership or grant posting access until you complete official OAuth 2.0 authorization.';

/**
 * Safely parses a pasted public social profile/page/channel URL without making any network requests.
 * Rejects non-http(s) schemes, credentials, local/private hosts, and unknown domains.
 */
export function parseSocialProfileUrl(rawInput: string): SocialUrlDetectionResult {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { status: 'invalid', reason: 'Paste a public profile, page, or channel URL.', ownershipVerified: false };
  }
  if (trimmed.length > 500) {
    return { status: 'invalid', reason: 'URL is too long. Please paste a clean profile URL.', ownershipVerified: false };
  }

  // Allow users to paste "instagram.com/handle" without scheme, while rejecting explicit non-http schemes like javascript:
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasExplicitScheme && !/^https?:\/\//i.test(trimmed)) {
    return {
      status: 'invalid',
      reason: 'Only public http:// or https:// profile URLs are allowed.',
      ownershipVerified: false,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(hasExplicitScheme ? trimmed : `https://${trimmed}`);
  } catch {
    return {
      status: 'invalid',
      reason: 'That does not look like a valid URL. Example: https://instagram.com/yourhandle',
      ownershipVerified: false,
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { status: 'invalid', reason: 'Only public http:// or https:// URLs are allowed.', ownershipVerified: false };
  }
  if (parsed.username || parsed.password) {
    return { status: 'invalid', reason: 'Never paste URLs containing usernames or passwords.', ownershipVerified: false };
  }

  const host = parsed.hostname.toLowerCase();
  if (isBlockedHost(host) || !host.includes('.')) {
    return {
      status: 'invalid',
      reason: 'Please enter a valid public social media profile URL.',
      ownershipVerified: false,
    };
  }

  const segments = parsed.pathname.split('/').filter(Boolean).map(sanitizeSegment).filter(Boolean);
  const canonicalUrl = `https://${host}${parsed.pathname.replace(/\/+$/, '') || '/'}`;

  // Instagram
  if (isHostMatch(host, 'instagram.com')) {
    const reserved = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'direct', 'tv']);
    const first = segments[0] && !reserved.has(segments[0].toLowerCase()) ? segments[0].replace(/^@/, '') : '';
    return {
      status: 'supported',
      platform: 'instagram',
      platformName: SOCIAL_PLATFORM_LABELS.instagram,
      handle: first ? `@${first}` : 'Instagram Business Account',
      accountType: 'Business / Creator Account (linked to Facebook Page)',
      canonicalUrl: first ? `https://www.instagram.com/${first}/` : 'https://www.instagram.com/',
      ownershipVerified: false,
      verificationNote: VERIFICATION_NOTE,
    };
  }

  // Facebook Pages
  if (isHostMatch(host, 'facebook.com') || isHostMatch(host, 'fb.com')) {
    const pageIdParam = parsed.searchParams.get('id');
    const first = segments[0] || '';
    let handle = 'Facebook Page';
    if (first.toLowerCase() === 'profile.php' && pageIdParam && /^\d+$/.test(pageIdParam)) {
      handle = `page:${pageIdParam}`;
    } else if (first.toLowerCase() === 'pages' && segments[1]) {
      handle = segments[1];
    } else if (first && !new Set(['share', 'watch', 'events', 'groups', 'login', 'dialog']).has(first.toLowerCase())) {
      handle = first;
    }
    return {
      status: 'supported',
      platform: 'facebook_pages',
      platformName: SOCIAL_PLATFORM_LABELS.facebook_pages,
      handle,
      accountType: 'Facebook Page',
      canonicalUrl,
      ownershipVerified: false,
      verificationNote: VERIFICATION_NOTE,
    };
  }

  // YouTube
  if (isHostMatch(host, 'youtube.com') || isHostMatch(host, 'youtu.be')) {
    let handle = 'YouTube Channel';
    if (segments[0]?.startsWith('@')) {
      handle = segments[0];
    } else if (['channel', 'c', 'user'].includes((segments[0] || '').toLowerCase()) && segments[1]) {
      handle = segments[1];
    } else if (segments[0] && isHostMatch(host, 'youtube.com') && !['watch', 'shorts', 'feed', 'results'].includes(segments[0].toLowerCase())) {
      handle = `@${segments[0].replace(/^@/, '')}`;
    }
    return {
      status: 'supported',
      platform: 'youtube',
      platformName: SOCIAL_PLATFORM_LABELS.youtube,
      handle,
      accountType: 'YouTube Channel (metadata & analytics; manual video upload)',
      canonicalUrl,
      ownershipVerified: false,
      verificationNote: VERIFICATION_NOTE,
    };
  }

  // LinkedIn
  if (isHostMatch(host, 'linkedin.com')) {
    const section = (segments[0] || '').toLowerCase();
    let handle = 'LinkedIn Profile';
    let accountType = 'Personal Profile (direct posting via OAuth)';
    if (section === 'company' && segments[1]) {
      handle = segments[1];
      accountType = 'Company Page (requires LinkedIn Marketing Developer Platform approval)';
    } else if (section === 'in' && segments[1]) {
      handle = `in/${segments[1]}`;
    } else if (segments[0]) {
      handle = segments[0];
    }
    return {
      status: 'supported',
      platform: 'linkedin',
      platformName: SOCIAL_PLATFORM_LABELS.linkedin,
      handle,
      accountType,
      canonicalUrl,
      ownershipVerified: false,
      verificationNote: VERIFICATION_NOTE,
    };
  }

  // Pinterest (supports regional subdomains like in.pinterest.com, uk.pinterest.com)
  if (isHostMatch(host, 'pinterest.com') || isHostMatch(host, 'pin.it')) {
    const reserved = new Set(['pin', 'ideas', 'today', 'search', 'settings', 'business']);
    const first = segments[0] && !reserved.has(segments[0].toLowerCase()) ? segments[0].replace(/^@/, '') : '';
    return {
      status: 'supported',
      platform: 'pinterest',
      platformName: SOCIAL_PLATFORM_LABELS.pinterest,
      handle: first ? `@${first}` : 'Pinterest Account',
      accountType: 'Pinterest Profile & Boards',
      canonicalUrl: first && isHostMatch(host, 'pinterest.com') ? `https://www.pinterest.com/${first}/` : canonicalUrl,
      ownershipVerified: false,
      verificationNote: VERIFICATION_NOTE,
    };
  }

  // X / Twitter
  if (isHostMatch(host, 'x.com') || isHostMatch(host, 'twitter.com')) {
    const reserved = new Set(['home', 'explore', 'search', 'messages', 'notifications', 'settings', 'i', 'compose', 'intent']);
    const first = segments[0] && !reserved.has(segments[0].toLowerCase()) ? segments[0].replace(/^@/, '') : '';
    return {
      status: 'supported',
      platform: 'x',
      platformName: SOCIAL_PLATFORM_LABELS.x,
      handle: first ? `@${first}` : 'X Account',
      accountType: 'X (Twitter) Account',
      canonicalUrl: first ? `https://x.com/${first}` : 'https://x.com/',
      ownershipVerified: false,
      verificationNote: VERIFICATION_NOTE,
    };
  }

  // Known unsupported platforms
  for (const item of UNSUPPORTED_HOSTS) {
    if (isHostMatch(host, item.domain)) {
      return {
        status: 'unsupported',
        detectedName: item.name,
        canonicalUrl,
        reason: item.reason,
        ownershipVerified: false,
      };
    }
  }

  return {
    status: 'unsupported',
    detectedName: host,
    canonicalUrl,
    reason: 'This domain is not one of the 6 officially supported platforms (Instagram, Facebook Pages, YouTube, LinkedIn, Pinterest, X).',
    ownershipVerified: false,
  };
}

/**
 * Formats a social post into clean plain text suitable for copying or manual publishing fallback.
 */
export function formatPostExportText(input: {
  title?: string;
  content: string;
  hashtags?: string[];
  mediaUrl?: string;
}): string {
  const parts: string[] = [];
  if (input.title?.trim()) parts.push(input.title.trim());
  parts.push(input.content.trim());
  if (input.hashtags && input.hashtags.length > 0) {
    parts.push(input.hashtags.map((h) => `#${h.replace(/^#*/, '')}`).join(' '));
  }
  if (input.mediaUrl?.trim()) {
    parts.push(`Media: ${input.mediaUrl.trim()}`);
  }
  return parts.filter(Boolean).join('\n\n');
}

/**
 * Converts a local date ("YYYY-MM-DD") and time ("HH:mm") interpreted in an explicit IANA timezone
 * into a UTC ISO-8601 string. Falls back to local parsing if timezone is invalid.
 */
export function zonedDateTimeToIso(dateStr: string, timeStr: string, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const naiveUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0);

  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = Object.fromEntries(dtf.formatToParts(new Date(naiveUtcMs)).map((p) => [p.type, p.value]));
    const tzYear = Number(parts.year);
    const tzMonth = Number(parts.month);
    const tzDay = Number(parts.day);
    const tzHour = Number(parts.hour === '24' ? '0' : parts.hour);
    const tzMinute = Number(parts.minute);
    const tzSecond = Number(parts.second);
    const tzAsUtcMs = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMinute, tzSecond);
    const offsetMs = tzAsUtcMs - naiveUtcMs;
    return new Date(naiveUtcMs - offsetMs).toISOString();
  } catch {
    const fallback = new Date(`${dateStr}T${timeStr}:00`);
    return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
  }
}

export function formatScheduledInTimezone(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
