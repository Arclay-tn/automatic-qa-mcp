import { DEFAULT_BASE_URL, resolveBaseUrl, type Attribution, type ClientOptions } from './api.js';

export type ToolName = 'scan_url' | 'explain_finding' | 'fix_prompt';

const DEFAULT_ATTRIBUTION: Attribution = { source: 'mcp', medium: 'stdio' };

function withUtm(url: URL, attribution: Attribution, campaign: string): string {
  url.searchParams.set('utm_source', attribution.source);
  url.searchParams.set('utm_medium', attribution.medium);
  url.searchParams.set('utm_campaign', campaign);
  return url.href;
}

export function reportUrl(host: string, baseUrl = DEFAULT_BASE_URL, attribution: Attribution = DEFAULT_ATTRIBUTION): string {
  const url = new URL('/tools/website-security-grade', baseUrl);
  url.searchParams.set('host', host);
  return withUtm(url, attribution, 'scan_url');
}

/** Signup link that carries the scanned site into the first project (apps/web reads ?site=). */
export function monitorUrl(host: string, baseUrl = DEFAULT_BASE_URL, attribution: Attribution = DEFAULT_ATTRIBUTION): string {
  const url = new URL('/signup', baseUrl);
  url.searchParams.set('site', `https://${host}`);
  return withUtm(url, attribution, 'monitor');
}

/** Order page of the one-off audit, for the scanned site when it is known. The campaign is the tool whose answer holds the link. */
export function auditUrl(host: string | undefined, tool: ToolName, baseUrl = DEFAULT_BASE_URL): string {
  const url = new URL('/audit', baseUrl);
  if (host) url.searchParams.set('site', host);
  return withUtm(url, { source: 'mcp', medium: 'tool' }, tool);
}

/** Links shown to the user use the public site, never the loopback address the server itself calls. */
export const publicBase = (options: ClientOptions): string | undefined =>
  options.publicUrl ? new URL(options.publicUrl).origin : options.baseUrl ? resolveBaseUrl(options.baseUrl) : undefined;
