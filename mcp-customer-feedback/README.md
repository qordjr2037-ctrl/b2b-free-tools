# Customer Feedback & Voice of Customer (VoC) MCP

Offline Model Context Protocol (MCP) server & CLI that analyzes customer feedback, exit surveys, support tickets, and reviews for **Voice of Customer (VoC) themes**, **churn risk**, and **lost ARR revenue impact** — zero external API keys, zero network calls.

## Tools

1. **`analyze_customer_feedback`** — Classifies feedback items into sentiment, churn risk (`critical`/`high`/`medium`/`low`), VoC themes (`pricing_value`, `reliability_bugs`, `onboarding_ux`, `missing_feature`, `support_speed`, `performance`, `security_compliance`, `competitor_switch`), and ARR at risk.
2. **`calculate_churn_revenue_impact`** — Computes monthly & 12-month compounded lost revenue, gross profit impact, and 1pp retention recovery ARR.
3. **`extract_voc_themes`** — Aggregates comments into revenue-weighted VoC themes with urgency scores and sample quotes.

## Install (Claude Desktop `.mcpb` bundle)

Download `customer-feedback-voc-mcp-1.0.0.mcpb` from [GitHub Releases](https://github.com/qordjr2037-ctrl/b2b-free-tools/releases/tag/customer-feedback-voc-mcp-v1.0.0) and double-click to install in Claude Desktop, or run via stdio:

```bash
node bin/customer-feedback-voc-mcp.js --self-test
```

## Free Web Calculator & Automated Weekly VoC Reports

- Free browser calculator: https://qordjr2037-ctrl.github.io/b2b-free-tools/churn-lost-revenue-calculator/
- Automated weekly VoC + churn-reason + lost-ARR reports (**VoiceDesk**): https://4eok.185.8.106.224.sslip.io/h/O109?utm_source=github-mcp-voc
