# CNC Machine Shop RFQ Quoting & DFM Checker MCP (`cnc-rfq-quote-mcp`)

Zero-dependency local MCP server for CNC machine shops, job shops, and mechanical estimators.

- **Browser tool (no install)**: [Free CNC RFQ Cost Estimator & DFM Checker](https://qordjr2037-ctrl.github.io/b2b-free-tools/cnc-rfq-quote-calculator/)
- **Full automated RFQ-to-Quote workflow**: [QuoteDesk](https://4eok.185.8.106.224.sslip.io/h/O103?utm_source=github-mcp-cnc-rfq)

## Tools

1. `estimate_cnc_quote` — Calculates billet weight, cycle time, setup hours, finishing cost, and quantity breaks (1 / 10 / 50 / 250) across 8 common CNC materials (6061-T6, 7075-T6, 304/316 SS, 1018 Steel, Ti-6Al-4V, Delrin, Brass 360).
2. `check_dfm_warnings` — Flags thin walls, deep pockets (>4:1), sharp internal corners, micro/deep holes, ultra-tight tolerances, deep threads, undercuts, and excessive setups with cost impact and fix guidance.
3. `draft_rfq_quote_email` — Generates a buyer-ready quote email with itemized quantity breaks, DFM notes, and a 3-day follow-up subject line.

## Local Test

```bash
node bin/cnc-rfq-quote-mcp.js --self-test
```
