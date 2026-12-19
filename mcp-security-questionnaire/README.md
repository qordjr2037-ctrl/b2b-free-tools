# Security Questionnaire Triage & SOC 2 Citation MCP

Offline MCP server (stdio JSON-RPC, zero external dependencies) for B2B SaaS security, GRC, and solutions engineering teams answering **SIG Lite, CAIQ, VSAQ, HECVAT, and custom enterprise security questionnaires**.

## Tools

- `triage_security_questionnaire`: Classifies each question by SOC 2 security domain, matches citations against your policy snippets, and lists missing evidence/policy gaps.
- `calculate_security_questionnaire_roi`: Estimates monthly/annual engineering hours burned on security reviews, automation savings, ROI multiple, and payback days.

## Free Web Calculator & Cited Draft Service

- Free browser calculator: [Security Questionnaire Triage & ROI Calculator](https://qordjr2037-ctrl.github.io/b2b-free-tools/security-questionnaire-triage-calculator/)
- Full cited questionnaire drafting (first 15 questions free): [BidDesk](https://4eok.185.8.106.224.sslip.io/h/K115?utm_source=github&utm_medium=readme)

## Quick Test

```bash
node bin/security-questionnaire-mcp.js --self-test
```
