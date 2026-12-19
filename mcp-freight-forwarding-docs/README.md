# Freight Forwarding Docs & Customs Discrepancy MCP (`freight-forwarding-docs-mcp`)

Zero-dependency offline MCP server + CLI for freight forwarders, customs brokers, and import/export ops teams.

## Tools
1. `audit_commercial_invoice_vs_packing_list` — Cross-checks Commercial Invoice, Packing List, and Bill of Lading for SKU quantity mismatches, gross/net weight inversions, >2% B/L weight variance, invalid/mismatched HS codes, line arithmetic errors, and customs hold risk score (0-100).
2. `validate_hs_and_incoterms` — Validates 6-10 digit HS codes and Incoterms 2020 mode compatibility (sea vs air).
3. `calculate_forwarder_ops_roi` — Estimates monthly manual re-entry labor cost and customs hold penalty exposure.

## Free Browser Checker
Use the zero-upload browser checker: [Commercial Invoice vs Packing List Checker](https://qordjr2037-ctrl.github.io/b2b-free-tools/commercial-invoice-packing-list-checker/)

## Related Logistics Tools
- [Freight Invoice Audit MCP](https://github.com/qordjr2037-ctrl/freight-invoice-audit-mcp) (FTL/LTL freight bill & accessorial overcharge auditor)
- [ForwardDoc — AI Freight Forwarding Operations](https://4eok.185.8.106.224.sslip.io/h/N103?utm_source=github-mcp) (Inbox PDF extraction, CI/PL/HBL drafting, container tracking updates)
