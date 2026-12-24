---
name: check-before-deploy
description: Scan the site you are about to deploy with Automatic QA (security headers, exposed API keys, source maps, Supabase RLS reminder), then fix the findings. Use before shipping or deploying a web app, or when the user asks for a security or pre-launch check of a public URL.
---

# Check before deploy

Run a free Automatic QA scan against the public URL of the site and fix what it finds. The scan is non-destructive and reads only the homepage; it is not a penetration test.

## Steps

1. Get the URL to check: the production or preview URL from the user, or from the deploy output. It must be public. localhost, IP addresses and private hosts are refused.
2. Scan.
   - If the `automatic-qa` MCP server is connected, call `scan_url` with the URL.
   - Otherwise fetch `https://automatic-qa.arclay.tn/api/grade?host=<hostname>` and `https://automatic-qa.arclay.tn/api/leak-check?host=<hostname>` (plain GET, no key). Map the `missing` header labels and `findings` to the same ids: `header.hsts`, `header.csp`, `header.x-content-type-options`, `header.frame-protection`, `header.referrer-policy`, `header.permissions-policy`, `header.coop`, `leak.<detector id>`, `source-maps`. A 429 means wait a minute.
3. Report the score (x of 7) and the findings, most severe first. Link the report: `https://automatic-qa.arclay.tn/tools/website-security-grade?host=<hostname>`.
4. Fix in this order: critical and high first (a leaked `service_role`, OpenAI, Stripe or GitHub key means rotate the key before anything else, and tell the user rotation is a manual step in the provider dashboard), then medium, then low.
   - With the MCP server, call `fix_prompt` with `finding` set to the id and `tool` set to `claude-code`, and follow the prompt. `explain_finding` gives the background. Exposed keys, missing HTTPS and HSTS come with a complete free fix. For other findings the tool links the paid audit (and a free guide for headers): tell the user which findings those are, and do not order anything.
   - Without it, apply the rules below.
5. Send headers from the layer that serves the site (vercel.json, netlify.toml or `_headers`, next.config, nginx, the Express app). Use the mechanism the project already has.
6. Deploy, then re-scan and confirm the finding ids are gone. Say plainly which findings remain and why.

## Rules that must hold

- Content-Security-Policy: ship `Content-Security-Policy-Report-Only` first, check the browser console for violations, and only then rename it to `Content-Security-Policy`. Never enforce a first-draft CSP. Do not put `frame-ancestors` in a report-only policy (browsers ignore it there).
- Frame protection: `Content-Security-Policy: frame-ancestors 'self'` (or `'none'`) as an HTTP header; a `<meta>` tag does not work for it.
- HSTS: `Strict-Transport-Security: max-age=31536000`; use `max-age=300` for the first deploy when unsure. No `includeSubDomains` or `preload` unless every subdomain is HTTPS and the user asked.
- Other headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` disabling unused features, `Cross-Origin-Opener-Policy: same-origin-allow-popups` (keeps OAuth and payment popups working).
- Supabase anon key found in the bundle is expected. Treat it as a reminder to check Row Level Security: list tables with `select schemaname, tablename from pg_tables where schemaname = 'public' and not rowsecurity;`, enable RLS and add policies. Never use `using (true)` on private tables.
- Source maps: set `build.sourcemap` false (Vite), keep `productionBrowserSourceMaps` unset (Next.js), and do not deploy `.map` files.
- Never paste a leaked key into chat, commits or logs.
