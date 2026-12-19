# bid-matrix-mcp

Offline MCP server (zero dependencies, Node.js >= 18) for GovCon capture managers and B2B proposal teams.

## Tools

- `extract_bid_compliance_matrix`: Shreds SAM.gov notices, RFPs, and SOWs into a numbered Compliance Matrix (`REQ-001`..), flagging mandatory `shall`/`must` clauses, `FAR`/`DFARS` citations, Section L/M submission rules, and NIST 800-171 / CMMC / FedRAMP requirements.
- `score_bid_go_nogo`: Scores an opportunity (0–100) for Go / Conditional Go / No-Go based on NAICS match, set-aside eligibility, past performance references, and deadline runway.

## Free browser tool & managed bid desk

- Free browser RFP Compliance Matrix generator: https://qordjr2037-ctrl.github.io/b2b-free-tools/rfp-compliance-matrix-generator/
- Full SAM.gov monitoring & citation-backed proposal drafts (1 free draft, then US$790/mo): https://4eok.185.8.106.224.sslip.io/h/N119?utm_source=github&utm_medium=readme&utm_campaign=bid-matrix-mcp
