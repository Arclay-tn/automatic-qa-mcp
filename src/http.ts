import type { IncomingMessage, ServerResponse } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { ClientOptions } from './api.js';
import { createServer } from './server.js';

export const MAX_REQUEST_BYTES = 64 * 1024;
/** Rate limits count requests, so one request may not carry hundreds of tool calls. Newer protocol versions have no batches. */
export const MAX_BATCH_MESSAGES = 10;

export interface HttpOptions extends ClientOptions {
  /** Called once per JSON-RPC message with its method and, for tools/call, the tool name (for logs and counters). */
  onMessage?: (method: string, tool?: string) => void;
}

class BodyError extends Error {
  constructor(
    readonly status: number,
    readonly code: number,
    message: string
  ) {
    super(message);
  }
}

function rpcError(response: ServerResponse, status: number, code: number, message: string, headers: Record<string, string> = {}): void {
  if (response.headersSent) return;
  response
    .writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers })
    .end(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }));
}

/** Reads a JSON body with a hard byte cap; the transport gets the parsed value so it never reads the stream itself. */
export async function readJsonBody(request: IncomingMessage, limit = MAX_REQUEST_BYTES): Promise<unknown> {
  const declared = Number(request.headers['content-length'] ?? 0);
  if (declared > limit) throw new BodyError(413, -32600, 'Request body too large.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buffer.length;
    if (size > limit) throw new BodyError(413, -32600, 'Request body too large.');
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BodyError(400, -32700, 'Parse error: the body is not valid JSON.');
  }
}

function describeMessages(body: unknown, onMessage: HttpOptions['onMessage']): void {
  if (!onMessage) return;
  for (const message of Array.isArray(body) ? body : [body]) {
    if (!message || typeof message !== 'object') continue;
    const { method, params } = message as { method?: unknown; params?: { name?: unknown } };
    if (typeof method !== 'string') continue;
    const tool = method === 'tools/call' && typeof params?.name === 'string' ? params.name.slice(0, 64) : undefined;
    onMessage(method.slice(0, 64), tool);
  }
}

/**
 * Stateless Streamable HTTP endpoint (MCP 2025-06-18+): every POST gets a fresh server and transport, so no session
 * state is kept between requests and any replica can answer. GET (server-initiated stream) and DELETE (session end)
 * have no meaning without sessions and answer 405.
 */
export async function handleMcpHttpRequest(request: IncomingMessage, response: ServerResponse, options: HttpOptions = {}): Promise<void> {
  if (request.method !== 'POST') {
    rpcError(response, 405, -32000, 'Method not allowed: this MCP server is stateless, send JSON-RPC messages with POST.', { allow: 'POST, OPTIONS' });
    return;
  }
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    // Close the connection after a refusal so a client cannot keep streaming an oversized body on it.
    response.setHeader('connection', 'close');
    if (error instanceof BodyError) rpcError(response, error.status, error.code, error.message);
    else rpcError(response, 400, -32600, 'The request body could not be read.');
    return;
  }
  if (Array.isArray(body) && body.length > MAX_BATCH_MESSAGES) {
    rpcError(response, 400, -32600, `Send at most ${MAX_BATCH_MESSAGES} messages in one request.`);
    return;
  }
  describeMessages(body, options.onMessage);
  const server = createServer(options);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  response.on('close', () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(request, response, body);
  } catch {
    rpcError(response, 500, -32603, 'Internal error.');
  }
}
