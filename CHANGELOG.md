# Changelog

## 0.4.0 (25 December 2026)

- Each result has one next step that says what the free result covered and what the paid one-off audit adds, with a link that names the tool (`utm_source=mcp`, `utm_medium=tool`, `utm_campaign=<tool>`): `scan_url` in the new field `audit`, `explain_finding` at the end of its text, `fix_prompt` in a second text block, so the first block is still only the prompt.
- When `scan_url` finds nothing to fix, `audit` says only that, and names what was not checked.
- `explain_finding` takes an optional `host` for that link.

## 0.3.0

Runs on the hosted server (`https://automatic-qa.arclay.tn/mcp`).

- `fix_prompt` and `explain_finding` give complete fixes for exposed keys, missing HTTPS and HSTS only. For the six other headers and for source maps they explain the finding and link to the paid one-off audit, plus a free guide for the headers. Up to 0.2.1 every fix was free.
- The paid fixes are no longer inside this package.
- `scan_url` reports a header that a `<meta>` tag or the HSTS preload list already covers as information, not as missing.
- One HTTP request may carry at most 10 messages.

## 0.2.1 (17 December 2026)

- Registry icon.

## 0.2.0 (17 December 2026)

- First public version: `scan_url`, `explain_finding` and `fix_prompt` on the hosted server.
