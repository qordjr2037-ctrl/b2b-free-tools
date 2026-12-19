# GitHub Org Backup & SOC 2 Restore Auditor MCP (`github-backup-soc2-mcp`)

Zero-dependency offline MCP server for SaaS engineering & DevSecOps teams preparing for SOC 2 audits.

- **Free Web Auditor:** https://qordjr2037-ctrl.github.io/b2b-free-tools/github-backup-soc2-auditor/
- **Automated Daily Immutable GitHub Backups (SavePoint):** https://4eok.185.8.106.224.sslip.io/h/L105?utm_source=github-readme

## Tools
1. `audit_github_backup_scope` — Scores SOC 2 backup readiness (0–100), flags missing issues/PRs/wiki/Object Lock/restore-test gaps, and estimates S3 vs Cloudflare R2 storage cost.
2. `generate_restore_runbook` — Generates incident restore steps (`repo_deleted`, `force_push`, `compromised_admin`, `github_outage`) + weekly restore drill checklist.
3. `map_soc2_backup_evidence` — Maps GitHub backup controls to SOC 2 A1.2, CC6.1, CC7.2, CC8.1 evidence artifacts for Vanta/Drata/Secureframe.

## Self-Test
```bash
node index.js --self-test
```
