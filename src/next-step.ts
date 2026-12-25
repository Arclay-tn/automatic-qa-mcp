import type { ClientOptions } from './api.js';
import { auditUrl, publicBase, type ToolName } from './links.js';

/** Pages of the full scan of the paid audit. */
export const AUDIT_PAGES = 50;

export const auditName = (options: ClientOptions): string => `paid one-off audit${options.auditPrice ? ` (${options.auditPrice})` : ''}`;

/** What the audit adds, as the order page says it, with the tracked link for this tool. */
export const auditAdds = (tool: ToolName, host: string | undefined, options: ClientOptions): string =>
  `scans up to ${AUDIT_PAGES} pages in a real browser once you show that the site is yours, and gives a fix and a prompt for every finding: ${auditUrl(host, tool, publicBase(options))}`;

/** One next step after a free result: what the result covered, then what the audit adds. */
export const auditNextStep = (covered: string, tool: ToolName, host: string | undefined, options: ClientOptions): string =>
  `${covered} The ${auditName(options)} ${auditAdds(tool, host, options)}`;

export interface ScanCoverage {
  findings: readonly { severity: string }[];
  leakCheck: { ran: boolean; truncated?: boolean };
}

/** After a scan. When nothing needs a fix it says only that, and names what was not checked; there is no offer then. */
export function scanNextStep(scan: ScanCoverage, host: string, options: ClientOptions): string {
  if (scan.findings.some((finding) => finding.severity !== 'info'))
    return auditNextStep('This free check read the homepage only.', 'scan_url', host, options);
  // A note (a public key, a header that is handled in another way) can still need a look, so it is not "nothing".
  const found = scan.findings.length ? 'has only notes for the homepage, listed in findings' : 'found nothing to fix on the homepage';
  if (!scan.leakCheck.ran) return `The header check ${found}. The check for exposed keys did not run, so try again later.`;
  if (scan.leakCheck.truncated) return `This free check ${found}. It did not read all of the JavaScript, so a key in the rest would not show here.`;
  return `This free check ${found}.`;
}
