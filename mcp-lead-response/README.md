# Lead Response SLA & Speed-to-Lead ROI MCP

Zero-dependency, offline MCP server + CLI for RevOps, sales teams, and Follow Up Boss real estate brokerages to audit inbound lead response SLAs and quantify revenue lost to slow follow-up.

## Tools

- `audit_lead_response_sla`: Parses CSV rows (`source, response_minutes, deal_value, converted`) to compute average/median/p90 response times, >5-minute SLA breach rate per lead source, and estimated recoverable revenue.
- `calculate_speed_to_lead_roi`: Estimates incremental monthly/annual closed deals, recoverable revenue, ROI multiple, and payback days from cutting first-response time under 60 seconds.

## Quick Self-Test

```bash
node bin/lead-response-sla-mcp.js --self-test
```

## Links

- Free browser calculator: https://qordjr2037-ctrl.github.io/b2b-free-tools/lead-response-time-roi-calculator/
- Automated <60s Follow Up Boss AI ISA (LeadNow): https://4eok.185.8.106.224.sslip.io/h/N110?utm_source=github&utm_medium=readme
