# On-Call & Incident Postmortem MCP (`on-call-postmortem-mcp`)

Zero-dependency offline MCP server for SRE and engineering teams:
- `calculate_incident_sla_mttr`: Computes MTTA, MTTR, monthly SLA error-budget burn (`99.9%`–`99.999%`), engineering bridge cost, and downtime revenue loss.
- `generate_blameless_postmortem`: Builds a structured SEV1–SEV4 blameless postmortem Markdown document with timeline, 5-Whys starter, and P0/P1 action items.
- `audit_on_call_rotation`: Audits on-call rotation size, weekly page volume, and after-hours interrupts for burnout risk.

## Quick Run (Claude Desktop `.mcpb` or stdio)
- Download `on-call-postmortem-mcp-1.0.0.mcpb` from GitHub Releases and double-click to install in Claude Desktop.
- Or run via stdio:
  ```bash
  node bin/on-call-postmortem-mcp.js
  ```
- Browser calculator: https://qordjr2037-ctrl.github.io/b2b-free-tools/on-call-postmortem-calculator/
- Automated on-call routing, live triage & postmortems (Callsign): https://4eok.185.8.106.224.sslip.io/h/O120?utm_source=mcp-registry
