'use strict';

const DOMAIN_RULES = [
  { domain: 'Encryption', keywords: ['encrypt', 'tls', 'aes', 'kms', 'at rest', 'in transit', 'ssl', 'cipher', 'key management'] },
  { domain: 'Access Control & IAM', keywords: ['mfa', 'sso', 'saml', 'rbac', 'least privilege', 'password', 'okta', 'access review', 'offboarding'] },
  { domain: 'Incident Response', keywords: ['incident', 'breach', 'notify', 'notification', '72 hour', 'siem', 'alert', 'postmortem'] },
  { domain: 'Vulnerability & PenTest', keywords: ['pentest', 'penetration', 'vulnerability', 'cve', 'scan', 'sast', 'dast', 'patch', 'bug bounty'] },
  { domain: 'Data Privacy & Retention', keywords: ['gdpr', 'ccpa', 'retention', 'deletion', 'subprocessor', 'dpa', 'pii', 'data residency', 'backup'] },
  { domain: 'Compliance & Governance', keywords: ['soc 2', 'soc2', 'iso 27001', 'hipaa', 'pci', 'audit', 'policy', 'training', 'background check'] },
  { domain: 'Business Continuity & DR', keywords: ['rto', 'rpo', 'disaster recovery', 'failover', 'uptime', 'sla', 'availability', 'backup'] }
];

const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/K115?utm_source=mcp-registry&utm_medium=mcpb';
const WEB_TOOL_URL = 'https://qordjr2037-ctrl.github.io/b2b-free-tools/security-questionnaire-triage-calculator/?ref=mcp';

function splitQuestions(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[\.\)]\s*|[-*•]\s*)/, '').trim())
    .filter((l) => l.length >= 8);
}

function splitPolicyChunks(policyText) {
  return String(policyText || '')
    .split(/(?:\r?\n){2,}|(?<=[.!?])\s+/)
    .map((c) => c.trim())
    .filter((c) => c.length >= 12);
}

function detectDomain(qLower) {
  let best = { domain: 'General Security', hits: 0, matched: [] };
  for (const rule of DOMAIN_RULES) {
    const matched = rule.keywords.filter((kw) => qLower.includes(kw));
    if (matched.length > best.hits) {
      best = { domain: rule.domain, hits: matched.length, matched };
    }
  }
  return best;
}

function triageSecurityQuestionnaire(questionsText, policyText = '') {
  const questions = splitQuestions(questionsText);
  if (questions.length === 0) {
    throw new Error('Provide at least one questionnaire line in questions.');
  }
  const chunks = splitPolicyChunks(policyText);
  const items = [];
  const missingDomains = new Set();
  let citedCount = 0;
  let gapCount = 0;

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const qLower = q.toLowerCase();
    const dom = detectDomain(qLower);
    const tokens = Array.from(new Set(
      (qLower.match(/[a-z0-9]{4,}/g) || []).filter((w) => !['does', 'your', 'with', 'have', 'that', 'this', 'from', 'what', 'when', 'where', 'which', 'company', 'system', 'data'].includes(w))
    ));
    let bestChunk = null;
    let bestScore = 0;
    for (const c of chunks) {
      const cLower = c.toLowerCase();
      let score = 0;
      for (const kw of dom.matched) {
        if (cLower.includes(kw)) score += 3;
      }
      for (const t of tokens) {
        if (cLower.includes(t)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestChunk = c;
      }
    }

    if (bestScore >= 3 && bestChunk) {
      citedCount++;
      items.push({
        index: i + 1,
        domain: dom.domain,
        question: q,
        status: 'cited_draft',
        confidence: bestScore >= 6 ? 'high' : 'medium',
        citation: bestChunk.slice(0, 220)
      });
    } else {
      gapCount++;
      missingDomains.add(dom.domain);
      items.push({
        index: i + 1,
        domain: dom.domain,
        question: q,
        status: 'evidence_gap',
        confidence: 'low',
        citation: null
      });
    }
  }

  const coveragePct = Math.round((citedCount / questions.length) * 1000) / 10;
  const estManualMinutes = Math.round(questions.length * 4.5);
  const estAutomatedMinutes = Math.max(5, Math.round(gapCount * 3 + citedCount * 0.5));

  return {
    questions_analyzed: questions.length,
    cited_draft_count: citedCount,
    evidence_gap_count: gapCount,
    policy_coverage_pct: coveragePct,
    missing_policy_domains: Array.from(missingDomains),
    estimated_manual_minutes: estManualMinutes,
    estimated_triage_minutes: estAutomatedMinutes,
    minutes_saved: Math.max(0, estManualMinutes - estAutomatedMinutes),
    items,
    next_step: {
      message: 'Need full cited SIG/CAIQ/VSAQ answers from your real SOC 2 & policy docs? Try 15 questions free on BidDesk ($399/mo unlimited).',
      bid_desk_url: CTA_URL,
      free_web_calculator: WEB_TOOL_URL
    }
  };
}

function calculateQuestionnaireRoi(opts = {}) {
  const monthlyQ = Math.max(1, Number(opts.monthly_questionnaires) || 6);
  const avgItems = Math.max(10, Number(opts.avg_questions_per_sheet) || 120);
  const hourlyRate = Math.max(25, Number(opts.hourly_rate_usd) || 140);
  const minsPerQ = Math.max(0.5, Number(opts.minutes_per_question) || 4.0);
  const planCostMonthly = 399;

  const monthlyManualHours = Math.round(((monthlyQ * avgItems * minsPerQ) / 60) * 10) / 10;
  const monthlyManualCostUsd = Math.round(monthlyManualHours * hourlyRate);
  const hoursSavedMonthly = Math.round(monthlyManualHours * 0.78 * 10) / 10;
  const monthlySavingsUsd = Math.round(hoursSavedMonthly * hourlyRate);
  const netMonthlySavingsUsd = monthlySavingsUsd - planCostMonthly;
  const annualNetSavingsUsd = netMonthlySavingsUsd * 12;
  const roiMultiple = Math.round((monthlySavingsUsd / planCostMonthly) * 10) / 10;
  const paybackDays = monthlySavingsUsd > 0 ? Math.max(1, Math.round((planCostMonthly / (monthlySavingsUsd / 30)) * 10) / 10) : 999;

  return {
    inputs: {
      monthly_questionnaires: monthlyQ,
      avg_questions_per_sheet: avgItems,
      hourly_rate_usd: hourlyRate,
      minutes_per_question: minsPerQ
    },
    monthly_manual_hours: monthlyManualHours,
    monthly_manual_cost_usd: monthlyManualCostUsd,
    hours_saved_monthly: hoursSavedMonthly,
    monthly_savings_usd: monthlySavingsUsd,
    biddesk_plan_usd_month: planCostMonthly,
    net_monthly_savings_usd: netMonthlySavingsUsd,
    annual_net_savings_usd: annualNetSavingsUsd,
    roi_multiple: roiMultiple,
    payback_days: paybackDays,
    next_step: {
      message: 'Automate your next SIG Lite, CAIQ, or enterprise security questionnaire with source citations (first 15 questions free).',
      bid_desk_url: CTA_URL,
      free_web_calculator: WEB_TOOL_URL
    }
  };
}

module.exports = { triageSecurityQuestionnaire, calculateQuestionnaireRoi };
