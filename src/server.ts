import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ClientOptions } from './api.js';
import { handleExplainFinding, handleFixPrompt, handleScanUrl } from './handlers.js';
import { TOOLS } from './prompts.js';

export const SERVER_VERSION = '0.4.0';

export function createServer(options: ClientOptions = {}): McpServer {
  const server = new McpServer({ name: 'automatic-qa', version: SERVER_VERSION });

  server.registerTool(
    'scan_url',
    {
      title: 'Scan a public website',
      description:
        'Run the free Automatic QA security check on a public website homepage (7 security response headers plus exposed API keys and source maps in its JavaScript). Returns a score out of 7, a findings list with ids, a link to the shareable report, monitorUrl: a free workspace that re-checks the whole site in a real browser after every deploy, and audit: what this check covered and, when there is something to fix, a link to the paid one-off audit. Non-destructive; not a penetration test. Use the finding ids with explain_finding and fix_prompt.',
      inputSchema: { url: z.string().min(3).max(300).describe('Public website URL or hostname, e.g. https://example.com. Only the homepage is checked.') },
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
    },
    (args) => handleScanUrl(args, options)
  );

  server.registerTool(
    'explain_finding',
    {
      title: 'Explain a finding',
      description: 'Plain-language explanation of a finding id returned by scan_url (for example header.csp or leak.supabase_service_role), and how to verify it is gone. Fix steps are included for exposed keys, missing HTTPS and header.hsts; for the rest it says where the fix is. It also links to the paid one-off audit.',
      inputSchema: {
        id: z.string().min(1).max(80).describe('Finding id from scan_url'),
        host: z.string().max(253).optional().describe('Optional scanned hostname, used only to fill in the site on the audit link'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
    },
    (args) => handleExplainFinding(args, options)
  );

  server.registerTool(
    'fix_prompt',
    {
      title: 'Ready-to-paste fix prompt',
      description: 'Build a concrete prompt that makes an AI coding tool fix one finding. Free for exposed keys, missing HTTPS and header.hsts: the first text block is the prompt to paste, the second is a note for the user about the paid audit. For other findings it returns the explanation, a link to the paid audit that includes their fixes and, for headers, a free guide. Tailored for lovable, cursor, bolt or claude-code.',
      inputSchema: {
        finding: z.union([z.string().min(1).max(80), z.object({ id: z.string().min(1).max(80) })]).describe('Finding id (or a finding object with an id) from scan_url'),
        tool: z.enum(TOOLS).describe('The AI coding tool that will apply the fix'),
        host: z.string().max(253).optional().describe('Optional scanned hostname, included in the prompt for context'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
    },
    (args) => handleFixPrompt(args, options)
  );

  return server;
}
