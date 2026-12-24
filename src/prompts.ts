import type { CatalogEntry, HeaderFix } from './catalog.js';

export const TOOLS = ['lovable', 'cursor', 'bolt', 'claude-code'] as const;
export type FixTool = (typeof TOOLS)[number];

/** An entry that carries its fix. */
export type FixableEntry = CatalogEntry & { steps: string[] };

const SEVERITY_LABEL = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', info: 'Info' } as const;

/** Snippets for the common hosting styles, generated from the one headers list so they cannot drift apart. */
export function headerSnippets(headers: HeaderFix[]): string {
  const vercel = JSON.stringify(
    { headers: [{ source: '/(.*)', headers: headers.map((h) => ({ key: h.name, value: h.value })) }] },
    null,
    2
  );
  const netlify = ['/*', ...headers.map((h) => `  ${h.name}: ${h.value}`)].join('\n');
  const next = [
    'async headers() {',
    '  return [',
    '    {',
    "      source: '/(.*)',",
    '      headers: [',
    ...headers.map((h) => `        { key: '${h.name}', value: ${JSON.stringify(h.value)} },`),
    '      ],',
    '    },',
    '  ];',
    '},',
  ].join('\n');
  const nginx = headers.map((h) => `add_header ${h.name} ${JSON.stringify(h.value)} always;`).join('\n');
  return [
    'Vercel: add to vercel.json (merge into an existing "headers" array if there is one):',
    '```json',
    vercel,
    '```',
    'Netlify or Cloudflare Pages: add to a file named `_headers` in the published folder (for Vite or CRA that is `public/_headers`):',
    '```',
    netlify,
    '```',
    'Next.js: add inside the object exported from next.config.js (merge with any existing headers()):',
    '```js',
    next,
    '```',
    'nginx: inside the server block:',
    '```nginx',
    nginx,
    '```',
  ].join('\n');
}

const INTRO: Record<FixTool, (e: CatalogEntry) => string> = {
  lovable: (e) =>
    `Fix this website security finding in my project: "${e.title}" (${SEVERITY_LABEL[e.severity]}). Make the code changes yourself, keep the app working, and tell me anything I must do outside the code (dashboard settings, key rotation).`,
  bolt: (e) =>
    `Fix this website security finding in my project: "${e.title}" (${SEVERITY_LABEL[e.severity]}). Edit the files directly, keep every existing feature working, and list any step I must do outside the project (dashboard, key rotation, hosting settings).`,
  cursor: (e) =>
    `Fix this website security finding in this repository: "${e.title}" (${SEVERITY_LABEL[e.severity]}). Search the codebase to find the relevant config and code first, make the smallest correct change, and do not touch unrelated files.`,
  'claude-code': (e) =>
    `Fix this website security finding in this repository: "${e.title}" (${SEVERITY_LABEL[e.severity]}). Inspect the code and hosting config first, make the smallest correct change, then run the verification below and report the result.`,
};

const HOSTING_STEP: Record<FixTool, string> = {
  lovable:
    'First work out how the site is served. Response headers are set by the host, not by React code. If the project deploys through Lovable\'s own hosting and no header configuration is available there, tell me plainly and give me the file to use once I put the site behind a host that supports custom headers (Vercel, Netlify or Cloudflare Pages). Do not claim a header is fixed if only a <meta> tag was added: browsers ignore a <meta> tag for frame-ancestors and for report-only policies.',
  bolt:
    'First work out how the site is served. Response headers are set by the host, not by front-end code. Check for vercel.json, netlify.toml, public/_headers, or a server file, and use the one that matches the deployment. If none applies, tell me plainly and add the right file for the host I will deploy to. A <meta> tag is not an equivalent for frame-ancestors or report-only policies.',
  cursor:
    'First find how the site is served: look for vercel.json, netlify.toml, _headers, next.config.*, a Dockerfile or nginx config, and a server entry such as an Express app. Use the mechanism the project already has and do not add a second one.',
  'claude-code':
    'First find how the site is served: look for vercel.json, netlify.toml, _headers, next.config.*, a Dockerfile or nginx config, and a server entry such as an Express app. Use the mechanism the project already has and do not add a second one.',
};

const VERIFY_INTRO: Record<FixTool, string> = {
  lovable: 'After the change, tell me how to check it:',
  bolt: 'After the change, tell me how to check it:',
  cursor: 'After the change, verify with:',
  'claude-code': 'After the change, run these checks against the deployed URL (or local dev server) and show the output:',
};

/** Deterministic, paste-ready prompt. Pure function of (entry, tool, host). */
export function buildFixPrompt(entry: FixableEntry, tool: FixTool, host?: string): string {
  const lines: string[] = [INTRO[tool](entry), ''];
  if (host) lines.push(`Scanned site: ${host}`, '');
  lines.push(`Why it matters: ${entry.summary}`, '');
  if (entry.headers) lines.push(HOSTING_STEP[tool], '');
  lines.push('Steps:', ...entry.steps.map((step, index) => `${index + 1}. ${step}`));
  if (entry.headers) lines.push('', 'Header to send on every response:', ...entry.headers.map((h) => `${h.name}: ${h.value}`), '', headerSnippets(entry.headers));
  if (entry.notes?.length) lines.push('', 'Cautions:', ...entry.notes.map((note) => `- ${note}`));
  lines.push('', VERIFY_INTRO[tool], ...entry.verify.map((check) => `- ${check}`));
  if (tool === 'claude-code' || tool === 'cursor') {
    lines.push('', 'Replace YOUR-DOMAIN with the real domain. If the Automatic QA MCP server is available, call scan_url again afterwards and confirm this finding is gone.');
  }
  return lines.join('\n');
}
