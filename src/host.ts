import { isIP } from 'node:net';

const HOST = /^(?=.{1,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const RESERVED = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|example)$/;

export class InputError extends Error {}

/**
 * Client-side guard, mirroring the grader's own validation (apps/web/site-grade.mjs). The server re-checks
 * everything, including DNS results and redirects; this only refuses obviously unsafe input early so the
 * tool never sends loopback, private, metadata or credential-bearing targets anywhere.
 * Accepts "example.com" or "https://example.com/any/path"; returns a bare lowercase hostname.
 */
export function normalizeHost(input: unknown): string {
  if (typeof input !== 'string') throw new InputError('url must be a string');
  let value = input.trim().toLowerCase();
  if (!value || value.length > 300) throw new InputError('Provide a public website address, like example.com.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(value)) value = `https://${value}`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new InputError('Not a valid URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new InputError('Only http and https URLs can be scanned.');
  if (url.username || url.password) throw new InputError('URLs with credentials are refused.');
  if (url.port) throw new InputError('Custom ports are refused: only standard public websites can be scanned.');
  const host = url.hostname.replace(/\.$/, '');
  // new URL() turns decimal/hex/octal IPv4 forms (http://2130706433) into dotted quads, so isIP catches them.
  if (isIP(host) || host.startsWith('[')) throw new InputError('IP addresses are refused: use a public hostname.');
  if (!HOST.test(host) || RESERVED.test(host)) throw new InputError('Provide a public hostname, like example.com.');
  return host;
}
