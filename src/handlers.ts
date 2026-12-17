import { ApiError, type ClientOptions } from './api.js';
import { allIds, findEntry } from './catalog.js';
import { InputError } from './host.js';
import { buildFixPrompt, TOOLS, type FixTool } from './prompts.js';
import { scanUrl } from './scan.js';

export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] });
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

export function handleExplainFinding(args: { id: string }): ToolResult {
  const entry = findEntry(args.id);
  if (!entry) return fail(`Unknown finding id "${args.id}". Known ids: ${allIds().join(', ')}`);
  const text = [
    `${entry.title} [${entry.id}, severity ${entry.severity}]`,
    '',
    entry.summary,
    '',
    'How to fix:',
    ...entry.steps.map((step, index) => `${index + 1}. ${step}`),
    ...(entry.headers ? ['', 'Header:', ...entry.headers.map((h) => `${h.name}: ${h.value}`)] : []),
    ...(entry.notes?.length ? ['', 'Cautions:', ...entry.notes.map((note) => `- ${note}`)] : []),
    '',
    'Verify:',
    ...entry.verify.map((check) => `- ${check}`),
  ].join('\n');
  return ok(text);
}

export function handleFixPrompt(args: { finding: string | { id: string }; tool: FixTool; host?: string }): ToolResult {
  const id = typeof args.finding === 'string' ? args.finding : args.finding.id;
  const entry = findEntry(id);
  if (!entry) return fail(`Unknown finding id "${id}". Known ids: ${allIds().join(', ')}`);
  if (!TOOLS.includes(args.tool)) return fail(`Unknown tool "${args.tool}". Use one of: ${TOOLS.join(', ')}`);
  return ok(buildFixPrompt(entry, args.tool, args.host));
}
