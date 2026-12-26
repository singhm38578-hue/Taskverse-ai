export type AppLanguage = 'en' | 'en-IN' | 'hi';
export type AppCurrency = 'INR' | 'USD' | 'EUR' | 'GBP' | 'SGD' | 'AED';

export const LANGUAGE_OPTIONS: { code: AppLanguage; label: string; nativeLabel: string }[] = [
  { code: 'en-IN', label: 'Indian English', nativeLabel: 'English (India)' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'en', label: 'Global English', nativeLabel: 'English (Global)' },
];

export const TIMEZONE_OPTIONS: { value: string; label: string }[] = [
  { value: 'Asia/Kolkata', label: 'IST · Asia/Kolkata (UTC+5:30)' },
  { value: 'UTC', label: 'UTC · Coordinated Universal Time' },
  { value: 'Asia/Singapore', label: 'SGT · Asia/Singapore (UTC+8)' },
  { value: 'Asia/Dubai', label: 'GST · Asia/Dubai (UTC+4)' },
  { value: 'Europe/London', label: 'GMT/BST · Europe/London' },
  { value: 'Europe/Berlin', label: 'CET · Europe/Berlin' },
  { value: 'America/New_York', label: 'ET · America/New_York' },
  { value: 'America/Los_Angeles', label: 'PT · America/Los_Angeles' },
  { value: 'Australia/Sydney', label: 'AET · Australia/Sydney' },
];

export const CURRENCY_OPTIONS: { code: AppCurrency; symbol: string; label: string }[] = [
  { code: 'INR', symbol: '₹', label: 'INR — Indian Rupee (₹)' },
  { code: 'USD', symbol: '$', label: 'USD — US Dollar ($)' },
  { code: 'EUR', symbol: '€', label: 'EUR — Euro (€)' },
  { code: 'GBP', symbol: '£', label: 'GBP — British Pound (£)' },
  { code: 'SGD', symbol: 'S$', label: 'SGD — Singapore Dollar (S$)' },
  { code: 'AED', symbol: 'د.إ', label: 'AED — UAE Dirham' },
];

export const COUNTRY_PHONE_OPTIONS: { country: string; dialCode: string; timezone: string }[] = [
  { country: 'India', dialCode: '+91', timezone: 'Asia/Kolkata' },
  { country: 'United States', dialCode: '+1', timezone: 'America/New_York' },
  { country: 'United Kingdom', dialCode: '+44', timezone: 'Europe/London' },
  { country: 'Singapore', dialCode: '+65', timezone: 'Asia/Singapore' },
  { country: 'UAE', dialCode: '+971', timezone: 'Asia/Dubai' },
  { country: 'Australia', dialCode: '+61', timezone: 'Australia/Sydney' },
  { country: 'Germany', dialCode: '+49', timezone: 'Europe/Berlin' },
  { country: 'Canada', dialCode: '+1', timezone: 'America/New_York' },
  { country: 'Japan', dialCode: '+81', timezone: 'Asia/Singapore' },
];

export const HUB_COPY: Record<
  AppLanguage,
  {
    pageTitle: string;
    pageSubtitle: string;
    tabOverview: string;
    tabDiscussions: string;
    tabTeam: string;
    tabFiles: string;
    tabActivity: string;
    createProject: string;
    assignTask: string;
    inviteMember: string;
    sendMessage: string;
    uploadFile: string;
    markAllRead: string;
    noMessages: string;
    noFiles: string;
    noNotifications: string;
    inAppOnlyNote: string;
    sampleBudgetLabel: string;
  }
> = {
  'en-IN': {
    pageTitle: 'Global Collaboration Hub',
    pageSubtitle: 'Built India-first and ready for global teams. Collaborate with humans and AI agents across time zones, projects, and roles.',
    tabOverview: 'Projects & Tasks',
    tabDiscussions: 'Discussions',
    tabTeam: 'Team & Roles',
    tabFiles: 'Shared Files',
    tabActivity: 'Notifications & Activity',
    createProject: 'Create Project',
    assignTask: 'Assign Task',
    inviteMember: 'Invite Member',
    sendMessage: 'Send Message',
    uploadFile: 'Share File',
    markAllRead: 'Mark all read',
    noMessages: 'No messages in this channel yet. Start a real team or project discussion below.',
    noFiles: 'No shared files uploaded yet. Supported: PDF, TXT, MD, CSV, JSON, PNG, JPG, WebP (max 1 MB).',
    noNotifications: 'You are all caught up. Assignments, @mentions, invitations, and approvals appear here.',
    inAppOnlyNote: 'In-app invitation queue only — no outbound email provider is configured, so no email is sent.',
    sampleBudgetLabel: 'Reference format',
  },
  en: {
    pageTitle: 'Global Collaboration Hub',
    pageSubtitle: 'Collaborate with human teammates and AI agents across countries, time zones, projects, and role-based permissions.',
    tabOverview: 'Projects & Tasks',
    tabDiscussions: 'Discussions',
    tabTeam: 'Team & Roles',
    tabFiles: 'Shared Files',
    tabActivity: 'Notifications & Activity',
    createProject: 'Create Project',
    assignTask: 'Assign Task',
    inviteMember: 'Invite Member',
    sendMessage: 'Send Message',
    uploadFile: 'Share File',
    markAllRead: 'Mark all read',
    noMessages: 'No messages in this channel yet. Start a team or project discussion below.',
    noFiles: 'No shared files uploaded yet. Supported: PDF, TXT, MD, CSV, JSON, PNG, JPG, WebP (max 1 MB).',
    noNotifications: 'No unread notifications. Assignments, @mentions, invitations, and approvals appear here.',
    inAppOnlyNote: 'In-app invitation queue only — no outbound email provider is configured, so no email is sent.',
    sampleBudgetLabel: 'Reference format',
  },
  hi: {
    pageTitle: 'ग्लोबल कोलैबोरेशन हब',
    pageSubtitle: 'भारत-प्रथम और वैश्विक टीमों के लिए तैयार। अलग-अलग समय क्षेत्र, प्रोजेक्ट और भूमिकाओं में इंसानों और AI एजेंटों के साथ मिलकर काम करें।',
    tabOverview: 'प्रोजेक्ट और कार्य',
    tabDiscussions: 'चर्चा और चैट',
    tabTeam: 'टीम और भूमिकाएँ',
    tabFiles: 'साझा फ़ाइलें',
    tabActivity: 'सूचनाएँ और गतिविधि',
    createProject: 'प्रोजेक्ट बनाएँ',
    assignTask: 'कार्य सौंपें',
    inviteMember: 'सदस्य आमंत्रित करें',
    sendMessage: 'संदेश भेजें',
    uploadFile: 'फ़ाइल साझा करें',
    markAllRead: 'सभी पठित करें',
    noMessages: 'इस चैनल में अभी कोई संदेश नहीं है। नीचे अपनी टीम या प्रोजेक्ट चर्चा शुरू करें।',
    noFiles: 'अभी कोई साझा फ़ाइल अपलोड नहीं हुई है। समर्थित: PDF, TXT, MD, CSV, JSON, PNG, JPG, WebP (अधिकतम 1 MB)।',
    noNotifications: 'कोई नई सूचना नहीं है। कार्य असाइनमेंट, @मेंशन, आमंत्रण और अनुमोदन यहाँ दिखेंगे।',
    inAppOnlyNote: 'केवल इन-ऐप आमंत्रण कतार — कोई आउटबाउंड ईमेल सेवा जुड़ी नहीं है, इसलिए ईमेल नहीं भेजा गया।',
    sampleBudgetLabel: 'मुद्रा प्रारूप',
  },
};

export function formatZonedDateTime(iso: string, language: AppLanguage, timezone: string): string {
  try {
    const locale = language === 'hi' ? 'hi-IN' : language === 'en-IN' ? 'en-IN' : 'en-US';
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatCurrencyAmount(amount: number, currency: AppCurrency, language: AppLanguage): string {
  try {
    const locale = currency === 'INR' || language === 'en-IN' ? 'en-IN' : language === 'hi' ? 'hi-IN' : 'en-US';
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}
