import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, CSP_REPORT_ONLY_VALUE, HEADER_LABEL_TO_ID, findEntry } from './catalog.js';
import { buildFixPrompt, TOOLS } from './prompts.js';

const entry = (id: string) => {
  const found = findEntry(id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

describe('fix prompt snapshots', () => {
  it('CSP, claude-code', () => expect(buildFixPrompt(entry('header.csp'), 'claude-code', 'demo.example.org')).toMatchSnapshot());
  it('HSTS, lovable', () => expect(buildFixPrompt(entry('header.hsts'), 'lovable')).toMatchSnapshot());
  it('Supabase RLS, cursor', () => expect(buildFixPrompt(entry('leak.supabase_anon'), 'cursor')).toMatchSnapshot());
  it('service_role, bolt', () => expect(buildFixPrompt(entry('leak.supabase_service_role'), 'bolt')).toMatchSnapshot());
  it('source maps, claude-code', () => expect(buildFixPrompt(entry('source-maps'), 'claude-code')).toMatchSnapshot());
  it('frame protection, lovable', () => expect(buildFixPrompt(entry('header.frame-protection'), 'lovable')).toMatchSnapshot());
});

describe('fix prompt correctness', () => {
  it('CSP is report-only first and never ships frame-ancestors in the report-only value', () => {
    const csp = entry('header.csp');
    expect(csp.headers?.[0].name).toBe('Content-Security-Policy-Report-Only');
    expect(CSP_REPORT_ONLY_VALUE).not.toMatch(/frame-ancestors/);
    expect(CSP_REPORT_ONLY_VALUE).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/);
    expect(buildFixPrompt(csp, 'cursor')).toMatch(/rename the header to Content-Security-Policy/);
  });
  it('HSTS has no preload or includeSubDomains by default', () => {
    expect(entry('header.hsts').headers?.[0].value).toBe('max-age=31536000');
  });
  it('frame protection uses the CSP directive, which needs a header', () => {
    expect(entry('header.frame-protection').headers?.[0]).toEqual({ name: 'Content-Security-Policy', value: "frame-ancestors 'self'" });
  });
  it('RLS guidance includes the check query and enable statement', () => {
    const text = buildFixPrompt(entry('leak.supabase_anon'), 'lovable');
    expect(text).toContain('not rowsecurity');
    expect(text).toContain('enable row level security');
    expect(text).toContain('security_invoker');
  });
  it('source maps guidance names the framework settings', () => {
    const text = buildFixPrompt(entry('source-maps'), 'bolt');
    expect(text).toMatch(/build\.sourcemap/);
    expect(text).toMatch(/productionBrowserSourceMaps/);
  });
  it('every entry builds for every tool, deterministically', () => {
    for (const e of CATALOG) {
      for (const tool of TOOLS) {
        const a = buildFixPrompt(e, tool, 'x.example.org');
        expect(a).toBe(buildFixPrompt(e, tool, 'x.example.org'));
        expect(a).toContain(e.title);
        expect(a).toContain('Steps:');
      }
    }
  });
  it('header snippets are consistent with the header value', () => {
    const text = buildFixPrompt(entry('header.referrer-policy'), 'cursor');
    expect(text).toContain('"key": "Referrer-Policy"');
    expect(text).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(text).toContain('add_header Referrer-Policy "strict-origin-when-cross-origin" always;');
  });
});

// The grader sources live in the Automatic QA monorepo; this standalone mirror skips the sync check.
describe.skipIf(!existsSync(new URL('../../../apps/web/site-grade.mjs', import.meta.url)))('catalog stays in sync with the grader', () => {
  it('has an entry for every exposed-key detector in apps/web/site-leaks.mjs', () => {
    const source = readFileSync(new URL('../../../apps/web/site-leaks.mjs', import.meta.url), 'utf8');
    const block = source.slice(source.indexOf('export const DETECTORS'), source.indexOf('const SEVERITY_ORDER'));
    const ids = [...block.matchAll(/\bid: '([a-z_]+)'/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(11);
    for (const id of ids) expect(findEntry(`leak.${id}`), id).toBeDefined();
  });
  it('maps every grader header label', () => {
    const source = readFileSync(new URL('../../../apps/web/site-grade.mjs', import.meta.url), 'utf8');
    const labels = [...source.matchAll(/\['([^']+)', (?:Boolean\(|frameProtection)/g)].map((m) => m[1]);
    expect(labels).toHaveLength(7);
    for (const label of labels) expect(findEntry(HEADER_LABEL_TO_ID[label]), label).toBeDefined();
  });
});
