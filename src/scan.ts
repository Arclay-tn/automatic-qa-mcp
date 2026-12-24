import { fetchGrade, fetchLeaks, resolveBaseUrl, type Attribution, type ClientOptions, type GradeResult, type LeakResult } from './api.js';
import { HEADER_LABEL_TO_ID, findEntry, type Severity } from './catalog.js';
import { normalizeHost } from './host.js';

export interface ScanFinding {
  id: string;
  title: string;
  severity: Severity;
  detail?: string;
}

export interface ScanSummary {
  host: string;
  finalHost: string;
  https: boolean;
  score: number;
  scoreOutOf: 7;
  percentile: number;
  headersPresent: string[];
  headersMissing: string[];
  findings: ScanFinding[];
  leakCheck: { ran: boolean; filesScanned?: number; truncated?: boolean; note?: string };
  reportUrl: string;
  /** Free workspace that keeps checking this site after every deploy, prefilled with the scanned site. */
  monitorUrl: string;
  nextStep: string;
  limits: string;
}

const ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

export const LIMITS =
  'Automated, non-destructive check of the homepage only: 7 response security headers plus a scan of the JavaScript the homepage loads for exposed API keys and source maps. It is not a penetration test and does not prove the site is secure.';

const DEFAULT_ATTRIBUTION: Attribution = { source: 'mcp', medium: 'stdio' };

function withUtm(url: URL, attribution: Attribution, campaign: string): string {
  url.searchParams.set('utm_source', attribution.source);
  url.searchParams.set('utm_medium', attribution.medium);
  url.searchParams.set('utm_campaign', campaign);
  return url.href;
}

export function reportUrl(host: string, baseUrl = 'https://automatic-qa.arclay.tn', attribution: Attribution = DEFAULT_ATTRIBUTION): string {
  const url = new URL('/tools/website-security-grade', baseUrl);
  url.searchParams.set('host', host);
  return withUtm(url, attribution, 'scan_url');
}

/** Signup link that carries the scanned site into the first project (apps/web reads ?site=). */
export function monitorUrl(host: string, baseUrl = 'https://automatic-qa.arclay.tn', attribution: Attribution = DEFAULT_ATTRIBUTION): string {
  const url = new URL('/signup', baseUrl);
  url.searchParams.set('site', `https://${host}`);
  return withUtm(url, attribution, 'monitor');
}

/** Order page of the one-off audit, for the scanned site when it is known. */
export function auditUrl(host: string | undefined, baseUrl = 'https://automatic-qa.arclay.tn'): string {
  const url = new URL('/audit', baseUrl);
  if (host) url.searchParams.set('site', host);
  url.searchParams.set('source', 'mcp');
  return url.href;
}

/** Links shown to the user use the public site, never the loopback address the server itself calls. */
export const publicBase = (options: ClientOptions): string | undefined =>
  options.publicUrl ? new URL(options.publicUrl).origin : options.baseUrl ? resolveBaseUrl(options.baseUrl) : undefined;

export function summarize(grade: GradeResult, leaks: LeakResult | null, leakNote?: string, baseUrl?: string, attribution?: Attribution): ScanSummary {
  const findings: ScanFinding[] = [];
  const add = (id: string, detail?: string) => {
    const entry = findEntry(id);
    if (entry) findings.push({ id, title: entry.title, severity: entry.severity, ...(detail ? { detail } : {}) });
  };
  if (!grade.https) add('https.missing');
  for (const label of grade.missing) {
    const id = HEADER_LABEL_TO_ID[label];
    const cover = grade.covered?.find((item) => item.header === label);
    if (id && cover) findings.push({ id, title: cover.by === 'meta' ? `${label} is set in a <meta> tag, not as a header` : `${label} is not sent, but browsers already use HTTPS for this address (preload list)`, severity: 'info' });
    else if (id) add(id);
  }
  if (leaks) {
    for (const leak of leaks.findings) {
      const id = `leak.${leak.id}`;
      if (findEntry(id)) add(id, leak.find);
      else findings.push({ id, title: leak.label, severity: leak.severity === 'critical' ? 'critical' : leak.severity === 'high' ? 'high' : 'info', detail: leak.advice });
    }
    if (leaks.sourceMaps > 0) add('source-maps', `${leaks.sourceMaps} JavaScript file(s) reference a source map.`);
  }
  findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || a.id.localeCompare(b.id));
  return {
    host: grade.host,
    finalHost: grade.finalHost,
    https: grade.https,
    score: grade.score,
    scoreOutOf: 7,
    percentile: grade.percentile,
    headersPresent: grade.present,
    headersMissing: grade.missing,
    findings,
    leakCheck: leaks
      ? { ran: true, filesScanned: leaks.filesScanned, truncated: leaks.truncated }
      : { ran: false, ...(leakNote ? { note: leakNote } : {}) },
    reportUrl: reportUrl(grade.host, baseUrl, attribution),
    monitorUrl: monitorUrl(grade.host, baseUrl, attribution),
    nextStep:
      'This check covers the homepage once. To re-check the whole site in a real browser after every deploy (broken pages, JavaScript errors, mobile layout, screenshots), create a free workspace with monitorUrl.',
    limits: LIMITS,
  };
}

/** Runs the header grade and the exposed-keys check; a failing key check degrades to a note, not an error. */
export async function scanUrl(url: string, options: ClientOptions = {}): Promise<ScanSummary> {
  const host = normalizeHost(url);
  const [grade, leaks] = await Promise.allSettled([fetchGrade(host, options), fetchLeaks(host, options)]);
  if (grade.status === 'rejected') throw grade.reason;
  const note = leaks.status === 'rejected' ? (leaks.reason instanceof Error ? leaks.reason.message : 'The exposed-keys check failed.') : undefined;
  return summarize(grade.value, leaks.status === 'fulfilled' ? leaks.value : null, note, publicBase(options), options.attribution);
}
