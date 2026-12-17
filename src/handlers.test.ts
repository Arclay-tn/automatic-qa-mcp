import { describe, expect, it, vi } from 'vitest';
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
  it('accepts a finding object', () => {
    const result = handleFixPrompt({ finding: { id: 'header.csp' }, tool: 'cursor' });
    expect(result.content[0].text).toContain('Content-Security-Policy-Report-Only');
  });
  it('rejects unknown tool and finding', () => {
    expect(handleFixPrompt({ finding: 'header.csp', tool: 'vim' as never }).isError).toBe(true);
    expect(handleFixPrompt({ finding: 'zzz', tool: 'lovable' }).isError).toBe(true);
  });
});
