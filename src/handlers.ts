import { ApiError, DEFAULT_BASE_URL, type ClientOptions } from './api.js';
import type { CatalogEntry } from './catalog.js';
import { allIds, findEntry } from './catalog.js';
import { InputError, normalizeHost } from './host.js';
import { publicBase, type ToolName } from './links.js';
import { auditAdds, auditName, auditNextStep } from './next-step.js';
import { buildFixPrompt, TOOLS, type FixableEntry, type FixTool } from './prompts.js';
import { scanUrl } from './scan.js';

export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

const ok = (...texts: string[]): ToolResult => ({ content: texts.map((text) => ({ type: 'text', text })) });
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

function describeError(error: unknown): string {
  if (error instanceof InputError || error instanceof ApiError) return error.message;
  return 'Unexpected error while running the scan.';
}

export async function handleScanUrl(args: { url: string }, options: ClientOptions = {}): Promise<ToolResult> {
  try {
    const summary = await scanUrl(args.url, options);
    return ok(JSON.stringify(summary, null, 2));
  } catch (error) {
    return fail(describeError(error));
  }
}

/**
 * What stays free (since 0.3.0): what is wrong and why, for every finding; the
 * complete fix for an exposed key or a site without HTTPS, because those cannot wait for a payment; and one complete header
 * fix (HSTS), so anyone can judge what a paid fix looks like. The fix for the other findings is part of the audit and Pro,
 * and is not in this package at all: the catalogue has no steps for it.
 */
export const hasFreeFix = (entry: CatalogEntry): entry is FixableEntry => Boolean(entry.steps?.length);

const GUIDE_PATH = '/guides/security-headers';
function paidFix(entry: CatalogEntry, tool: ToolName, host: string | undefined, options: ClientOptions): string[] {
  const base = publicBase(options) ?? DEFAULT_BASE_URL;
  return [
    `The complete fix for this finding is part of the ${auditName(options)}. The audit ${auditAdds(tool, host, options)}`,
    ...(entry.id.startsWith('header.') ? [`Free: what this protection does, with common starting values: ${new URL(GUIDE_PATH, base).href}`] : []),
    'Free with this server: the complete fix for exposed keys, a site without HTTPS, and header.hsts.',
  ];
}
/** The host is typed by an agent: only a public hostname goes into a link. */
function linkHost(host: string | undefined): string | undefined {
  try { return host ? normalizeHost(host) : undefined; } catch { return undefined; }
}

export function handleExplainFinding(args: { id: string; host?: string }, options: ClientOptions = {}): ToolResult {
  const entry = findEntry(args.id);
  if (!entry) return fail(`Unknown finding id "${args.id}". Known ids: ${allIds().join(', ')}`);
  const host = linkHost(args.host);
  const text = [
    `${entry.title} [${entry.id}, severity ${entry.severity}]`,
    '',
    entry.summary,
    '',
    ...(hasFreeFix(entry)
      ? [
          'How to fix:',
          ...entry.steps.map((step, index) => `${index + 1}. ${step}`),
          ...(entry.headers ? ['', 'Header:', ...entry.headers.map((h) => `${h.name}: ${h.value}`)] : []),
          ...(entry.notes?.length ? ['', 'Cautions:', ...entry.notes.map((note) => `- ${note}`)] : []),
        ]
      : ['How to get it fixed:', ...paidFix(entry, 'explain_finding', host, options)]),
    '',
    'Verify:',
    ...entry.verify.map((check) => `- ${check}`),
    // The other findings already have the link above.
    ...(hasFreeFix(entry) ? ['', auditNextStep('This covers one finding and its free fix.', 'explain_finding', host, options)] : []),
  ].join('\n');
  return ok(text);
}

export function handleFixPrompt(args: { finding: string | { id: string }; tool: FixTool; host?: string }, options: ClientOptions = {}): ToolResult {
  const id = typeof args.finding === 'string' ? args.finding : args.finding.id;
  const entry = findEntry(id);
  if (!entry) return fail(`Unknown finding id "${id}". Known ids: ${allIds().join(', ')}`);
  if (!TOOLS.includes(args.tool)) return fail(`Unknown tool "${args.tool}". Use one of: ${TOOLS.join(', ')}`);
  if (!hasFreeFix(entry)) return ok([`${entry.title} [${entry.id}, severity ${entry.severity}]`, '', entry.summary, '', ...paidFix(entry, 'fix_prompt', linkHost(args.host), options)].join('\n'));
  // The first block is pasted into a coding tool as it is, so the next step for the person is a block of its own.
  // The host comes from an agent, so only a public hostname gets into text that a coding tool will follow.
  const host = linkHost(args.host);
  return ok(buildFixPrompt(entry, args.tool, host), auditNextStep('This prompt is the complete free fix for one finding.', 'fix_prompt', host, options));
}
