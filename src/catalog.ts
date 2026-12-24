export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface HeaderFix {
  name: string;
  value: string;
}

export interface CatalogEntry {
  id: string;
  title: string;
  severity: Severity;
  /** What it is and why it matters, plain language. */
  summary: string;
  /**
   * Ordered fix steps, tool independent. Only for findings whose fix is free: this package is public, so a paid fix must
   * not be in it. Those stay on the server.
   */
  steps?: string[];
  /** Response headers to add; snippets for each hosting style are generated from this single source. */
  headers?: HeaderFix[];
  /** Extra text appended to the fix prompt (SQL, cautions). */
  notes?: string[];
  /** How to confirm the fix. */
  verify: string[];
}

const headerEntry = (
  id: string,
  title: string,
  severity: Severity,
  summary: string,
  header: HeaderFix,
  steps: string[],
  notes: string[] = []
): CatalogEntry => ({
  id,
  title,
  severity,
  summary,
  headers: [header],
  steps,
  notes,
  verify: [`curl -sI https://YOUR-DOMAIN/ | grep -i '^${header.name}:'`, 'Re-run the Automatic QA scan: this finding should disappear.'],
});

/** A header whose fix is part of the paid audit: what it is, why it matters and how to see that it is there. */
const describedHeader = (id: string, title: string, severity: Severity, summary: string, header: string): CatalogEntry => ({
  id,
  title,
  severity,
  summary,
  verify: [`curl -sI https://YOUR-DOMAIN/ | grep -i '^${header}:'`, 'Re-run the Automatic QA scan: this finding should disappear.'],
});

const LEAK_VERIFY = [
  'Search the built output for the key prefix (for example `grep -r "sk_live_" dist .next build`): no match must remain.',
  'Re-run the Automatic QA scan: the finding should disappear.',
];

const secretLeak = (id: string, title: string, severity: Severity, summary: string, rotate: string): CatalogEntry => ({
  id,
  title,
  severity,
  summary,
  steps: [
    rotate,
    'Treat the old key as compromised: check the provider usage logs for activity you do not recognise, and remove it from git history if it was ever committed.',
    'Find where the key enters the frontend. Variables prefixed VITE_, NEXT_PUBLIC_, REACT_APP_, PUBLIC_ or EXPO_PUBLIC_ are inlined into the browser bundle, and so is anything imported in a client component. Remove the key from those variables.',
    'Move every call that needs the key to server-side code (an API route, server action, serverless or edge function) that reads it from a server-only environment variable. The browser should call your own endpoint, never the provider with the secret.',
    'Redeploy with the new key set only as a server-side environment variable.',
  ],
  verify: LEAK_VERIFY,
});

export const CATALOG: readonly CatalogEntry[] = [
  headerEntry(
    'header.hsts',
    'Missing Strict-Transport-Security (HSTS)',
    'medium',
    'Tells browsers to always use HTTPS for your domain, so a visitor on a hostile network cannot be downgraded to plain HTTP. Only effective on HTTPS responses.',
    { name: 'Strict-Transport-Security', value: 'max-age=31536000' },
    [
      'Confirm the whole site already works over HTTPS and that http:// redirects to https://.',
      'Add the header to every HTTPS response. If you are unsure, deploy with max-age=300 first, confirm nothing breaks, then raise it to 31536000 (one year).',
      'Only add includeSubDomains once every subdomain serves HTTPS. Do not add preload unless you have read the hstspreload.org requirements: browsers keep it for a long time and removal is slow.',
    ]
  ),
  describedHeader(
    'header.csp',
    'Missing Content-Security-Policy',
    'medium',
    'A CSP limits which scripts, styles and connections a page may load, which blunts cross-site scripting and injected third-party code. A wrong policy breaks the site, so introduce it with care.',
    'Content-Security-Policy'
  ),
  describedHeader(
    'header.x-content-type-options',
    'Missing X-Content-Type-Options',
    'low',
    'Stops browsers from guessing a file type (MIME sniffing), which can turn an uploaded text file into executed script.',
    'X-Content-Type-Options'
  ),
  describedHeader(
    'header.frame-protection',
    'No clickjacking protection (frame-ancestors / X-Frame-Options)',
    'medium',
    'Without it any other site can embed yours in an invisible iframe and trick visitors into clicking on it (clickjacking).',
    'Content-Security-Policy'
  ),
  describedHeader(
    'header.referrer-policy',
    'Missing Referrer-Policy',
    'low',
    'Controls how much of the page URL is sent to other sites when a visitor clicks a link or loads a resource. Full URLs can contain tokens or private paths.',
    'Referrer-Policy'
  ),
  describedHeader(
    'header.permissions-policy',
    'Missing Permissions-Policy',
    'low',
    'Lets you switch off powerful browser features (camera, microphone, location) for your page and any embedded third-party frame.',
    'Permissions-Policy'
  ),
  describedHeader(
    'header.coop',
    'Missing Cross-Origin-Opener-Policy',
    'low',
    'Isolates your page from windows opened by or opening it, protecting against cross-window attacks and enabling stronger browser isolation.',
    'Cross-Origin-Opener-Policy'
  ),
  {
    id: 'https.missing',
    title: 'Site does not end on HTTPS',
    severity: 'high',
    summary: 'The homepage was served over plain HTTP after redirects, so traffic and logins can be read or altered on the network.',
    steps: [
      'Enable HTTPS on your host (Vercel, Netlify, Cloudflare Pages and Lovable/Bolt hosting do this automatically for custom domains once DNS is correct).',
      'Redirect every http:// request to https:// with a 301, on the host or CDN settings ("Force HTTPS").',
      'Then add the Strict-Transport-Security header (see header.hsts).',
    ],
    verify: ['curl -sI http://YOUR-DOMAIN/ | head -n 5   (expect a 301 to https://)', 'Re-run the Automatic QA scan.'],
  },
  secretLeak(
    'leak.supabase_service_role',
    'Supabase service_role key exposed in the browser bundle',
    'critical',
    'The service_role key bypasses Row Level Security. Anyone who opens the page source can read, change or delete every table.',
    'Rotate immediately: Supabase dashboard, Project Settings, API (JWT keys / API keys), generate a new service_role key or roll the JWT secret. The old key keeps working until you do.'
  ),
  {
    id: 'leak.supabase_anon',
    title: 'Supabase anon key in the browser: verify Row Level Security',
    severity: 'info',
    summary:
      'The anon key is public by design, so it is not a leak. It does mean Row Level Security (RLS) is the only thing protecting your data: a table without RLS is readable and writable by anyone with the anon key.',
    steps: [
      'In the Supabase SQL editor list tables that have RLS disabled: select schemaname, tablename from pg_tables where schemaname = \'public\' and not rowsecurity;',
      'For every table that is not meant to be fully public, run: alter table public.<table> enable row level security;',
      'Add explicit policies. With RLS enabled and no policy, access is denied, so the app will fail until you add them. Example (rows owned by the signed-in user): create policy "own rows read" on public.<table> for select using (auth.uid() = user_id); and matching insert (with check), update and delete policies.',
      'Never write using (true) or with check (true) on a table with private data. Review policies that grant to the anon role.',
      'Check Storage: buckets must not be public unless every file in them is meant to be public, and storage.objects needs policies too.',
      'Views bypass RLS by default; create them with security_invoker = true (Postgres 15+). Functions marked security definer run with the owner\'s rights, so review them.',
      'Open Supabase dashboard, Advisors, Security Advisor and clear every warning it lists.',
    ],
    notes: ['This check only sees that an anon key is in the bundle. It cannot tell you which tables lack RLS: run the SQL above against your own project.'],
    verify: [
      'Run the pg_tables query again: no private table should show rowsecurity = false.',
      'From a signed-out browser, call the table through the Supabase client with the anon key: it must return no rows or an error.',
    ],
  },
  secretLeak(
    'leak.openai',
    'OpenAI API key exposed in the browser bundle',
    'critical',
    'Anyone can run requests on your OpenAI bill.',
    'Revoke the key in the OpenAI dashboard (API keys) and create a new one.'
  ),
  secretLeak(
    'leak.anthropic',
    'Anthropic API key exposed in the browser bundle',
    'critical',
    'Anyone can run requests on your Anthropic bill.',
    'Revoke the key in the Anthropic Console (API keys) and create a new one.'
  ),
  secretLeak(
    'leak.stripe_secret',
    'Stripe secret key exposed in the browser bundle',
    'critical',
    'A live secret or restricted Stripe key can create charges, issue refunds and read customer data.',
    'Roll the key in the Stripe dashboard (Developers, API keys, Roll key). Only publishable keys (pk_live_) belong in the browser.'
  ),
  secretLeak(
    'leak.github_token',
    'GitHub token exposed in the browser bundle',
    'critical',
    'The token grants access to repositories or the account it belongs to.',
    'Revoke the token in GitHub (Settings, Developer settings, Tokens) and review the security log for use of it.'
  ),
  secretLeak(
    'leak.aws_access_key',
    'AWS access key ID exposed in the browser bundle',
    'high',
    'An AWS key ID in client code usually ships with its secret key, giving access to your AWS resources.',
    'Deactivate and delete the access key in IAM, then check CloudTrail for use of it.'
  ),
  secretLeak(
    'leak.sendgrid',
    'SendGrid API key exposed in the browser bundle',
    'critical',
    'Anyone can send email as you.',
    'Delete the key in SendGrid (Settings, API Keys) and create a new one.'
  ),
  secretLeak(
    'leak.resend',
    'Resend API key exposed in the browser bundle',
    'critical',
    'Anyone can send email from your domain.',
    'Revoke the key in Resend (API Keys) and create a new one.'
  ),
  secretLeak(
    'leak.slack_token',
    'Slack token exposed in the browser bundle',
    'high',
    'The token lets others act as your Slack app or user.',
    'Revoke or regenerate the token in your Slack app settings.'
  ),
  {
    id: 'leak.google_api_key',
    title: 'Google API key in the browser: restrict it',
    severity: 'info',
    summary: 'Firebase and Maps browser keys are public by design, but an unrestricted key lets others bill usage to your project.',
    steps: [
      'Google Cloud Console, APIs & Services, Credentials: open the key.',
      'Under Application restrictions choose HTTP referrers and list only your production and preview domains.',
      'Under API restrictions select only the APIs this key must call.',
      'Set a budget alert on the project.',
    ],
    verify: ['Call an API with the key from a different origin or curl: it must be rejected.', 'Re-run the Automatic QA scan; the key stays listed because it is public by design.'],
  },
  {
    id: 'source-maps',
    title: 'Source maps referenced in production JavaScript',
    severity: 'low',
    summary:
      'Public .map files hand out your original, unminified source code (component names, comments, internal routes), which makes it far easier to find flaws and to look for secrets.',
    verify: [
      'curl -s https://YOUR-DOMAIN/ | grep -o \'src="[^"]*\\.js"\' to find the bundle, then request BUNDLE_URL.map: expect 404.',
      'Re-run the Automatic QA scan.',
    ],
  },
];

const BY_ID = new Map(CATALOG.map((entry) => [entry.id, entry]));

export function findEntry(id: string): CatalogEntry | undefined {
  return BY_ID.get(id.trim().toLowerCase());
}

export function allIds(): string[] {
  return CATALOG.map((entry) => entry.id);
}

export const HEADER_LABEL_TO_ID: Record<string, string> = {
  'Strict-Transport-Security': 'header.hsts',
  'Content-Security-Policy': 'header.csp',
  'X-Content-Type-Options': 'header.x-content-type-options',
  'Frame protection': 'header.frame-protection',
  'Referrer-Policy': 'header.referrer-policy',
  'Permissions-Policy': 'header.permissions-policy',
  'Cross-Origin-Opener-Policy': 'header.coop',
};
