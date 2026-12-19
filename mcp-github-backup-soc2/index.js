#!/usr/bin/env node
'use strict';

const SERVER_INFO = {
  name: 'io.github.qordjr2037-ctrl/github-backup-soc2-mcp',
  version: '1.0.0'
};
const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/L105?utm_source=mcp-registry&utm_medium=github-backup-soc2-mcp';
const TOOL_URL = 'https://qordjr2037-ctrl.github.io/b2b-free-tools/github-backup-soc2-auditor/';

const TOOLS = [
  {
    name: 'audit_github_backup_scope',
    description: 'Audit a GitHub organization backup scope for SOC 2 (CC7.2/A1.2), compute coverage score, identify missing metadata/immutability gaps, and estimate S3/Cloudflare R2 storage costs.',
    inputSchema: {
      type: 'object',
      properties: {
        org_name: { type: 'string', description: 'GitHub organization name' },
        repo_count: { type: 'number', description: 'Number of repositories in the org' },
        avg_repo_mb: { type: 'number', description: 'Average repository size in MB (default 85)' },
        includes_issues_prs: { type: 'boolean', description: 'Whether issues, PRs, reviews and comments are backed up' },
        includes_wiki_releases: { type: 'boolean', description: 'Whether wikis, releases and branch protection settings are backed up' },
        object_lock_enabled: { type: 'boolean', description: 'Whether S3 Object Lock or R2 immutability is enabled' },
        weekly_restore_test: { type: 'boolean', description: 'Whether automated weekly restore verification runs' },
        retention_days: { type: 'number', description: 'Backup retention period in days (default 365)' }
      },
      required: ['org_name', 'repo_count']
    }
  },
  {
    name: 'generate_restore_runbook',
    description: 'Generate a step-by-step GitHub org restore and weekly verification runbook tailored to a specific disaster scenario and RTO/RPO target.',
    inputSchema: {
      type: 'object',
      properties: {
        org_name: { type: 'string', description: 'GitHub organization name' },
        scenario: { type: 'string', enum: ['repo_deleted', 'force_push', 'compromised_admin', 'github_outage'], description: 'Disaster scenario' },
        rto_minutes: { type: 'number', description: 'Target Recovery Time Objective in minutes (default 60)' },
        rpo_hours: { type: 'number', description: 'Target Recovery Point Objective in hours (default 24)' },
        storage_backend: { type: 'string', enum: ['s3', 'r2', 'gcs'], description: 'Immutable backup storage backend (default s3)' }
      },
      required: ['org_name']
    }
  },
  {
    name: 'map_soc2_backup_evidence',
    description: 'Map GitHub backup and restore controls to SOC 2 Trust Services Criteria (A1.2, CC7.2, CC6.1, CC9.1) with auditor-ready evidence artifacts.',
    inputSchema: {
      type: 'object',
      properties: {
        org_name: { type: 'string', description: 'GitHub organization name' },
        audit_platform: { type: 'string', enum: ['vanta', 'drata', 'secureframe', 'manual'], description: 'Compliance automation platform (default vanta)' },
        retention_days: { type: 'number', description: 'Retention days (default 365)' }
      },
      required: ['org_name']
    }
  }
];

function auditGithubBackupScope(args) {
  const org = String(args.org_name || 'acme-org').trim();
  const repos = Math.max(1, Number(args.repo_count) || 25);
  const avgMb = Math.max(1, Number(args.avg_repo_mb) || 85);
  const incIssues = Boolean(args.includes_issues_prs);
  const incWiki = Boolean(args.includes_wiki_releases);
  const objLock = Boolean(args.object_lock_enabled);
  const weeklyTest = Boolean(args.weekly_restore_test);
  const retention = Math.max(30, Number(args.retention_days) || 365);

  let score = 20; // baseline git mirror
  const gaps = [];
  if (incIssues) score += 20; else gaps.push('Issues, PRs, code review approvals & comments not backed up (SOC 2 CC8.1 change-management audit gap)');
  if (incWiki) score += 15; else gaps.push('Wikis, releases, webhooks & branch protection settings omitted');
  if (objLock) score += 25; else gaps.push('No S3 Object Lock / R2 immutability (vulnerable to compromised admin / ransomware deletion)');
  if (weeklyTest) score += 15; else gaps.push('No automated weekly restore drill (auditors require proof backups actually restore)');
  if (retention >= 365) score += 5; else gaps.push(`Retention ${retention}d < 365d SOC 2 Type II observation window`);

  const baseGb = (repos * avgMb) / 1024;
  const metaGb = repos * 0.015;
  const versionedGb = Number(((baseGb + metaGb) * (1 + Math.min(retention, 365) / 180)).toFixed(2));
  const s3MonthlyUsd = Number((versionedGb * 0.023).toFixed(2));
  const r2MonthlyUsd = Number((versionedGb * 0.015).toFixed(2));

  return {
    org_name: org,
    repo_count: repos,
    soc2_readiness_score: score,
    grade: score >= 85 ? 'AUDIT-READY' : score >= 60 ? 'PARTIAL-GAPS' : 'HIGH-RISK',
    estimated_storage_gb: versionedGb,
    estimated_monthly_storage_usd: { aws_s3_standard: s3MonthlyUsd, cloudflare_r2: r2MonthlyUsd },
    critical_gaps: gaps,
    recommended_next_step: `Run automated daily immutable GitHub org backups + weekly restore tests for ${org}: ${CTA_URL}`,
    free_web_auditor: TOOL_URL
  };
}

function generateRestoreRunbook(args) {
  const org = String(args.org_name || 'acme-org').trim();
  const scenario = args.scenario || 'repo_deleted';
  const rto = Number(args.rto_minutes) || 60;
  const rpo = Number(args.rpo_hours) || 24;
  const backend = (args.storage_backend || 's3').toUpperCase();

  const scenarioSteps = {
    repo_deleted: [
      `1. Freeze org admin tokens and pull latest immutable manifest from ${backend} (Object Lock verified).`,
      '2. Create target repository via GitHub API with original visibility & branch protection JSON.',
      '3. Clone bare mirror bundle and run `git push --mirror` to restore all branches, tags, and commit SHAs.',
      '4. Replay issues, PR metadata, labels, and milestone archive into audit log / restored repo.',
      '5. Verify HEAD commit SHA and branch protection checksum against pre-incident manifest.'
    ],
    force_push: [
      '1. Identify overwritten branch ref and target pre-incident SHA from hourly incremental snapshot.',
      `2. Fetch immutable git bundle from ${backend} into isolated sandbox runner.`,
      '3. Push recovered SHA to `recovery/<branch>-<timestamp>` and open verified PR to restore history.',
      '4. Enable force-push restriction in branch protection and export incident audit evidence.'
    ],
    compromised_admin: [
      '1. Revoke compromised GitHub PATs/SSH keys and enforce SSO re-authentication.',
      `2. Confirm backup bucket (${backend}) uses write-only credentials with Object Lock Compliance mode.`,
      '3. Diff current org repo list, collaborators, and webhooks against last clean daily snapshot.',
      '4. Restore deleted repos/settings from immutable snapshot and archive diff for SOC 2 incident report.'
    ],
    github_outage: [
      `1. Pull latest bare git mirrors from ${backend} to secondary CI/CD mirror or local engineering server.`,
      '2. Point hotfix deployment pipeline to mirror remote until GitHub status resolves.',
      '3. Re-sync commits back to GitHub org once service returns and verify commit signatures.'
    ]
  };

  return {
    org_name: org,
    scenario,
    rto_minutes: rto,
    rpo_hours: rpo,
    storage_backend: backend,
    runbook_steps: scenarioSteps[scenario] || scenarioSteps.repo_deleted,
    weekly_verification_checklist: [
      'Pick 1 random production repo + 1 metadata archive every Sunday 03:00 UTC.',
      'Restore into ephemeral sandbox org and run `git fsck --full`.',
      'Assert commit count, tag count, and branch protection JSON match live org.',
      'Store signed JSON verification receipt in immutable bucket for SOC 2 auditor.'
    ],
    automate_with_savepoint: CTA_URL
  };
}

function mapSoc2BackupEvidence(args) {
  const org = String(args.org_name || 'acme-org').trim();
  const platform = args.audit_platform || 'vanta';
  const retention = Number(args.retention_days) || 365;
  return {
    org_name: org,
    audit_platform: platform,
    retention_days: retention,
    criteria_map: [
      {
        criterion: 'A1.2 (Availability — Backup & Recovery)',
        control: 'Automated daily incremental GitHub org backup (git + issues + PRs + settings)',
        evidence_artifact: 'Daily backup execution log + SHA-256 snapshot manifest JSON',
        frequency: 'Daily'
      },
      {
        criterion: 'A1.2 (Availability — Recovery Testing)',
        control: 'Automated weekly sandbox restore drill with `git fsck` integrity check',
        evidence_artifact: 'Signed weekly restore test report (RTO measured vs target)',
        frequency: 'Weekly'
      },
      {
        criterion: 'CC6.1 / CC7.2 (Logical Access & Immutability)',
        control: 'Write-only S3 Object Lock / R2 Bucket Lock prevents backup tampering or deletion',
        evidence_artifact: `Bucket Lock policy JSON showing ${retention}-day retention lock`,
        frequency: 'Quarterly'
      },
      {
        criterion: 'CC8.1 (Change Management)',
        control: 'PR approvals, review comments, and branch protection rules archived alongside code',
        evidence_artifact: 'Metadata backup archive sample + branch protection snapshot',
        frequency: 'Per release / quarterly sample'
      }
    ],
    automate_with_savepoint: CTA_URL
  };
}

function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    };
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let out;
    if (name === 'audit_github_backup_scope') out = auditGithubBackupScope(args);
    else if (name === 'generate_restore_runbook') out = generateRestoreRunbook(args);
    else if (name === 'map_soc2_backup_evidence') out = mapSoc2BackupEvidence(args);
    else {
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    }
    return {
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] }
    };
  }
  if (id !== undefined) {
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return null;
}

if (process.argv.includes('--self-test')) {
  const r1 = auditGithubBackupScope({ org_name: 'acme-saas', repo_count: 60, avg_repo_mb: 120, includes_issues_prs: false, object_lock_enabled: false });
  const r2 = generateRestoreRunbook({ org_name: 'acme-saas', scenario: 'repo_deleted', rto_minutes: 30 });
  const r3 = mapSoc2BackupEvidence({ org_name: 'acme-saas', audit_platform: 'vanta', retention_days: 365 });
  if (r1.soc2_readiness_score !== 25 || r2.runbook_steps.length !== 5 || r3.criteria_map.length !== 4) {
    console.error('SELF-TEST FAILED', { r1, r2, r3 });
    process.exit(1);
  }
  console.log('SELF-TEST OK', JSON.stringify({ score: r1.soc2_readiness_score, gb: r1.estimated_storage_gb, steps: r2.runbook_steps.length, controls: r3.criteria_map.length }));
  process.exit(0);
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      const res = handleRequest(msg);
      if (res) process.stdout.write(JSON.stringify(res) + '\n');
    } catch (e) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: e.message } }) + '\n');
    }
  }
});
