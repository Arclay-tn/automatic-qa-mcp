import { describe, expect, it, vi } from 'vitest';
import { ApiError, fetchGrade, resolveBaseUrl } from './api.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('resolveBaseUrl', () => {
  it('defaults to the public grader', () => expect(resolveBaseUrl(undefined)).toBe('https://automatic-qa.arclay.tn'));
  it('allows https and loopback http', () => {
    expect(resolveBaseUrl('https://grader.example.org/')).toBe('https://grader.example.org');
    expect(resolveBaseUrl('http://127.0.0.1:4173')).toBe('http://127.0.0.1:4173');
  });
  it.each(['http://grader.example.org', 'https://u:p@grader.example.org', 'https://grader.example.org/?x=1', 'ftp://x', 'nope'])(
    'refuses %s',
    (value) => expect(() => resolveBaseUrl(value)).toThrow(ApiError)
  );
});

describe('fetchGrade', () => {
  it('calls /api/grade with the normalized host, no redirects', async () => {
    const fetchImpl = vi.fn(async () => json({ host: 'example.com', score: 0 }));
    await fetchGrade('https://Example.com/path', { fetchImpl: fetchImpl as unknown as typeof fetch });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://automatic-qa.arclay.tn/api/grade?host=example.com');
    expect(init.redirect).toBe('error');
  });

  it('never sends an unsafe target to the network', async () => {
    const fetchImpl = vi.fn();
    await expect(fetchGrade('http://169.254.169.254', { fetchImpl: fetchImpl as unknown as typeof fetch })).rejects.toThrow();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps API errors and network failures', async () => {
    const limited = vi.fn(async () => json({ error: 'rate_limited', message: 'Too many checks from your network. Try again in a minute.' }, 429));
    await expect(fetchGrade('example.com', { fetchImpl: limited as unknown as typeof fetch })).rejects.toMatchObject({ code: 'rate_limited' });
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(fetchGrade('example.com', { fetchImpl: down as unknown as typeof fetch })).rejects.toMatchObject({ code: 'network' });
    const html = vi.fn(async () => new Response('<html>', { status: 200 }));
    await expect(fetchGrade('example.com', { fetchImpl: html as unknown as typeof fetch })).rejects.toMatchObject({ code: 'bad_response' });
  });
});
