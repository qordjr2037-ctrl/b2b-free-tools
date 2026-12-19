# Ad Creative Fatigue & Brand Guardrail MCP (`ad-creative-fatigue-mcp`)

Offline MCP server for Meta (Facebook/Instagram) and LinkedIn paid social teams. Audit creative fatigue (frequency cap, CTR decay, CPA drift, wasted monthly spend), lint ad copy against platform truncation and brand guardrails, and generate structured refresh briefs.

- **Free browser tool**: https://qordjr2037-ctrl.github.io/b2b-free-tools/ad-creative-fatigue-checker/
- **Full automated creative workflow (AssetForge)**: https://4eok.185.8.106.224.sslip.io/h/K106

## Tools
1. `audit_ad_creative_fatigue` — Flags `ROTATE_NOW` / `WATCH_REFRESH` / `HEALTHY` creatives and estimates monthly wasted spend.
2. `lint_ad_brand_guardrails` — Checks Meta/LinkedIn headline & fold character limits, prohibited claims, and brand forbidden/required terms.
3. `generate_creative_refresh_brief` — Outputs 4 creative test angles (Pain Hook, Proof/Metric, Workflow Switch, Direct Offer) + PAUSED launch checklist.

## Run locally
```bash
node index.js --self-test
```
