# email-header-bec-mcp

Offline Microsoft 365 & Gmail **email header analyzer** for SOC, IT, and incident response teams triaging Business Email Compromise (BEC), invoice/payroll spoofing, and lookalike sender domains. Runs as a **zero-dependency MCP server** (Claude Desktop `.mcpb`, Claude Code, Cursor, Windsurf) and as a **CLI**.

Browser version (no install): [Email Header Analyzer for Microsoft 365](https://qordjr2037-ctrl.github.io/b2b-free-tools/email-header-analyzer/?ref=github-mcp)

## What it checks

- **Authentication verdicts**: `SPF`, `DKIM`, `DMARC`, and Microsoft Exchange `compauth` (including `reason=4xx/9xx` allow-rule bypass detection).
- **BEC & invoice fraud signals**: `Reply-To` vs `From` registrable domain mismatch, `Return-Path` divergence, and embedded email address in Display Name.
- **Lookalike / typosquatting domains**: Levenshtein edit distance 1–2 against your company, bank, and supplier domains (e.g. `contosso.com` vs `contoso.com`).
- **Microsoft 365 spam headers**: `X-MS-Exchange-Organization-SCL` (`-1` bypass or `>=5` spam) and `X-Forefront-Antispam-Report` (`CAT:PHSH/HPHSH/SPOOF`).
- **Received hop timeline**: Oldest-first relay path with IP extraction and `>600s` queue delay flags.

## Quick start (MCP)

### Claude Desktop (`.mcpb` one-click bundle)

Download `email-header-bec-mcp-1.0.0.mcpb` from [Releases](https://github.com/qordjr2037-ctrl/b2b-free-tools/releases/tag/email-header-bec-mcp-v1.0.0) and double-click to install.

### Claude Code / Cursor / Windsurf / CLI

```bash
git clone https://github.com/qordjr2037-ctrl/b2b-free-tools.git
node b2b-free-tools/mcp-email-header/bin/email-header-bec-mcp.js --self-test
```

MCP config (`mcp.json`):

```json
{
  "mcpServers": {
    "email-header-bec": {
      "command": "node",
      "args": ["/path/to/b2b-free-tools/mcp-email-header/bin/email-header-bec-mcp.js"]
    }
  }
}
```

## Tools

| Tool | Purpose |
|---|---|
| `analyze_email_headers` | Parses raw RFC 5322 headers and returns risk verdict (`critical`/`high`/`medium`/`low`), flags, auth breakdown, hop timeline, and containment steps. |
| `check_lookalike_domain` | Checks if a sender domain is 1–2 edits away from trusted company/vendor domains. |

## Need full M365 sign-in log + BEC takeover triage?

When an attacker sends from a compromised real mailbox, SPF/DKIM/DMARC all pass and evidence lives in Entra ID sign-in logs and inbox rules. [NightWatch](https://4eok.185.8.106.224.sslip.io/h/K120?utm_source=github-email-header-bec-mcp) correlates sign-in logs and headers into a takeover verdict, timeline, and containment checklist (first report free).

## License

MIT
