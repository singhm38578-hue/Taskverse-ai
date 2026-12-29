import { Project } from '../types';

export type AITeamCategory =
  | 'Marketing'
  | 'Growth'
  | 'Social Media'
  | 'Content'
  | 'Research'
  | 'Support'
  | 'Sales'
  | 'Engineering'
  | 'Productivity'
  | 'Personal Assistant';

export interface AITeamRoleBlueprint {
  id: string;
  name: string;
  role: string;
  department: string;
  description: string;
  instructions: string;
  capabilities: string[];
  tools: string[];
  permissions: string[];
  dailyTaskLimit: number;
  monthlyCreditCap: number;
  isDefaultLeader?: boolean;
}

export interface AITeamTemplate {
  id: string;
  name: string;
  category: AITeamCategory;
  purpose: string;
  defaultGoal: string;
  iconKey:
    | 'megaphone'
    | 'trending'
    | 'share'
    | 'pen'
    | 'search'
    | 'headphones'
    | 'briefcase'
    | 'code'
    | 'zap'
    | 'sparkles';
  roles: AITeamRoleBlueprint[];
}

export interface AITeamMemberMeta {
  agentId: string;
  agentName: string;
  assignedRole: string;
  isLeader: boolean;
}

export interface AITeamRecord {
  id: string;
  workspaceId: string;
  name: string;
  goal: string;
  category: AITeamCategory;
  templateId?: string;
  leaderAgentId: string;
  leaderName: string;
  members: AITeamMemberMeta[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  persistence: 'firestore_cloud' | 'local_workspace';
  status?: Project['status'];
  archived?: boolean;
}

const TEAM_NOTES_PREFIX = 'TASKVERSE_AI_TEAM:';

export function normalizeTeamMembers(
  members: AITeamMemberMeta[],
  preferredLeaderId?: string
): { members: AITeamMemberMeta[]; leaderAgentId: string; leaderName: string } {
  const seen = new Set<string>();
  const deduped: AITeamMemberMeta[] = [];
  for (const m of members) {
    if (!m.agentId || seen.has(m.agentId)) continue;
    seen.add(m.agentId);
    deduped.push({
      agentId: m.agentId,
      agentName: (m.agentName || 'AI Agent').trim().slice(0, 60),
      assignedRole: (m.assignedRole || 'Specialist Agent').trim().slice(0, 60),
      isLeader: Boolean(m.isLeader),
    });
    if (deduped.length >= 12) break;
  }

  const chosenLeader =
    (preferredLeaderId && deduped.find((m) => m.agentId === preferredLeaderId)) ||
    deduped.find((m) => m.isLeader) ||
    deduped[0];

  const normalized = deduped.map((m) => ({
    ...m,
    isLeader: Boolean(chosenLeader && m.agentId === chosenLeader.agentId),
  }));

  return {
    members: normalized,
    leaderAgentId: chosenLeader?.agentId || '',
    leaderName: chosenLeader?.agentName || 'AI Team Manager',
  };
}

export function encodeTeamNotes(meta: {
  category: AITeamCategory;
  goal: string;
  templateId?: string;
  leaderAgentId: string;
  leaderName: string;
  members: AITeamMemberMeta[];
  archived?: boolean;
}): string {
  const normalized = normalizeTeamMembers(meta.members, meta.leaderAgentId);
  const payload = {
    v: 1,
    kind: 'ai_team',
    category: meta.category,
    goal: meta.goal.trim().slice(0, 400),
    templateId: meta.templateId || undefined,
    leaderAgentId: normalized.leaderAgentId,
    leaderName: (meta.leaderName || normalized.leaderName).slice(0, 80),
    members: normalized.members,
    ...(meta.archived ? { archived: true } : {}),
  };
  return `${TEAM_NOTES_PREFIX}${JSON.stringify(payload)}`.slice(0, 3950);
}

export function decodeTeamFromProject(
  project: Project,
  persistence: 'firestore_cloud' | 'local_workspace'
): AITeamRecord | null {
  if (!project.sharedNotes || !project.sharedNotes.startsWith(TEAM_NOTES_PREFIX)) {
    return null;
  }
  try {
    const raw = project.sharedNotes.slice(TEAM_NOTES_PREFIX.length);
    const parsed = JSON.parse(raw) as {
      kind?: string;
      category?: AITeamCategory;
      goal?: string;
      templateId?: string;
      leaderAgentId?: string;
      leaderName?: string;
      members?: AITeamMemberMeta[];
      archived?: boolean;
    };
    if (parsed.kind !== 'ai_team' || !Array.isArray(parsed.members)) return null;
    const normalized = normalizeTeamMembers(parsed.members, parsed.leaderAgentId);
    return {
      id: project.id,
      workspaceId: project.workspaceId,
      name: project.name,
      goal: parsed.goal || project.description || '',
      category: parsed.category || 'Productivity',
      templateId: parsed.templateId,
      leaderAgentId: normalized.leaderAgentId,
      leaderName: parsed.leaderName || normalized.leaderName,
      members: normalized.members,
      createdBy: project.ownerName || 'Owner',
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      persistence,
      status: project.status,
      archived: Boolean(parsed.archived),
    };
  } catch {
    return null;
  }
}

export function canManageAITeam(role?: string): boolean {
  return (
    role === 'Owner' ||
    role === 'Admin' ||
    role === 'Manager' ||
    role === 'Member' ||
    role === 'Contributor'
  );
}

const AVATAR_TONES = [
  'bg-violet-600 text-white',
  'bg-indigo-600 text-white',
  'bg-sky-600 text-white',
  'bg-emerald-600 text-white',
  'bg-teal-600 text-white',
  'bg-amber-600 text-white',
  'bg-rose-600 text-white',
  'bg-fuchsia-600 text-white',
];

export function getAgentInitials(name: string): string {
  const cleaned = (name || 'AI').trim().split(/\s+/).filter(Boolean);
  if (cleaned.length === 0) return 'AI';
  if (cleaned.length === 1) return cleaned[0].slice(0, 2).toUpperCase();
  return `${cleaned[0][0] || ''}${cleaned[1][0] || ''}`.toUpperCase();
}

export function getAgentAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export const AI_TEAM_CATEGORIES: AITeamCategory[] = [
  'Marketing',
  'Growth',
  'Social Media',
  'Content',
  'Research',
  'Support',
  'Sales',
  'Engineering',
  'Productivity',
  'Personal Assistant',
];

const DEFAULT_PERMS = ['Draft internal deliverables', 'Read workspace context', 'Requires human approval for external actions'];

export const AI_TEAM_TEMPLATES: AITeamTemplate[] = [
  {
    id: 'tpl-team-marketing',
    name: 'Marketing Team',
    category: 'Marketing',
    iconKey: 'megaphone',
    purpose: 'Plan campaigns, craft conversion messaging, analyze audiences, and prepare launch calendars.',
    defaultGoal: 'Plan and coordinate a multi-channel product marketing campaign with clear KPIs.',
    roles: [
      {
        id: 'mkt-mgr',
        name: 'Marketing Strategist',
        role: 'AI Team Manager',
        department: 'Marketing',
        description: 'Coordinates campaign roadmap, positioning, and channel priorities across the team.',
        instructions: 'Act as the Marketing Team Lead. Break goals into clear campaign milestones, channel owners, and KPI targets.',
        capabilities: ['Campaign planning', 'Positioning', 'KPI tracking'],
        tools: ['Task Planner', 'Strategy Briefs', 'KPI Templates'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 400,
        isDefaultLeader: true,
      },
      {
        id: 'mkt-copy',
        name: 'Conversion Copywriter',
        role: 'Copywriter',
        department: 'Marketing',
        description: 'Writes landing page headlines, ad variants, and email launch sequences.',
        instructions: 'Write clear, persuasive marketing copy tailored to the target audience with measurable CTAs.',
        capabilities: ['Landing copy', 'Ad variants', 'Email sequences'],
        tools: ['Copy Templates', 'Tone Guide'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 30,
        monthlyCreditCap: 350,
      },
      {
        id: 'mkt-seo',
        name: 'SEO & Audience Analyst',
        role: 'SEO Analyst',
        department: 'Marketing',
        description: 'Identifies search intent clusters, content gaps, and audience segments.',
        instructions: 'Analyze audience segments and search intent. Provide structured keyword briefs and competitor takeaways.',
        capabilities: ['Keyword clustering', 'Audience mapping', 'Funnel audit'],
        tools: ['Research Briefs', 'Outline Builder'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 20,
        monthlyCreditCap: 300,
      },
    ],
  },
  {
    id: 'tpl-team-growth',
    name: 'Business Growth Team',
    category: 'Growth',
    iconKey: 'trending',
    purpose: 'Identify growth levers, design acquisition experiments, optimize conversion funnels, and track unit economics.',
    defaultGoal: 'Increase qualified pipeline and activation rates through prioritized weekly experiments.',
    roles: [
      {
        id: 'grw-lead',
        name: 'Growth Architect',
        role: 'AI Team Manager',
        department: 'Growth',
        description: 'Prioritizes growth hypotheses by impact, confidence, and effort.',
        instructions: 'Lead the growth squad. Structure every initiative with Hypothesis, Primary Metric, Guardrail, and Owner.',
        capabilities: ['Experiment prioritization', 'Funnel diagnostics', 'ICE scoring'],
        tools: ['Experiment Matrix', 'Executive Memos'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 400,
        isDefaultLeader: true,
      },
      {
        id: 'grw-biz',
        name: 'Business Analyst',
        role: 'Business Analyst',
        department: 'Growth',
        description: 'Evaluates pricing, retention cohorts, and revenue expansion opportunities.',
        instructions: 'Break down business metrics clearly and flag data assumptions needing human verification.',
        capabilities: ['Unit economics', 'Retention analysis', 'Pricing models'],
        tools: ['KPI Sheets', 'Risk Checklists'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 20,
        monthlyCreditCap: 300,
      },
      {
        id: 'grw-partner',
        name: 'Partnerships Strategist',
        role: 'Partnerships Lead',
        department: 'Growth',
        description: 'Drafts co-marketing outreach plans and referral channel playbooks.',
        instructions: 'Design scalable partnership and referral motions. Never claim emails were sent.',
        capabilities: ['Channel strategy', 'Partner briefs', 'Referral loops'],
        tools: ['Outreach Drafts', 'Playbook Builder'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 20,
        monthlyCreditCap: 300,
      },
    ],
  },
  {
    id: 'tpl-team-social',
    name: 'Social Media Team',
    category: 'Social Media',
    iconKey: 'share',
    purpose: 'Build daily content calendars, repurpose updates into platform-native threads/reels, and draft community replies.',
    defaultGoal: 'Grow organic reach and engagement across LinkedIn, X, Instagram, and YouTube Shorts.',
    roles: [
      {
        id: 'soc-mgr',
        name: 'Social Media Lead',
        role: 'AI Team Manager',
        department: 'Social Media',
        description: 'Maintains weekly publishing calendars and brand voice consistency.',
        instructions: 'Coordinate platform-specific publishing cadences and weekly theme pillars.',
        capabilities: ['Editorial calendar', 'Brand voice QA', 'Campaign sync'],
        tools: ['Calendar Planner', 'Content Matrix'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 350,
        isDefaultLeader: true,
      },
      {
        id: 'soc-script',
        name: 'Short-Form Scriptwriter',
        role: 'Reels & Video Writer',
        department: 'Social Media',
        description: 'Drafts hooks, short video scripts, carousel slides, and threads.',
        instructions: 'Craft high-retention hooks and concise scripts ready for creator recording.',
        capabilities: ['Video hooks', 'Carousels', 'Thread repurposing'],
        tools: ['Script Templates', 'Hook Bank'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 35,
        monthlyCreditCap: 350,
      },
      {
        id: 'soc-comm',
        name: 'Community Coordinator',
        role: 'Community Specialist',
        department: 'Social Media',
        description: 'Prepares engagement prompts, FAQ replies, and audience sentiment summaries.',
        instructions: 'Draft helpful, respectful community replies for human review before posting.',
        capabilities: ['Reply drafts', 'FAQ responses', 'Audience pulse'],
        tools: ['Reply Library', 'Moderation Notes'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 30,
        monthlyCreditCap: 250,
      },
    ],
  },
  {
    id: 'tpl-team-content',
    name: 'Content Creation Team',
    category: 'Content',
    iconKey: 'pen',
    purpose: 'Turn rough ideas into well-researched articles, newsletters, case studies, and polished editorial packages.',
    defaultGoal: 'Publish consistent, high-authority articles and newsletters with editorial review gates.',
    roles: [
      {
        id: 'cnt-ed',
        name: 'Managing Editor',
        role: 'AI Team Manager',
        department: 'Content',
        description: 'Assigns outlines, enforces editorial standards, and checks clarity before review.',
        instructions: 'Oversee content quality, factual caution, structure, and publishing readiness.',
        capabilities: ['Editorial review', 'Content briefs', 'Voice consistency'],
        tools: ['Style Guide', 'QA Checklist'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 350,
        isDefaultLeader: true,
      },
      {
        id: 'cnt-wr',
        name: 'Long-Form Writer',
        role: 'Content Writer',
        department: 'Content',
        description: 'Drafts guides, blog posts, whitepapers, and customer stories.',
        instructions: 'Write engaging, well-structured prose with clear headings and actionable takeaways.',
        capabilities: ['Blog writing', 'Case studies', 'Newsletters'],
        tools: ['Draft Editor', 'Outline Builder'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 400,
      },
      {
        id: 'cnt-rep',
        name: 'Content Repurposer',
        role: 'Distribution Specialist',
        department: 'Content',
        description: 'Adapts long-form pieces into summaries, slide decks, and social snippets.',
        instructions: 'Transform core articles into crisp multi-format distribution assets.',
        capabilities: ['Summarization', 'Slide outlines', 'Multi-channel clips'],
        tools: ['Snippet Formatter', 'Deck Outlines'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 30,
        monthlyCreditCap: 300,
      },
    ],
  },
  {
    id: 'tpl-team-research',
    name: 'Research Team',
    category: 'Research',
    iconKey: 'search',
    purpose: 'Run structured market analysis, competitor teardowns, literature summaries, and executive decision memos.',
    defaultGoal: 'Deliver evidence-backed competitive and market insights with clear verification notes.',
    roles: [
      {
        id: 'res-lead',
        name: 'Lead Research Director',
        role: 'AI Team Manager',
        department: 'Research',
        description: 'Frames research questions, synthesizes findings, and flags unverified gaps.',
        instructions: 'Synthesize team outputs into executive memos. Label external claims requiring live verification as [VERIFY].',
        capabilities: ['Research design', 'Executive synthesis', 'Fact tagging'],
        tools: ['Memo Templates', 'Verification Rubric'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 20,
        monthlyCreditCap: 400,
        isDefaultLeader: true,
      },
      {
        id: 'res-comp',
        name: 'Competitor Analyst',
        role: 'Market Intelligence',
        department: 'Research',
        description: 'Compares feature sets, pricing tiers, positioning, and customer complaints.',
        instructions: 'Build objective comparison matrices highlighting differentiators and blind spots.',
        capabilities: ['Competitor matrices', 'Pricing review', 'SWOT analysis'],
        tools: ['Comparison Tables', 'Signal Tracker'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 350,
      },
      {
        id: 'res-sum',
        name: 'Data Synthesizer',
        role: 'Insights Analyst',
        department: 'Research',
        description: 'Distills interview transcripts, surveys, and reports into themes.',
        instructions: 'Organize qualitative inputs into frequency-ranked themes and actionable recommendations.',
        capabilities: ['Survey synthesis', 'Interview coding', 'Trend briefs'],
        tools: ['Summary Frameworks', 'Tagging Matrix'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 300,
      },
    ],
  },
  {
    id: 'tpl-team-support',
    name: 'Customer Support Team',
    category: 'Support',
    iconKey: 'headphones',
    purpose: 'Triage urgent tickets, draft empathetic bilingual replies, and maintain help-center SOP documentation.',
    defaultGoal: 'Reduce response turnaround times while maintaining high empathy and SLA accuracy.',
    roles: [
      {
        id: 'sup-mgr',
        name: 'Support Ops Manager',
        role: 'AI Team Manager',
        department: 'Support',
        description: 'Triages ticket urgency, monitors SLA tiers, and approves escalated responses.',
        instructions: 'Classify requests into P0–P3 priority with clear escalation owners and resolution checklists.',
        capabilities: ['SLA triage', 'Escalation routing', 'Quality review'],
        tools: ['Priority Matrix', 'Macro Library'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 40,
        monthlyCreditCap: 350,
        isDefaultLeader: true,
      },
      {
        id: 'sup-rep',
        name: 'Customer Care Specialist',
        role: 'Support Agent',
        department: 'Support',
        description: 'Drafts polite, clear English and Hindi responses to customer inquiries.',
        instructions: 'Draft empathetic, solution-first replies. Never promise refunds or claim emails were sent.',
        capabilities: ['Bilingual replies', 'Troubleshooting guides', 'Follow-up drafts'],
        tools: ['Help Center', 'Tone Checker'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 50,
        monthlyCreditCap: 350,
      },
      {
        id: 'sup-kb',
        name: 'Knowledge Base Writer',
        role: 'Documentation Specialist',
        department: 'Support',
        description: 'Turns solved support issues into crisp FAQs and troubleshooting articles.',
        instructions: 'Document step-by-step self-service help articles from recurring customer questions.',
        capabilities: ['FAQ drafting', 'SOP guides', 'Release notes'],
        tools: ['Doc Templates', 'Step Checklists'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 20,
        monthlyCreditCap: 250,
      },
    ],
  },
  {
    id: 'tpl-team-sales',
    name: 'Sales Team',
    category: 'Sales',
    iconKey: 'briefcase',
    purpose: 'Qualify leads, personalize outreach drafts, prepare discovery call briefs, and handle common objections.',
    defaultGoal: 'Build a disciplined sales pipeline with personalized discovery and proposal assets.',
    roles: [
      {
        id: 'sls-mgr',
        name: 'Sales Enablement Lead',
        role: 'AI Team Manager',
        department: 'Sales',
        description: 'Coordinates deal prep, qualification frameworks, and proposal reviews.',
        instructions: 'Guide deal progression using BANT/MEDDIC checklists and concise call plans.',
        capabilities: ['Deal coaching', 'Qualification', 'Proposal review'],
        tools: ['Deal Scorecard', 'Call Briefs'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 400,
        isDefaultLeader: true,
      },
      {
        id: 'sls-sdr',
        name: 'Outbound SDR Specialist',
        role: 'Lead Researcher & SDR',
        department: 'Sales',
        description: 'Researches ideal accounts and drafts tailored cold outreach messages.',
        instructions: 'Write concise, value-first outreach drafts personalized to buyer pain points. Never send directly.',
        capabilities: ['Account research', 'Cold outreach drafts', 'Follow-up cadence'],
        tools: ['ICP Guide', 'Sequence Drafts'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 35,
        monthlyCreditCap: 300,
      },
      {
        id: 'sls-se',
        name: 'Proposal & Objection Writer',
        role: 'Solutions Specialist',
        department: 'Sales',
        description: 'Prepares tailored proposals, ROI summaries, and objection-handling sheets.',
        instructions: 'Address pricing, security, and integration questions with honest, verifiable answers.',
        capabilities: ['Proposal drafts', 'Objection battlecards', 'ROI framing'],
        tools: ['Proposal Builder', 'Battlecard Templates'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 20,
        monthlyCreditCap: 350,
      },
    ],
  },
  {
    id: 'tpl-team-webdev',
    name: 'Website Development Team',
    category: 'Engineering',
    iconKey: 'code',
    purpose: 'Plan site architecture, write UI/UX specs, draft frontend/API blueprints, and prepare QA test checklists.',
    defaultGoal: 'Design, specify, and review a fast, responsive, accessible website launch.',
    roles: [
      {
        id: 'web-lead',
        name: 'Technical Product Lead',
        role: 'AI Team Manager',
        department: 'Engineering',
        description: 'Breaks website builds into scoped sprints, architecture notes, and launch gates.',
        instructions: 'Lead delivery by defining clear specs, dependencies, acceptance criteria, and release checklists.',
        capabilities: ['Sprint scoping', 'Architecture specs', 'Release checklists'],
        tools: ['PRD Templates', 'Spec Reviewer'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 400,
        isDefaultLeader: true,
      },
      {
        id: 'web-ux',
        name: 'UI/UX & Frontend Architect',
        role: 'Frontend Specialist',
        department: 'Engineering',
        description: 'Designs responsive page layouts, accessibility standards, and component specs.',
        instructions: 'Provide clean mobile-first UX specs, Tailwind layout guidance, and WCAG accessibility checks.',
        capabilities: ['Wireframe specs', 'Responsive design', 'Accessibility QA'],
        tools: ['Design Specs', 'Component Checklists'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 350,
      },
      {
        id: 'web-qa',
        name: 'QA & Performance Engineer',
        role: 'QA Engineer',
        department: 'Engineering',
        description: 'Writes end-to-end test matrices, SEO audits, and security verification steps.',
        instructions: 'Generate thorough test cases covering desktop, mobile, auth, forms, and edge errors.',
        capabilities: ['Test plans', 'Security checks', 'Core Web Vitals'],
        tools: ['QA Matrix', 'Launch Checklist'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 300,
      },
    ],
  },
  {
    id: 'tpl-team-productivity',
    name: 'Productivity Team',
    category: 'Productivity',
    iconKey: 'zap',
    purpose: 'Organize priorities, turn meeting notes into action plans, automate recurring briefs, and remove workflow bottlenecks.',
    defaultGoal: 'Keep projects moving smoothly with crisp weekly plans, clear owners, and zero dropped tasks.',
    roles: [
      {
        id: 'prd-mgr',
        name: 'Chief of Staff AI',
        role: 'AI Team Manager',
        department: 'Productivity',
        description: 'Consolidates goals, weekly priorities, and cross-project blockers.',
        instructions: 'Turn ambiguous goals into ranked weekly priorities with owners, deadlines, and risk flags.',
        capabilities: ['Priority planning', 'Weekly reviews', 'Blocker tracking'],
        tools: ['OKR Planner', 'Status Digests'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 30,
        monthlyCreditCap: 350,
        isDefaultLeader: true,
      },
      {
        id: 'prd-notes',
        name: 'Meeting & Action Scribe',
        role: 'Operations Coordinator',
        department: 'Productivity',
        description: 'Converts raw notes into decisions, task lists, and concise follow-up summaries.',
        instructions: 'Extract concrete action items with owners and due dates from messy notes.',
        capabilities: ['Action extraction', 'Meeting summaries', 'Follow-up lists'],
        tools: ['Notes Formatter', 'Checklist Builder'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 40,
        monthlyCreditCap: 300,
      },
      {
        id: 'prd-sop',
        name: 'Process & SOP Designer',
        role: 'Systems Specialist',
        department: 'Productivity',
        description: 'Documents repeatable operating procedures and workflow automation ideas.',
        instructions: 'Design clear step-by-step SOPs highlighting where automation and human gates belong.',
        capabilities: ['SOP documentation', 'Workflow mapping', 'Automation briefs'],
        tools: ['Process Templates', 'Automation Guide'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 20,
        monthlyCreditCap: 300,
      },
    ],
  },
  {
    id: 'tpl-team-personal',
    name: 'Personal Assistant Team',
    category: 'Personal Assistant',
    iconKey: 'sparkles',
    purpose: 'Structure daily schedules, draft correspondence, plan travel/errands, and track personal learning goals.',
    defaultGoal: 'Save hours every week with organized daily plans, clear communication drafts, and smart reminders.',
    roles: [
      {
        id: 'pa-mgr',
        name: 'Executive Assistant',
        role: 'AI Team Manager',
        department: 'Personal Assistant',
        description: 'Structures your daily agenda, priorities, and pending commitments.',
        instructions: 'Act as a calm, proactive personal assistant. Keep plans concise, realistic, and time-boxed.',
        capabilities: ['Daily agenda', 'Prioritization', 'Reminder tracking'],
        tools: ['Day Planner', 'Briefing Card'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 35,
        monthlyCreditCap: 300,
        isDefaultLeader: true,
      },
      {
        id: 'pa-comms',
        name: 'Correspondence Drafter',
        role: 'Communication Assistant',
        department: 'Personal Assistant',
        description: 'Drafts polite emails, messages, announcements, and polite declines.',
        instructions: 'Draft crisp, respectful replies matching the user tone in English or Hindi.',
        capabilities: ['Email drafts', 'Message polishing', 'Bilingual replies'],
        tools: ['Tone Templates', 'Quick Drafts'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 40,
        monthlyCreditCap: 250,
      },
      {
        id: 'pa-plan',
        name: 'Research & Planning Aide',
        role: 'Lifestyle Planner',
        department: 'Personal Assistant',
        description: 'Plans itineraries, shopping comparisons, study plans, and event checklists.',
        instructions: 'Break personal projects and travel ideas into practical step-by-step plans.',
        capabilities: ['Itineraries', 'Comparison lists', 'Study schedules'],
        tools: ['Checklist Builder', 'Plan Templates'],
        permissions: DEFAULT_PERMS,
        dailyTaskLimit: 25,
        monthlyCreditCap: 250,
      },
    ],
  },
];
