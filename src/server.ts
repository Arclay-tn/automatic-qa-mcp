import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ClientOptions } from './api.js';
import { handleExplainFinding, handleFixPrompt, handleScanUrl } from './handlers.js';
import { TOOLS } from './prompts.js';

export const SERVER_VERSION = '0.2.0';

export function createServer(options: ClientOptions = {}): McpServer {
  const server = new McpServer({ name: 'automatic-qa', version: SERVER_VERSION });

  server.registerTool(
    'scan_url',
    {
      title: 'Scan a public website',
      description:
        'Run the free Automatic QA security check on a public website homepage (7 security response headers plus exposed API keys and source maps in its JavaScript). Returns a score out of 7, a findings list with ids, a link to the shareable report, and monitorUrl: a free workspace that re-checks the whole site in a real browser after every deploy. Non-destructive; not a penetration test. Use the finding ids with explain_finding and fix_prompt.',
      inputSchema: { url: z.string().min(3).max(300).describe('Public website URL or hostname, e.g. https://example.com. Only the homepage is checked.') },
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
    },
    (args) => handleScanUrl(args, options)
  );

  server.registerTool(
    'explain_finding',
    {
      title: 'Explain a finding',
      description: 'Plain-language explanation and fix steps for a finding id returned by scan_url (for example header.csp or leak.supabase_service_role).',
      inputSchema: { id: z.string().min(1).max(80).describe('Finding id from scan_url') },
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
    },
    (args) => handleExplainFinding(args)
  );

  server.registerTool(
    'fix_prompt',
    {
      title: 'Ready-to-paste fix prompt',
      description: 'Build a concrete prompt that makes an AI coding tool fix one finding. Tailored for lovable, cursor, bolt or claude-code.',
      inputSchema: {
        finding: z.union([z.string().min(1).max(80), z.object({ id: z.string().min(1).max(80) })]).describe('Finding id (or a finding object with an id) from scan_url'),
        tool: z.enum(TOOLS).describe('The AI coding tool that will apply the fix'),
        host: z.string().max(253).optional().describe('Optional scanned hostname, included in the prompt for context'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
    },
    (args) => handleFixPrompt(args)
  );

  return server;
}
