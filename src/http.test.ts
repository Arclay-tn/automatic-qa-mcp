import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { handleMcpHttpRequest, MAX_BATCH_MESSAGES, MAX_REQUEST_BYTES, type HttpOptions } from './http.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const grade = {
  host: 'demo.example.org',
  finalHost: 'demo.example.org',
  https: true,
  status: 200,
  score: 6,
  present: ['Strict-Transport-Security'],
  missing: ['Content-Security-Policy'],
  percentile: 80,
  headers: {},
};
const leaks = { host: 'demo.example.org', filesScanned: 1, critical: 0, sourceMaps: 0, truncated: false, findings: [] };

let server: Server | undefined;
afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

async function start(options: HttpOptions): Promise<string> {
  server = createHttpServer((request, response) => void handleMcpHttpRequest(request, response, options));
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}/mcp`;
}

describe('remote MCP endpoint', () => {
  it('lists the tools and runs scan_url with public links, attribution and forwarded headers', async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      seen.push({ url: String(url), headers: init?.headers as Record<string, string> });
      return String(url).includes('/api/grade') ? json(grade) : json(leaks);
    }) as unknown as typeof fetch;
    const messages: string[] = [];
    const endpoint = await start({
      baseUrl: 'http://127.0.0.1:9',
      publicUrl: 'https://automatic-qa.arclay.tn',
      headers: { 'x-real-ip': '203.0.113.9' },
      attribution: { source: 'mcp', medium: 'remote' },
      fetchImpl,
      onMessage: (method, tool) => messages.push(tool ? `${method}:${tool}` : method),
    });
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint)));
    const tools = await client.listTools();
    expect(tools.tools.map((tool) => tool.name).sort()).toEqual(['explain_finding', 'fix_prompt', 'scan_url']);
    const result = await client.callTool({ name: 'scan_url', arguments: { url: 'demo.example.org' } });
    await client.close();
    const summary = JSON.parse((result.content as { text: string }[])[0].text);
    expect(summary.score).toBe(6);
    expect(summary.reportUrl).toBe(
      'https://automatic-qa.arclay.tn/tools/website-security-grade?host=demo.example.org&utm_source=mcp&utm_medium=remote&utm_campaign=scan_url'
    );
    expect(summary.audit).toContain('https://automatic-qa.arclay.tn/audit?site=demo.example.org&utm_source=mcp&utm_medium=tool&utm_campaign=scan_url');
    expect(summary.monitorUrl).toContain('https://automatic-qa.arclay.tn/signup?site=https%3A%2F%2Fdemo.example.org&utm_source=mcp&utm_medium=remote');
    expect(seen.every((call) => call.url.startsWith('http://127.0.0.1:9/api/'))).toBe(true);
    expect(seen.every((call) => call.headers['x-real-ip'] === '203.0.113.9')).toBe(true);
    expect(messages).toContain('initialize');
    expect(messages).toContain('tools/call:scan_url');
  });

  it('answers GET with 405 and keeps no session', async () => {
    const endpoint = await start({});
    const response = await fetch(endpoint);
    expect(response.status).toBe(405);
    expect(response.headers.get('mcp-session-id')).toBeNull();
    expect(((await response.json()) as { error: { code: number } }).error.code).toBe(-32000);
  });

  it('refuses a batch that would hide many tool calls behind one request', async () => {
    const messages: string[] = [];
    const endpoint = await start({ onMessage: (method) => messages.push(method) });
    const body = JSON.stringify(Array.from({ length: MAX_BATCH_MESSAGES + 1 }, (_, id) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'scan_url', arguments: { url: 'example.org' } } })));
    const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body });
    expect(response.status).toBe(400);
    expect(messages).toEqual([]);
  });

  it('refuses oversized and malformed bodies with JSON-RPC errors', async () => {
    const endpoint = await start({});
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    const big = await fetch(endpoint, { method: 'POST', headers, body: 'x'.repeat(MAX_REQUEST_BYTES + 1) });
    expect(big.status).toBe(413);
    const bad = await fetch(endpoint, { method: 'POST', headers, body: '{not json' });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { code: number } }).error.code).toBe(-32700);
  });
});
