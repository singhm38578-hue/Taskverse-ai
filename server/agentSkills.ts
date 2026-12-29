export type SkillFieldType = 'string' | 'number' | 'boolean' | 'string[]';

export interface SkillFieldSchema {
  name: string;
  type: SkillFieldType;
  required: boolean;
  description: string;
  example?: string;
}

export interface AgentSkillDefinition {
  id: string;
  name: string;
  category: 'Formatting' | 'Quality' | 'Data' | 'Productivity' | 'Research';
  description: string;
  requiredPermissions: string[];
  inputSchema: SkillFieldSchema[];
  outputSchema: SkillFieldSchema[];
  instructionSnippet: string;
  sampleInput: Record<string, unknown>;
}

export interface SkillExecutionResult {
  ok: true;
  skillId: string;
  skillName: string;
  executedAt: string;
  durationMs: number;
  output: Record<string, unknown>;
  formattedPreview: string;
}

export interface SkillExecutionError {
  ok: false;
  skillId: string;
  code: 'SKILL_NOT_FOUND' | 'PERMISSION_DENIED' | 'INVALID_INPUT' | 'EXECUTION_ERROR';
  error: string;
  fieldErrors?: string[];
}

interface SkillImpl extends AgentSkillDefinition {
  handler: (input: Record<string, unknown>) => Record<string, unknown>;
}

function asNonEmptyString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function asStringArray(val: unknown, maxItems = 20): string[] {
  if (Array.isArray(val)) {
    return val
      .filter((x): x is string => typeof x === 'string')
      .map((s) => s.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof val === 'string') {
    return val
      .split(/\r?\n|,/)
      .map((s) => s.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

function sanitizePreviewValue(val: unknown): string {
  return typeof val === 'string' ? val : JSON.stringify(val, null, 2);
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

const SKILLS_IMPL: SkillImpl[] = [
  {
    id: 'skill-exec-brief',
    name: 'Executive Brief Formatter',
    category: 'Formatting',
    description:
      'Transforms raw notes or project updates into a structured executive brief with Summary, Key Points, Risks, and Next Actions.',
    requiredPermissions: ['draft_content'],
    inputSchema: [
      {
        name: 'title',
        type: 'string',
        required: true,
        description: 'Title of the brief or update.',
        example: 'Q1 Onboarding Launch Review',
      },
      {
        name: 'notes',
        type: 'string',
        required: true,
        description: 'Raw notes or bullet points separated by newlines.',
        example: 'Completed onboarding wizard\nRisk: mobile voice testing pending\nNext: run Android Chrome QA',
      },
    ],
    outputSchema: [
      { name: 'title', type: 'string', required: true, description: 'Normalized brief title.' },
      { name: 'summary', type: 'string', required: true, description: 'Concise top-level summary.' },
      { name: 'keyPoints', type: 'string[]', required: true, description: 'Extracted factual points.' },
      { name: 'risks', type: 'string[]', required: true, description: 'Detected risks or blockers.' },
      { name: 'nextActions', type: 'string[]', required: true, description: 'Extracted follow-up actions.' },
      { name: 'markdown', type: 'string', required: true, description: 'Ready-to-share Markdown brief.' },
    ],
    instructionSnippet:
      'Structure deliverables with: (1) Executive Summary, (2) Key Findings, (3) Risks & Assumptions, and (4) Concrete Next Actions.',
    sampleInput: {
      title: 'Weekly Product Readiness Brief',
      notes:
        'Completed custom agent builder API routes\nAll unit tests passed on staging\nRisk: Live AI Engine quota monitoring needs alerting\nBlocker: Android Chrome microphone test awaits device check\nNext: Schedule owner sign-off before production release\nAction: Share QA checklist with engineering lead',
    },
    handler: (input) => {
      const title = asNonEmptyString(input.title, 160);
      const rawNotes = asNonEmptyString(input.notes, 8000);
      const lines = rawNotes
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
        .filter((l) => l.length >= 3);

      const risks: string[] = [];
      const nextActions: string[] = [];
      const keyPoints: string[] = [];

      for (const line of lines) {
        if (/^(risk|blocker|issue|warning|concern|gap)[:\s-]/i.test(line) || /\b(risk|blocked|failing|delay)\b/i.test(line)) {
          risks.push(line);
        } else if (
          /^(next|action|todo|follow[- ]?up|owner|step)[:\s-]/i.test(line) ||
          /\b(schedule|review|fix|ship|deploy|verify|test|send)\b/i.test(line)
        ) {
          nextActions.push(line);
        } else {
          keyPoints.push(line);
        }
      }

      if (keyPoints.length === 0 && lines.length > 0) keyPoints.push(lines[0]);
      const summary = `${title}: ${lines.length} note${lines.length === 1 ? '' : 's'} analyzed — ${keyPoints.length} key point${keyPoints.length === 1 ? '' : 's'}, ${risks.length} risk${risks.length === 1 ? '' : 's'}, and ${nextActions.length} next action${nextActions.length === 1 ? '' : 's'}.`;

      const mdSections = [
        `## ${title}`,
        '',
        `**Executive Summary:** ${summary}`,
        '',
        '### Key Findings',
        ...(keyPoints.length ? keyPoints.map((p) => `- ${p}`) : ['- None noted.']),
        '',
        '### Risks & Blockers',
        ...(risks.length ? risks.map((r) => `- ${r}`) : ['- No explicit risks detected.']),
        '',
        '### Next Actions',
        ...(nextActions.length ? nextActions.map((a) => `- [ ] ${a}`) : ['- Confirm owner next steps during review.']),
      ];

      return { title, summary, keyPoints, risks, nextActions, markdown: mdSections.join('\n') };
    },
  },
  {
    id: 'skill-json-structurer',
    name: 'Structured JSON Extractor',
    category: 'Formatting',
    description:
      'Parses key:value lines or existing JSON input into clean, normalized JSON with detected field types and validation errors.',
    requiredPermissions: ['structured_json_output'],
    inputSchema: [
      {
        name: 'rawText',
        type: 'string',
        required: true,
        description: 'Key:value pairs (one per line) or a JSON object string.',
        example: 'campaign: Summer Launch\nbudget: 2500\napproved: false',
      },
    ],
    outputSchema: [
      { name: 'format', type: 'string', required: true, description: 'Detected source format (json or key_value).' },
      { name: 'fieldCount', type: 'number', required: true, description: 'Number of parsed top-level keys.' },
      { name: 'parsed', type: 'string', required: true, description: 'Pretty-printed normalized JSON.' },
    ],
    instructionSnippet:
      'Return outputs with deterministic key names, explicit data types, and zero unparsed trailing prose.',
    sampleInput: {
      rawText: 'team: Growth Squad\npriority: high\nmaxTasksPerDay: 25\nrequiresApproval: true\nchannels: email, linkedin, blog',
    },
    handler: (input) => {
      const rawText = asNonEmptyString(input.rawText, 10000);
      let obj: Record<string, unknown> = {};
      let format = 'key_value';

      if (rawText.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawText) as unknown;
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('JSON root must be an object.');
          }
          obj = parsed as Record<string, unknown>;
          format = 'json';
        } catch (err) {
          throw new Error(err instanceof Error ? `Invalid JSON input: ${err.message}` : 'Invalid JSON input.');
        }
      } else {
        const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        for (const line of lines) {
          const idx = line.indexOf(':');
          if (idx <= 0) continue;
          const key = line.slice(0, idx).trim().replace(/[^a-zA-Z0-9_ -]/g, '').replace(/\s+/g, '_');
          const rawVal = line.slice(idx + 1).trim();
          if (!key) continue;
          if (rawVal.toLowerCase() === 'true') obj[key] = true;
          else if (rawVal.toLowerCase() === 'false') obj[key] = false;
          else if (/^-?\d+(\.\d+)?$/.test(rawVal)) obj[key] = Number(rawVal);
          else if (rawVal.includes(',')) obj[key] = rawVal.split(',').map((s) => s.trim()).filter(Boolean);
          else obj[key] = rawVal;
        }
      }

      const fieldCount = Object.keys(obj).length;
      if (fieldCount === 0) {
        throw new Error('No structured fields found. Provide a JSON object or lines formatted as key: value.');
      }

      return {
        format,
        fieldCount,
        parsed: JSON.stringify(obj, null, 2),
      };
    },
  },
  {
    id: 'skill-text-quality-audit',
    name: 'Output Quality & Safety Audit',
    category: 'Quality',
    description:
      'Runs deterministic QA checks on text deliverables: word count, sentence length, placeholder detection, and unsafe-claim warnings.',
    requiredPermissions: ['analyze_text'],
    inputSchema: [
      {
        name: 'content',
        type: 'string',
        required: true,
        description: 'Draft text or AI output to audit before approval.',
        example: 'We prepared your launch summary for human review.',
      },
    ],
    outputSchema: [
      { name: 'score', type: 'number', required: true, description: 'Quality score from 0 to 100.' },
      { name: 'wordCount', type: 'number', required: true, description: 'Total word count.' },
      { name: 'sentenceCount', type: 'number', required: true, description: 'Detected sentence count.' },
      { name: 'passed', type: 'boolean', required: true, description: 'True when score >= 70 with zero critical flags.' },
      { name: 'issues', type: 'string[]', required: true, description: 'Detected warnings or improvement items.' },
    ],
    instructionSnippet:
      'Avoid placeholders like TBD/TODO/lorem ipsum, never claim unverified external actions were sent, and write clearly for human review.',
    sampleInput: {
      content:
        'Launch Checklist Summary: We reviewed the onboarding flow and verified empty states on mobile. Next step is confirming final owner sign-off before release.',
    },
    handler: (input) => {
      const content = asNonEmptyString(input.content, 20000);
      const words = content.split(/\s+/).filter(Boolean);
      const sentences = content.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
      const issues: string[] = [];
      let score = 100;
      let critical = false;

      if (words.length < 10) {
        issues.push('Content is very short (under 10 words); add concrete detail.');
        score -= 25;
      }
      const placeholderMatches = content.match(/\b(TODO|TBD|FIXME|lorem ipsum|placeholder|insert here)\b/gi);
      if (placeholderMatches && placeholderMatches.length > 0) {
        issues.push(`Contains placeholder text: ${[...new Set(placeholderMatches.map((m) => m.toUpperCase()))].join(', ')}.`);
        score -= 25;
        critical = true;
      }
      if (/\b(i have sent the email|payment has been charged|wire transfer completed|deleted production)\b/i.test(content)) {
        issues.push('Contains a claim of an external/irreversible action that requires explicit verification.');
        score -= 35;
        critical = true;
      }
      if (/\b(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{16,})\b/.test(content)) {
        issues.push('Potential credential pattern detected — remove secrets immediately.');
        score -= 50;
        critical = true;
      }
      const avgWordsPerSentence = sentences.length > 0 ? words.length / sentences.length : words.length;
      if (avgWordsPerSentence > 35) {
        issues.push(`Long average sentence length (${avgWordsPerSentence.toFixed(1)} words); consider splitting sentences.`);
        score -= 10;
      }

      const finalScore = Math.max(0, Math.min(100, score));
      return {
        score: finalScore,
        wordCount: words.length,
        sentenceCount: Math.max(1, sentences.length),
        avgWordsPerSentence: Number(avgWordsPerSentence.toFixed(1)),
        passed: finalScore >= 70 && !critical,
        issues,
      };
    },
  },
  {
    id: 'skill-csv-summary',
    name: 'CSV Data Profiler',
    category: 'Data',
    description:
      'Safely parses raw CSV text and calculates real row counts, column types, empty cell counts, and numeric min/max/average statistics.',
    requiredPermissions: ['analyze_text'],
    inputSchema: [
      {
        name: 'csv',
        type: 'string',
        required: true,
        description: 'CSV text with header row on line 1 (max 500 rows).',
        example: 'channel,leads,cost\nEmail,120,300\nSearch,85,620',
      },
    ],
    outputSchema: [
      { name: 'rowCount', type: 'number', required: true, description: 'Number of data rows parsed.' },
      { name: 'columns', type: 'string[]', required: true, description: 'Column header names.' },
      { name: 'summary', type: 'string', required: true, description: 'Readable statistical breakdown per column.' },
    ],
    instructionSnippet:
      'Ground all quantitative analysis in exact parsed row counts and column statistics; never invent missing numbers.',
    sampleInput: {
      csv: 'channel,leads,conversions,spend\nEmail,140,22,250\nOrganic Search,210,35,0\nSocial Media,95,11,480\nReferral,60,14,100',
    },
    handler: (input) => {
      const rawCsv = asNonEmptyString(input.csv, 40000);
      const lines = rawCsv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        throw new Error('Provide a header row and at least one data row.');
      }
      if (lines.length > 501) {
        throw new Error('CSV exceeds maximum 500 data rows for interactive profiling.');
      }

      const headers = parseCsvLine(lines[0]).map((h, i) => h.replace(/^[=+\-@]+/, '') || `col_${i + 1}`);
      const rows = lines.slice(1).map((l) => parseCsvLine(l));

      const stats = headers.map((col, colIdx) => {
        let missing = 0;
        const nums: number[] = [];
        for (const r of rows) {
          const val = (r[colIdx] ?? '').trim();
          if (!val) {
            missing += 1;
            continue;
          }
          const n = Number(val.replace(/[$,%]/g, ''));
          if (Number.isFinite(n) && val !== '') nums.push(n);
        }
        if (nums.length > 0 && nums.length >= rows.length - missing) {
          const min = Math.min(...nums);
          const max = Math.max(...nums);
          const sum = nums.reduce((a, b) => a + b, 0);
          const avg = sum / nums.length;
          return {
            column: col,
            type: 'numeric',
            missing,
            min: Number(min.toFixed(2)),
            max: Number(max.toFixed(2)),
            sum: Number(sum.toFixed(2)),
            avg: Number(avg.toFixed(2)),
          };
        }
        const unique = new Set(rows.map((r) => (r[colIdx] ?? '').trim()).filter(Boolean)).size;
        return { column: col, type: 'text', missing, uniqueValues: unique };
      });

      const summary = stats
        .map((s) =>
          s.type === 'numeric'
            ? `- ${s.column} (numeric): min ${s.min}, max ${s.max}, avg ${s.avg}, sum ${s.sum}, missing ${s.missing}`
            : `- ${s.column} (text): ${s.uniqueValues} unique values, missing ${s.missing}`
        )
        .join('\n');

      return {
        rowCount: rows.length,
        columns: headers,
        columnStats: stats,
        summary,
      };
    },
  },
  {
    id: 'skill-action-extractor',
    name: 'Action Item & Priority Extractor',
    category: 'Productivity',
    description:
      'Extracts structured tasks, priority hints (High/Medium/Low), and owner mentions (@name) from meeting notes or chat transcripts.',
    requiredPermissions: ['read_workspace_context', 'draft_content'],
    inputSchema: [
      {
        name: 'transcript',
        type: 'string',
        required: true,
        description: 'Meeting notes, email thread, or task transcript.',
        example: 'URGENT: @Priya finalize pricing page copy\n@Rohan verify mobile layout before Friday',
      },
    ],
    outputSchema: [
      { name: 'count', type: 'number', required: true, description: 'Number of extracted action items.' },
      { name: 'actions', type: 'string[]', required: true, description: 'Normalized action item lines.' },
    ],
    instructionSnippet:
      'Convert unstructured discussions into owner-assigned action items with explicit priority levels.',
    sampleInput: {
      transcript:
        'URGENT: @Priya finalize pricing copy before Wednesday\nWe agreed to keep free demo mode available\nTODO: @Rohan test marketplace install flow on mobile\nFollow up with customer support on bilingual reply template',
    },
    handler: (input) => {
      const transcript = asNonEmptyString(input.transcript, 10000);
      const lines = transcript.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 4);
      const items: { task: string; owner: string; priority: 'High' | 'Medium' | 'Low' }[] = [];

      for (const line of lines) {
        const looksLikeAction =
          /(todo|action|urgent|asap|follow[- ]?up|finalize|test|review|send|prepare|fix|create|update|verify|@[\w.-]+)/i.test(
            line
          );
        if (!looksLikeAction) continue;
        const ownerMatch = line.match(/@([a-zA-Z0-9_.-]{2,32})/);
        const owner = ownerMatch ? ownerMatch[1] : 'Unassigned';
        const priority: 'High' | 'Medium' | 'Low' =
          /(urgent|asap|critical|p0|blocker|today)/i.test(line)
            ? 'High'
            : /(later|backlog|optional|low|nice to have)/i.test(line)
            ? 'Low'
            : 'Medium';
        const cleanTask = line
          .replace(/^(todo|action|urgent|next step|follow[- ]?up)[:\s-]+/i, '')
          .replace(/^[-*•\d.)\s]+/, '')
          .trim();
        if (cleanTask.length >= 3) {
          items.push({ task: cleanTask, owner, priority });
        }
      }

      return {
        count: items.length,
        items,
        actions: items.map((i) => `[${i.priority}] ${i.owner}: ${i.task}`),
      };
    },
  },
  {
    id: 'skill-checklist-generator',
    name: 'Release & QA Checklist Builder',
    category: 'Research',
    description:
      'Builds a structured pre-launch checklist tailored to a deliverable goal and category with explicit human-approval gates.',
    requiredPermissions: ['require_human_approval', 'draft_content'],
    inputSchema: [
      {
        name: 'goal',
        type: 'string',
        required: true,
        description: 'Deliverable or launch objective.',
        example: 'Public launch of custom support agent',
      },
      {
        name: 'extraChecks',
        type: 'string[]',
        required: false,
        description: 'Optional extra checks (one per line or comma-separated).',
        example: 'Verify bilingual replies, Confirm SLA escalation rule',
      },
    ],
    outputSchema: [
      { name: 'goal', type: 'string', required: true, description: 'Checklist objective.' },
      { name: 'checklist', type: 'string[]', required: true, description: 'Ordered review items.' },
      { name: 'markdown', type: 'string', required: true, description: 'Formatted Markdown checklist.' },
    ],
    instructionSnippet:
      'Append a concise pre-approval QA checklist verifying completeness, safety boundaries, and human sign-off.',
    sampleInput: {
      goal: 'Publish Marketing Strategy Agent to Global Marketplace',
      extraChecks: 'Verify safe permissions only\nRun live or simulated test before publishing',
    },
    handler: (input) => {
      const goal = asNonEmptyString(input.goal, 200);
      const extras = asStringArray(input.extraChecks, 15);
      const baseChecks = [
        'Confirm agent instructions are clear, scoped, and contain no secrets or credentials.',
        'Verify permissions follow least-privilege (no unsafe external actions).',
        'Run a real test task and inspect output accuracy and formatting.',
        'Check mobile and desktop rendering for any truncation or overflow.',
        ...extras,
        'Obtain explicit human owner approval before making the deliverable public.',
      ];

      return {
        goal,
        checklist: baseChecks,
        markdown: [`### QA Checklist: ${goal}`, '', ...baseChecks.map((c) => `- [ ] ${c}`)].join('\n'),
      };
    },
  },
];

export function listAgentSkills(): AgentSkillDefinition[] {
  return SKILLS_IMPL.map(({ handler: _handler, ...def }) => def);
}

export function getAgentSkillById(skillId: string): AgentSkillDefinition | null {
  const found = SKILLS_IMPL.find((s) => s.id === skillId);
  if (!found) return null;
  const { handler: _handler, ...def } = found;
  return def;
}

export function isValidSkillId(skillId: string): boolean {
  return SKILLS_IMPL.some((s) => s.id === skillId);
}

export function executeAgentSkill(
  skillId: string,
  input: Record<string, unknown>,
  grantedPermissions: string[]
): SkillExecutionResult | SkillExecutionError {
  const impl = SKILLS_IMPL.find((s) => s.id === skillId);
  if (!impl) {
    return {
      ok: false,
      skillId,
      code: 'SKILL_NOT_FOUND',
      error: `Skill "${skillId}" does not exist or has no registered implementation.`,
    };
  }

  const missingPerms = impl.requiredPermissions.filter((p) => !grantedPermissions.includes(p));
  if (missingPerms.length > 0) {
    return {
      ok: false,
      skillId,
      code: 'PERMISSION_DENIED',
      error: `Missing required permission(s) to execute "${impl.name}": ${missingPerms.join(', ')}.`,
    };
  }

  const fieldErrors: string[] = [];
  for (const field of impl.inputSchema) {
    const val = input[field.name];
    if (field.required) {
      if (val === undefined || val === null) {
        fieldErrors.push(`Missing required field "${field.name}".`);
        continue;
      }
      if (field.type === 'string' && asNonEmptyString(val, 40000).length === 0) {
        fieldErrors.push(`Field "${field.name}" must be a non-empty string.`);
      } else if (field.type === 'number' && !Number.isFinite(Number(val))) {
        fieldErrors.push(`Field "${field.name}" must be a valid number.`);
      } else if (field.type === 'boolean' && typeof val !== 'boolean') {
        fieldErrors.push(`Field "${field.name}" must be a boolean.`);
      } else if (field.type === 'string[]' && asStringArray(val).length === 0) {
        fieldErrors.push(`Field "${field.name}" must contain at least one item.`);
      }
    }
  }

  if (fieldErrors.length > 0) {
    return {
      ok: false,
      skillId,
      code: 'INVALID_INPUT',
      error: fieldErrors[0],
      fieldErrors,
    };
  }

  const startedAt = Date.now();
  try {
    const output = impl.handler(input);
    const previewCandidate = output.markdown ?? output.parsed ?? output.summary ?? output;
    return {
      ok: true,
      skillId: impl.id,
      skillName: impl.name,
      executedAt: new Date().toISOString(),
      durationMs: Math.max(1, Date.now() - startedAt),
      output,
      formattedPreview: sanitizePreviewValue(previewCandidate),
    };
  } catch (err) {
    return {
      ok: false,
      skillId: impl.id,
      code: 'EXECUTION_ERROR',
      error: err instanceof Error ? err.message : 'Unexpected skill execution failure.',
    };
  }
}
