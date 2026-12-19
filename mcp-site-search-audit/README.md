# Site & Docs Search Zero-Result Auditor MCP (`site-search-audit-mcp`)

Zero-dependency offline Model Context Protocol (MCP) server for SaaS docs, help-center, and e-commerce search teams.

- **Web Tool (Free, in-browser):** https://qordjr2037-ctrl.github.io/b2b-free-tools/site-search-zero-result-auditor/
- **Managed Hybrid Docs & Site Search with Auto-Synonyms & Cited AI Answers:** [SearchOne](https://4eok.185.8.106.224.sslip.io/h/L117?utm_source=github-mcp)

## Tools
1. `audit_zero_result_queries` — Computes zero-result rate, no-click rate, estimated monthly support-ticket leak, and prioritized query fixes.
2. `suggest_search_synonyms` — Outputs Elasticsearch/SearchOne synonym rules from failed or abbreviated queries.
3. `audit_sitemap_search_readiness` — Validates `sitemap.xml` for incremental search indexing (`lastmod`, duplicate URLs).

## Quick Start
```bash
node index.js --self-test
```
