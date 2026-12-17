# Automatic QA MCP server

[Install page](https://automatic-qa.arclay.tn/integrations/mcp) · Hosted endpoint: `https://automatic-qa.arclay.tn/mcp` · MCP registry: `tn.arclay/automatic-qa`

This repository mirrors `packages/mcp` from the Automatic QA codebase.

Scan a public website from your AI coding tool, then fix what it finds. Uses the free, unauthenticated [Automatic QA grader](https://automatic-qa.arclay.tn/tools/website-security-grade). No API key, no account.

What it checks (homepage only, non-destructive, not a penetration test):

- 7 security response headers: HSTS, Content-Security-Policy, X-Content-Type-Options, clickjacking protection, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy.
- The JavaScript the homepage loads: exposed API keys (Supabase service_role, OpenAI, Anthropic, Stripe, GitHub, AWS, SendGrid, Resend, Slack), public Supabase and Google keys (with an RLS / key-restriction reminder), and referenced source maps.

## Tools

| Tool | Input | Result |
| --- | --- | --- |
| `scan_url` | `url` | Score out of 7, findings with ids and severity, link to the shareable report |
| `explain_finding` | `id` | Plain-language explanation, fix steps, verification commands |
| `fix_prompt` | `finding` (id), `tool` (`lovable`, `cursor`, `bolt`, `claude-code`) | Ready-to-paste prompt with host-specific snippets (Vercel, Netlify/Cloudflare, Next.js, nginx) |

Finding ids: `header.hsts`, `header.csp`, `header.x-content-type-options`, `header.frame-protection`, `header.referrer-policy`, `header.permissions-policy`, `header.coop`, `https.missing`, `source-maps`, `leak.supabase_service_role`, `leak.supabase_anon`, `leak.openai`, `leak.anthropic`, `leak.stripe_secret`, `leak.github_token`, `leak.aws_access_key`, `leak.sendgrid`, `leak.resend`, `leak.slack_token`, `leak.google_api_key`.

## Install

### Hosted (recommended): nothing to install

The server runs at `https://automatic-qa.arclay.tn/mcp` (Streamable HTTP, stateless, no account, no key). Install page: https://automatic-qa.arclay.tn/integrations/mcp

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

Then ask your agent: "Check my-app.lovable.app before I ship and fix what you find."

### Local (stdio), from source

Node 20 or newer: `pnpm install && pnpm build`, then point your client at `node dist/index.js`. `AUTOMATIC_QA_BASE_URL` selects a self-hosted grader.

## Check before deploy (skill and rule)

- Claude Code skill: copy `integrations/claude-code/check-before-deploy/` to `~/.claude/skills/check-before-deploy/` (or `.claude/skills/` in a project).
- Cursor rule: copy `integrations/cursor/automatic-qa-check-before-deploy.mdc` to `.cursor/rules/` in the project.

Both run the scan through the MCP server or the public URL, then apply the fixes.

## Limits and safety

- The grader is public and rate limited per client (about 6 header checks and 3 key checks per minute). A 429 means wait a minute.
- Only public hostnames are scanned. This server refuses IP addresses, localhost, private or internal names, ports, credentials in the URL and non-http(s) schemes before any request; the grader re-checks DNS results and every redirect and connects only to public addresses.
- Found keys are never returned: findings name the key type and where to look.
- Set `AUTOMATIC_QA_BASE_URL` only to point at a self-hosted grader (must be https, or loopback http).
- Automated checks are a baseline. A clean score does not prove a site is secure.

## Development

From the repository root: `pnpm --filter @arclay/automatic-qa-mcp test`, `... build`, and `... smoke` (calls every tool against the live grader; pass a URL to override `https://example.com`).

## Publishing to the MCP Registry

`server.json` uses the namespace `io.github.Arclay-tn/automatic-qa-mcp` (GitHub login auth; the publisher must be a public member of the `Arclay-tn` org). The npm package declares the matching `mcpName`. After `npm publish`:

```sh
mcp-publisher login github
mcp-publisher publish
```

Alternative namespace `tn.arclay/automatic-qa-mcp` with DNS authentication: generate a key pair, publish the public key as a TXT record on `arclay.tn`, then `mcp-publisher login dns --domain arclay.tn --private-key <hex>`. Change `name` in `server.json` and `mcpName` in `package.json` together.

## License

MIT
