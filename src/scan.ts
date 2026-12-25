import { fetchGrade, fetchLeaks, type ClientOptions, type GradeResult, type LeakResult } from './api.js';
import { HEADER_LABEL_TO_ID, findEntry, type Severity } from './catalog.js';
import { normalizeHost } from './host.js';
import { monitorUrl, publicBase, reportUrl } from './links.js';
import { scanNextStep } from './next-step.js';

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
  /** What this free check covered and, when it found something to fix, what the paid audit adds. */
  audit: string;
  limits: string;
}

const ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

export const LIMITS =
  'Automated, non-destructive check of the homepage only: 7 response security headers plus a scan of the JavaScript the homepage loads for exposed API keys and source maps. It is not a penetration test and does not prove the site is secure.';

export function summarize(grade: GradeResult, leaks: LeakResult | null, leakNote?: string, options: ClientOptions = {}): ScanSummary {
  const baseUrl = publicBase(options);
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
  const leakCheck: ScanSummary['leakCheck'] = leaks
    ? { ran: true, filesScanned: leaks.filesScanned, truncated: leaks.truncated }
    : { ran: false, ...(leakNote ? { note: leakNote } : {}) };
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
    leakCheck,
    reportUrl: reportUrl(grade.host, baseUrl, options.attribution),
    monitorUrl: monitorUrl(grade.host, baseUrl, options.attribution),
    nextStep:
      'This check covers the homepage once. To re-check the whole site in a real browser after every deploy (broken pages, JavaScript errors, mobile layout, screenshots), create a free workspace with monitorUrl.',
    audit: scanNextStep({ findings, leakCheck }, grade.host, options),
    limits: LIMITS,
  };
}

/** Runs the header grade and the exposed-keys check; a failing key check degrades to a note, not an error. */
export async function scanUrl(url: string, options: ClientOptions = {}): Promise<ScanSummary> {
  const host = normalizeHost(url);
  const [grade, leaks] = await Promise.allSettled([fetchGrade(host, options), fetchLeaks(host, options)]);
  if (grade.status === 'rejected') throw grade.reason;
  const note = leaks.status === 'rejected' ? (leaks.reason instanceof Error ? leaks.reason.message : 'The exposed-keys check failed.') : undefined;
  return summarize(grade.value, leaks.status === 'fulfilled' ? leaks.value : null, note, options);
}
