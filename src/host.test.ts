import { describe, expect, it } from 'vitest';
import { InputError, normalizeHost } from './host.js';

describe('normalizeHost (SSRF input guard)', () => {
  it('accepts public hostnames and strips path, scheme and case', () => {
    expect(normalizeHost('example.com')).toBe('example.com');
    expect(normalizeHost('HTTPS://Www.Example.COM/a/b?x=1#y')).toBe('www.example.com');
    expect(normalizeHost('http://shop.example.co.uk./')).toBe('shop.example.co.uk');
  });

  it.each([
    'http://localhost',
    'localhost',
    'http://127.0.0.1',
    'http://127.1',
    'http://0.0.0.0',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://10.0.0.5',
    'http://172.16.0.1',
    'http://192.168.1.1',
    'http://169.254.169.254/latest/meta-data/',
    'http://2130706433',
    'http://0x7f000001',
    'http://017700000001',
    'http://metadata.google.internal',
    'http://printer.local',
    'http://router.lan',
    'http://app.corp',
    'http://user:pass@example.com',
    'http://example.com:8080',
    'http://example.com:22',
    'ftp://example.com',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'gopher://example.com',
    'not a url',
    '',
    '   ',
    'a'.repeat(400) + '.com',
  ])('refuses %s', (input) => {
    expect(() => normalizeHost(input)).toThrow(InputError);
  });

  it('refuses non-strings', () => {
    expect(() => normalizeHost(undefined)).toThrow(InputError);
    expect(() => normalizeHost({ host: 'example.com' })).toThrow(InputError);
  });
});
