// Spawns the built stdio server and calls every tool. Default target is the live public grader.
// Usage: node scripts/smoke.mjs [url]   (run `pnpm build` first)
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const target = process.argv[2] ?? 'https://example.com';
const client = new Client({ name: 'smoke', version: '0.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [new URL('../dist/index.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')] }));

const tools = await client.listTools();
console.log('tools:', tools.tools.map((t) => t.name).join(', '));

const scan = await client.callTool({ name: 'scan_url', arguments: { url: target } });
console.log('--- scan_url', scan.isError ? '(error)' : '');
console.log(scan.content[0].text);
if (scan.isError) process.exit(1);
const summary = JSON.parse(scan.content[0].text);
const first = summary.findings[0]?.id ?? 'header.csp';

const explain = await client.callTool({ name: 'explain_finding', arguments: { id: first } });
console.log(`--- explain_finding ${first}`);
console.log(explain.content[0].text.split('\n').slice(0, 8).join('\n'), '\n...');

for (const tool of ['lovable', 'cursor', 'bolt', 'claude-code']) {
  const prompt = await client.callTool({ name: 'fix_prompt', arguments: { finding: first, tool } });
  console.log(`--- fix_prompt ${first} / ${tool}: ${prompt.isError ? 'ERROR' : prompt.content[0].text.length + ' chars'}`);
}

const refused = await client.callTool({ name: 'scan_url', arguments: { url: 'http://169.254.169.254/' } });
console.log('--- scan_url metadata IP refused:', refused.isError === true, '|', refused.content[0].text);
await client.close();
