import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, HEADER_LABEL_TO_ID, findEntry } from './catalog.js';
import { hasFreeFix } from './handlers.js';
import { buildFixPrompt, TOOLS } from './prompts.js';

const entry = (id: string) => {
  const found = findEntry(id);
  if (!found || !hasFreeFix(found)) throw new Error(`no free fix for ${id}`);
  return found;
};

describe('fix prompt snapshots', () => {
  it('HSTS, lovable', () => expect(buildFixPrompt(entry('header.hsts'), 'lovable')).toMatchSnapshot());
  it('Supabase RLS, cursor', () => expect(buildFixPrompt(entry('leak.supabase_anon'), 'cursor')).toMatchSnapshot());
  it('service_role, bolt', () => expect(buildFixPrompt(entry('leak.supabase_service_role'), 'bolt')).toMatchSnapshot());
});

describe('fix prompt correctness', () => {
  it('HSTS has no preload or includeSubDomains by default', () => {
    expect(entry('header.hsts').headers?.[0].value).toBe('max-age=31536000');
  });
  it('RLS guidance includes the check query and enable statement', () => {
    const text = buildFixPrompt(entry('leak.supabase_anon'), 'lovable');
    expect(text).toContain('not rowsecurity');
    expect(text).toContain('enable row level security');
    expect(text).toContain('security_invoker');
  });
  it('every entry builds for every tool, deterministically', () => {
    for (const e of CATALOG.filter(hasFreeFix)) {
      for (const tool of TOOLS) {
        const a = buildFixPrompt(e, tool, 'x.example.org');
        expect(a).toBe(buildFixPrompt(e, tool, 'x.example.org'));
        expect(a).toContain(e.title);
        expect(a).toContain('Steps:');
      }
    }
  });
  it('header snippets are consistent with the header value', () => {
    const text = buildFixPrompt(entry('header.hsts'), 'cursor');
    expect(text).toContain('"key": "Strict-Transport-Security"');
    expect(text).toContain('add_header Strict-Transport-Security "max-age=31536000" always;');
  });
  it('the published package holds no paid fix', () => {
    const source = readFileSync(new URL('./catalog.ts', import.meta.url), 'utf8');
    for (const value of ["default-src 'self'", 'nosniff', "frame-ancestors 'self'", 'strict-origin-when-cross-origin', 'camera=()', 'same-origin-allow-popups', 'productionBrowserSourceMaps']) expect(source).not.toContain(value);
    expect(CATALOG.filter((item) => !item.steps).map((item) => item.id).sort()).toEqual(['header.coop', 'header.csp', 'header.frame-protection', 'header.permissions-policy', 'header.referrer-policy', 'header.x-content-type-options', 'source-maps']);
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
