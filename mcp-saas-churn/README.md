# saas-churn-nrr-mcp

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-qordjr2037-ctrl-b2b-free-tools-776b9588/badge.svg)](https://www.tensorblock.co/mcp/servers/github-qordjr2037-ctrl-b2b-free-tools-776b9588)

Offline B2B SaaS churn reason revenue-impact analyzer, avoidable vs unavoidable churn splitter, and NRR/GRR calculator MCP server + CLI for Claude Desktop, Cursor, and RevOps workflows.

## Tools
- `analyze_churn_reasons` — groups free-text cancellation survey answers with MRR into 8 standard SaaS churn categories, splits avoidable vs unavoidable churn, and ranks by lost MRR & annualized ARR.
- `calculate_nrr_grr` — computes monthly & annualized Gross Revenue Retention (GRR), Net Revenue Retention (NRR), net MRR delta, 12-month compounded ARR trajectory, and SaaS benchmark tier.

## Install (Claude Desktop `.mcpb` or Node)
- Download `saas-churn-nrr-mcp-1.0.0.mcpb` from [Releases](https://github.com/qordjr2037-ctrl/b2b-free-tools/releases/tag/saas-churn-nrr-mcp-v1.0.0) and double-click to install in Claude Desktop.
- Or run locally: `node bin/saas-churn-nrr-mcp.js --self-test`

## Web tool & full Stripe VoC automation
- Free browser calculator: https://qordjr2037-ctrl.github.io/b2b-free-tools/churn-lost-revenue-calculator/
- Automated Stripe cancellation surveys, revenue-weighted VoC triage & save-play alerts: [VoiceDesk](https://4eok.185.8.106.224.sslip.io/h/O109?utm_source=github&utm_medium=readme)
