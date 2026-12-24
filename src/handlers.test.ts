import { describe, expect, it, vi } from 'vitest';
import { CATALOG } from './catalog.js';
import { handleExplainFinding, handleFixPrompt, handleScanUrl } from './handlers.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const grade = {
  host: 'demo.example.org',
  finalHost: 'demo.example.org',
  https: true,
  status: 200,
  score: 2,
  present: ['Strict-Transport-Security', 'X-Content-Type-Options'],
  missing: ['Content-Security-Policy', 'Frame protection', 'Referrer-Policy', 'Permissions-Policy', 'Cross-Origin-Opener-Policy'],
  percentile: 22,
  headers: {},
};
const leaks = {
  host: 'demo.example.org',
  filesScanned: 3,
  critical: 1,
  sourceMaps: 2,
  truncated: false,
  findings: [
    { id: 'supabase_anon', label: 'Supabase anon (public) key', severity: 'info', find: 'x' },
    { id: 'supabase_service_role', label: 'Supabase service_role key', severity: 'critical', find: 'y' },
  ],
};

function mockFetch(routes: { grade?: Response; leaks?: Response }) {
  return vi.fn(async (url: string) => (String(url).includes('/api/grade') ? routes.grade : routes.leaks)) as unknown as typeof fetch;
}

describe('scan_url handler', () => {
  it('summarizes score, ordered findings and the report link', async () => {
    const result = await handleScanUrl({ url: 'https://demo.example.org/x' }, { fetchImpl: mockFetch({ grade: json(grade), leaks: json(leaks) }) });
    expect(result.isError).toBeUndefined();
    const summary = JSON.parse(result.content[0].text);
    expect(summary.score).toBe(2);
    expect(summary.scoreOutOf).toBe(7);
    expect(summary.reportUrl).toBe(
      'https://automatic-qa.arclay.tn/tools/website-security-grade?host=demo.example.org&utm_source=mcp&utm_medium=stdio&utm_campaign=scan_url'
    );
    expect(summary.monitorUrl).toBe(
      'https://automatic-qa.arclay.tn/signup?site=https%3A%2F%2Fdemo.example.org&utm_source=mcp&utm_medium=stdio&utm_campaign=monitor'
    );
    const ids = summary.findings.map((f: { id: string }) => f.id);
    expect(ids[0]).toBe('leak.supabase_service_role');
    expect(ids).toEqual(
      expect.arrayContaining(['header.csp', 'header.frame-protection', 'header.referrer-policy', 'header.permissions-policy', 'header.coop', 'leak.supabase_anon', 'source-maps'])
    );
    expect(ids).not.toContain('header.hsts');
    expect(summary.limits).toMatch(/not a penetration test/);
  });

  it('does not call a policy missing when the page sets it or browsers preload it', async () => {
    const covered = [{ header: 'Content-Security-Policy', by: 'meta' }];
    const result = await handleScanUrl({ url: 'demo.example.org' }, { fetchImpl: mockFetch({ grade: json({ ...grade, covered }), leaks: json(leaks) }) });
    const csp = JSON.parse(result.content[0].text).findings.find((f: { id: string }) => f.id === 'header.csp');
    expect(csp).toEqual({ id: 'header.csp', title: 'Content-Security-Policy is set in a <meta> tag, not as a header', severity: 'info' });
  });

  it('flags a non-HTTPS homepage', async () => {
    const result = await handleScanUrl({ url: 'demo.example.org' }, { fetchImpl: mockFetch({ grade: json({ ...grade, https: false }), leaks: json({ ...leaks, findings: [], sourceMaps: 0 }) }) });
    expect(JSON.parse(result.content[0].text).findings.map((f: { id: string }) => f.id)).toContain('https.missing');
  });

  it('degrades when only the key check fails', async () => {
    const result = await handleScanUrl(
      { url: 'demo.example.org' },
      { fetchImpl: mockFetch({ grade: json(grade), leaks: json({ error: 'rate_limited', message: 'Too many checks from your network. Try again in a minute.' }, 429) }) }
    );
    const summary = JSON.parse(result.content[0].text);
    expect(summary.leakCheck.ran).toBe(false);
    expect(summary.leakCheck.note).toMatch(/Too many checks/);
    expect(summary.score).toBe(2);
  });

  it('returns an error result when the grade fails', async () => {
    const result = await handleScanUrl({ url: 'demo.example.org' }, { fetchImpl: mockFetch({ grade: json({ error: 'dns', message: 'That domain does not resolve.' }, 422), leaks: json({}, 422) }) });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('That domain does not resolve.');
  });

  it('refuses private targets without any request', async () => {
    const fetchImpl = vi.fn();
    for (const url of ['http://localhost:3000', 'http://169.254.169.254/', 'http://10.1.2.3', 'http://[::1]']) {
      const result = await handleScanUrl({ url }, { fetchImpl: fetchImpl as unknown as typeof fetch });
      expect(result.isError).toBe(true);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('explain_finding handler', () => {
  it('explains a known id', () => {
    const text = handleExplainFinding({ id: 'header.hsts' }).content[0].text;
    expect(text).toContain('Strict-Transport-Security: max-age=31536000');
  });
  it('lists known ids for an unknown id', () => {
    const result = handleExplainFinding({ id: 'nope' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('header.csp');
  });
});

describe('fix_prompt handler', () => {
  it('accepts a finding object and gives the complete free fix for keys, missing HTTPS and the one header example', () => {
    expect(handleFixPrompt({ finding: { id: 'header.hsts' }, tool: 'cursor' }).content[0].text).toContain('Strict-Transport-Security: max-age=31536000');
    expect(handleFixPrompt({ finding: 'https.missing', tool: 'cursor' }).content[0].text).toContain('Steps:');
    for (const entry of CATALOG.filter((item) => item.id.startsWith('leak.'))) expect(handleFixPrompt({ finding: entry.id, tool: 'bolt' }).content[0].text, entry.id).toContain('Steps:');
  });
  it('says plainly that another fix is paid, links the audit for the scanned site and the free guide, and shows no fix', () => {
    const options = { baseUrl: 'http://127.0.0.1:42351', publicUrl: 'https://automatic-qa.arclay.tn' };
    for (const id of ['header.csp', 'header.frame-protection', 'source-maps']) {
      const result = handleFixPrompt({ finding: id, tool: 'cursor', host: 'demo.example.org' }, options);
      const text = result.content[0].text;
      expect(result.isError).toBeUndefined();
      expect(text).toContain('part of the paid one-off audit');
      expect(text).toContain('https://automatic-qa.arclay.tn/audit?');
      expect(text.includes('https://automatic-qa.arclay.tn/guides/security-headers')).toBe(id !== 'source-maps');
      expect(text).not.toMatch(/Steps:|add_header|default-src|127\.0\.0\.1/);
      expect(handleExplainFinding({ id }, options).content[0].text).not.toMatch(/How to fix:|default-src/);
    }
  });
  it('puts only a public hostname in the link', () => {
    expect(handleFixPrompt({ finding: 'header.csp', tool: 'cursor', host: 'my-app.lovable.app' }).content[0].text).toContain('site=my-app.lovable.app');
    expect(handleFixPrompt({ finding: 'header.csp', tool: 'cursor', host: 'http://169.254.169.254/' }).content[0].text).not.toContain('169.254');
  });
  it('rejects unknown tool and finding', () => {
    expect(handleFixPrompt({ finding: 'header.csp', tool: 'vim' as never }).isError).toBe(true);
    expect(handleFixPrompt({ finding: 'zzz', tool: 'lovable' }).isError).toBe(true);
  });
});
