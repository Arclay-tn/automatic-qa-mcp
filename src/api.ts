import { normalizeHost } from './host.js';

export const DEFAULT_BASE_URL = 'https://automatic-qa.arclay.tn';
const MAX_BODY = 1_000_000;

export interface GradeResult {
  host: string;
  finalHost: string;
  https: boolean;
  status: number;
  score: number;
  present: string[];
  missing: string[];
  percentile: number;
  headers: Record<string, unknown>;
  /** Absent headers whose job is partly done by a <meta> tag or by the HSTS preload list. */
  covered?: { header: string; by: 'meta' | 'preload' }[];
  benchmark?: { sites: number; average: number; measuredOn: string };
}

export interface LeakFinding {
  id: string;
  label: string;
  severity: 'critical' | 'high' | 'info';
  find?: string;
  advice?: string;
  [key: string]: unknown;
}

export interface LeakResult {
  host: string;
  filesScanned: number;
  findings: LeakFinding[];
  critical: number;
  sourceMaps: number;
  truncated: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
  }
}

export interface Attribution {
  /** utm_source on every public link the tools return, e.g. "mcp". */
  source: string;
  /** utm_medium, e.g. "stdio" or "remote". */
  medium: string;
}

export interface ClientOptions {
  /** Grader origin the tools call. */
  baseUrl?: string;
  /** Public origin used in links returned to the user; defaults to baseUrl. Lets a server call the grader over loopback. */
  publicUrl?: string;
  /** Extra request headers sent to the grader (the remote endpoint forwards the caller's address for rate limits). */
  headers?: Record<string, string>;
  attribution?: Attribution;
  /** Price of the one-off audit as the order page shows it, e.g. "$49". The hosted server passes it; without it no price is named. */
  auditPrice?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** The grader origin must be https (loopback http allowed for local development); no credentials, path or query. */
export function resolveBaseUrl(raw: string | undefined): string {
  const value = raw?.trim() || DEFAULT_BASE_URL;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError('AUTOMATIC_QA_BASE_URL is not a valid URL.', 'config');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new ApiError('AUTOMATIC_QA_BASE_URL must be https (loopback http allowed) without credentials or query.', 'config');
  }
  return url.origin;
}

async function getJson<T>(path: 'grade' | 'leak-check', host: string, options: ClientOptions): Promise<T> {
  const base = resolveBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  const target = `${base}/api/${path}?host=${encodeURIComponent(normalizeHost(host))}`;
  let response: Response;
  try {
    response = await fetchImpl(target, {
      method: 'GET',
      redirect: 'error',
      headers: { ...options.headers, accept: 'application/json', 'user-agent': 'automatic-qa-mcp/0.2 (+https://automatic-qa.arclay.tn)' },
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
    });
  } catch {
    throw new ApiError('The Automatic QA grader could not be reached or timed out.', 'network');
  }
  const text = await response.text();
  if (text.length > MAX_BODY) throw new ApiError('The grader response was unexpectedly large.', 'bad_response');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(`The grader returned a non-JSON response (HTTP ${response.status}).`, 'bad_response');
  }
  if (!response.ok) {
    const error = body as { error?: string; message?: string };
    throw new ApiError(error.message ?? `The grader refused the request (HTTP ${response.status}).`, error.error ?? 'failed');
  }
  return body as T;
}

export const fetchGrade = (host: string, options: ClientOptions = {}) => getJson<GradeResult>('grade', host, options);
export const fetchLeaks = (host: string, options: ClientOptions = {}) => getJson<LeakResult>('leak-check', host, options);
