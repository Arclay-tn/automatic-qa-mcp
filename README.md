# Automatic QA MCP server

[Install page](https://automatic-qa.arclay.tn/integrations/mcp?utm_source=github&utm_medium=readme&utm_campaign=automatic-qa-mcp) · Hosted endpoint: `https://automatic-qa.arclay.tn/mcp` · MCP registry: `tn.arclay/automatic-qa`

This repository mirrors `packages/mcp` from the Automatic QA codebase.

Your coding agent can check the live app before you call it done. One command, no account, no API key:

```sh
claude mcp add --transport http automatic-qa https://automatic-qa.arclay.tn/mcp
```

Then ask: "Check my-app.lovable.app, tell me what is wrong and fix what you can."

Every finding is explained for free. Complete fixes are free for exposed keys, missing HTTPS and HSTS. The fixes for the other headers and for source maps are not in this server: they are part of a [$49 one-off audit](https://automatic-qa.arclay.tn/audit?source=mcp&utm_source=github&utm_medium=readme&utm_campaign=automatic-qa-mcp). The scan is the same as the free [Automatic QA grader](https://automatic-qa.arclay.tn/tools/website-security-grade?utm_source=github&utm_medium=readme&utm_campaign=automatic-qa-mcp).

Disclosure: Arclay makes this server and sells that audit. Every `explain_finding` and `fix_prompt` answer, and every `scan_url` result with something to fix, also points to the $49 audit, with a link.

What it checks (homepage only, non-destructive, not a penetration test):

- 7 security response headers: HSTS, Content-Security-Policy, X-Content-Type-Options, clickjacking protection, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy.
- The JavaScript the homepage loads: exposed API keys (Supabase service_role, OpenAI, Anthropic, Stripe, GitHub, AWS, SendGrid, Resend, Slack), public Supabase and Google keys (with an RLS / key-restriction reminder), and referenced source maps.

## Tools

| Tool | Input | Result |
| --- | --- | --- |
| `scan_url` | `url` (3 to 300 characters; only the homepage is read) | Score out of 7, findings with ids and severity, a link to the report, a link to start a free workspace, and `audit`: what the check covered and, when there is something to fix, a link to the paid audit |
| `explain_finding` | `id`, optional `host` (fills in the site on the audit link) | What the finding means, why it matters and how to check that it is gone. Fix steps for the free fixes below, and a link to the paid audit |
| `fix_prompt` | `finding` (id, or an object with an `id`), `tool` (`lovable`, `cursor`, `bolt`, `claude-code`), optional `host` | A ready-to-paste prompt for the free fixes below, and a second text block with a link to the paid audit. For any other finding: the explanation and a link to the paid audit, and no fix |

### What is free and what is paid

| Finding | Explanation and check | Complete fix |
| --- | --- | --- |
| Every `leak.*` id, including the Supabase anon key (Row Level Security steps) and the Google browser key (restriction steps) | free | free |
| `https.missing` | free | free |
| `header.hsts` | free | free, with snippets for Vercel, Netlify/Cloudflare Pages, Next.js and nginx |
| The six other `header.*` ids | free, with a link to a [free guide](https://automatic-qa.arclay.tn/guides/security-headers?utm_source=github&utm_medium=readme&utm_campaign=automatic-qa-mcp) that has common starting values | paid |
| `source-maps` | free | paid |

The server has no sign-in, so it cannot recognise a customer: people on a paid plan get the same answers as everyone else. Paid fixes are delivered elsewhere: in the report of the $49 audit (one site, up to 50 pages in a real browser), or in the Automatic QA app on the Pro and Team plans.

Finding ids: `header.hsts`, `header.csp`, `header.x-content-type-options`, `header.frame-protection`, `header.referrer-policy`, `header.permissions-policy`, `header.coop`, `https.missing`, `source-maps`, `leak.supabase_service_role`, `leak.supabase_anon`, `leak.openai`, `leak.anthropic`, `leak.stripe_secret`, `leak.github_token`, `leak.aws_access_key`, `leak.sendgrid`, `leak.resend`, `leak.slack_token`, `leak.google_api_key`.

## Install

### Hosted (recommended): nothing to install

The server runs at `https://automatic-qa.arclay.tn/mcp` (Streamable HTTP, stateless, no account, no key). Install page: https://automatic-qa.arclay.tn/integrations/mcp?utm_source=github&utm_medium=readme&utm_campaign=automatic-qa-mcp

Claude Code:

```sh
claude mcp add --transport http automatic-qa https://automatic-qa.arclay.tn/mcp
```

Cursor (`.cursor/mcp.json` in the project, or `~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "automatic-qa": { "url": "https://automatic-qa.arclay.tn/mcp" }
  }
}
```

VS Code:

```sh
code --add-mcp '{"name":"automatic-qa","type":"http","url":"https://automatic-qa.arclay.tn/mcp"}'
```

Windsurf (`~/.codeium/windsurf/mcp_config.json`):

```json
{ "mcpServers": { "automatic-qa": { "serverUrl": "https://automatic-qa.arclay.tn/mcp" } } }
```

Claude (claude.ai and Desktop): Settings, Connectors, "Add custom connector", paste the URL.

### Local (stdio), from source

There is no npm package, so `npx` does not work. With Node 20 or newer:

```sh
git clone https://github.com/Arclay-tn/automatic-qa-mcp
cd automatic-qa-mcp
npm install
npm run build
```

Then point your client at `node dist/index.js`. The scan still runs on the public grader; `AUTOMATIC_QA_BASE_URL` selects a self-hosted one. The public repository can be behind the hosted server: compare its version with [CHANGELOG.md](CHANGELOG.md).

## Check before deploy (skill and rule)

- Claude Code skill: copy `integrations/claude-code/check-before-deploy/` to `~/.claude/skills/check-before-deploy/` (or `.claude/skills/` in a project).
- Cursor rule: copy `integrations/cursor/automatic-qa-check-before-deploy.mdc` to `.cursor/rules/` in the project.

Both run the scan through the MCP server or the public URL, apply the free fixes and say which findings remain.

## Limits and safety

- Limits per address: 30 requests a minute and 1,000 a day to the hosted server, at most 10 messages and 64 KB in one request. A scan uses one header check (6 a minute, 60 a day) and one key check (3 a minute, 30 a day; a repeat for the same site within 15 minutes is not counted). There are also shared limits for all callers. After a "too many" answer wait a minute, or until the next day for a daily limit.
- When only the key check is refused or fails, `scan_url` still returns the header score, with `leakCheck.ran: false` and the reason. That is not a clean result.
- Only public hostnames are scanned. This server refuses IP addresses, localhost, private or internal names, ports, credentials in the URL and non-http(s) schemes before any request; the grader re-checks DNS results and every redirect and connects only to public addresses.
- Found keys are never returned: findings name the key type and where to look.
- Set `AUTOMATIC_QA_BASE_URL` only to point at a self-hosted grader (must be https, or loopback http).
- Automated checks are a baseline. A clean score does not prove a site is secure.

## Development

From the repository root: `pnpm --filter @arclay/automatic-qa-mcp test`, `... build`, and `... smoke` (calls every tool against the live grader; pass a URL to override `https://example.com`).

## Publishing to the MCP Registry

`server.json` describes the hosted server only (`tn.arclay/automatic-qa`, a remote and no package), so no npm publish is needed. A person with push access to the public mirror and with the private key for `arclay.tn` does this:

1. Copy this folder to [Arclay-tn/automatic-qa-mcp](https://github.com/Arclay-tn/automatic-qa-mcp). Keep the mirror's own `assets/`, `glama.json`, `llms-install.md`, `.gitignore`, `tsconfig.json` (this one extends the monorepo), the links at the top of its README, and the `skipIf` in `src/prompts.test.ts` (the grader sources are not there). Run `npm install`, `npm run build` and `npm test` in the mirror, then push.
2. `mcp-publisher login http --domain arclay.tn --private-key <hex>`. The matching public key is served at `https://arclay.tn/.well-known/mcp-registry-auth`.
3. `mcp-publisher publish`, then check that `https://registry.modelcontextprotocol.io/v0/servers?search=arclay` shows the new version as latest.

The registry refuses a `description` of more than 100 characters and a version that is already published. Keep the version in `package.json`, `server.json` and `src/server.ts` the same.

## License

MIT
