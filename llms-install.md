# Installing the Automatic QA MCP server (for AI agents)

Nothing needs to be cloned, built or run: the server is hosted.

- Endpoint: `https://automatic-qa.arclay.tn/mcp`
- Transport: Streamable HTTP, stateless
- Authentication: none (no account, no API key, no environment variables)

## Cline

Open MCP Servers, then Remote Servers, and add:

- Server name: `automatic-qa`
- Server URL: `https://automatic-qa.arclay.tn/mcp`

Or add it to `cline_mcp_settings.json`:

```json
{
  "mcpServers": {
    "automatic-qa": {
      "type": "streamableHttp",
      "url": "https://automatic-qa.arclay.tn/mcp"
    }
  }
}
```

## Verify

Call the `scan_url` tool with `{"url": "example.com"}`. It returns a score out of 7, findings with ids, a report link and a monitoring link. Then `explain_finding` and `fix_prompt` take a finding id.

Only check sites you own or are allowed to test. The check is automated, non-destructive and covers the homepage only; it is not a penetration test.
