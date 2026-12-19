'use strict';

const BUCKETS = [
  ['Price / too expensive', /price|expens|cost|cheaper|budget cut|afford|pricing/i, true],
  ['Switched to a competitor', /switch|competitor|moved to|went with|alternative|chose/i, true],
  ['Missing feature', /feature|missing|lack|doesn.?t (have|support)|integrat|wish it/i, true],
  ['Not using it enough', /not using|didn.?t use|no longer need|unused|rarely|adoption|forgot/i, true],
  ['Bugs / reliability', /bug|broken|crash|slow|down|outage|reliab|error|timeout|timing out/i, true],
  ['Support / service', /support|service|response|help desk|no one answered/i, true],
  ['Business closed / changed', /closed|shut|out of business|acquired|merge|pivot|laid off|downsiz/i, false],
  ['Onboarding / too complex', /complex|complicated|hard to use|confus|setup|onboard|learning curve/i, true]
];

function classifyReason(text) {
  const s = String(text || '');
  for (const [label, re, avoidable] of BUCKETS) {
    if (re.test(s)) return { label, avoidable };
  }
  return { label: 'Other / unclear', avoidable: true };
}

function analyzeChurnReasons(input, startingMrr) {
  const lines = Array.isArray(input)
    ? input.map((row) => (typeof row === 'string' ? row : `${row.reason || ''}, ${row.mrr || 0}`))
    : String(input || '').split(/\r?\n/);

  const agg = {};
  let accounts = 0;
  let totalMrr = 0;
  let avoidableMrr = 0;
  let unavoidableMrr = 0;
  let skipped = 0;

  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    const m = l.match(/^(.*?)[,\t;]\s*\$?\s*([\d.,]+)\s*$/);
    if (!m) {
      skipped++;
      continue;
    }
    const mrr = parseFloat(m[2].replace(/,/g, ''));
    if (!Number.isFinite(mrr) || mrr < 0) {
      skipped++;
      continue;
    }
    const { label, avoidable } = classifyReason(m[1]);
    if (!agg[label]) agg[label] = { reason: label, avoidable, accounts: 0, lost_mrr: 0, examples: [] };
    agg[label].accounts++;
    agg[label].lost_mrr += mrr;
    if (agg[label].examples.length < 3) agg[label].examples.push(m[1].trim().slice(0, 120));
    accounts++;
    totalMrr += mrr;
    if (avoidable) avoidableMrr += mrr;
    else unavoidableMrr += mrr;
  }

  const ranked = Object.values(agg)
    .map((x) => ({
      reason: x.reason,
      avoidable: x.avoidable,
      accounts: x.accounts,
      lost_mrr: Math.round(x.lost_mrr * 100) / 100,
      lost_arr: Math.round(x.lost_mrr * 12 * 100) / 100,
      share_pct: totalMrr > 0 ? Math.round((x.lost_mrr / totalMrr) * 1000) / 10 : 0,
      examples: x.examples
    }))
    .sort((a, b) => b.lost_mrr - a.lost_mrr);

  const start = Number(startingMrr);
  const monthlyChurnPct = Number.isFinite(start) && start > 0
    ? Math.round((totalMrr / start) * 10000) / 100
    : null;

  return {
    accounts_analyzed: accounts,
    skipped_lines: skipped,
    total_lost_mrr: Math.round(totalMrr * 100) / 100,
    total_lost_arr: Math.round(totalMrr * 12 * 100) / 100,
    avoidable_mrr: Math.round(avoidableMrr * 100) / 100,
    avoidable_share_pct: totalMrr > 0 ? Math.round((avoidableMrr / totalMrr) * 1000) / 10 : 0,
    unavoidable_mrr: Math.round(unavoidableMrr * 100) / 100,
    monthly_revenue_churn_pct: monthlyChurnPct,
    top_reason: ranked[0] ? ranked[0].reason : null,
    categories: ranked,
    next_step: 'Automate Stripe cancellation surveys, revenue-weighted VoC themes & at-risk customer alerts with VoiceDesk (first report free): https://4eok.185.8.106.224.sslip.io/h/O109?utm_source=mcp-registry&utm_medium=mcp'
  };
}

function calculateNrrGrr({ starting_mrr, expansion_mrr = 0, contraction_mrr = 0, churned_mrr = 0 }) {
  const s = Number(starting_mrr);
  const exp = Number(expansion_mrr) || 0;
  const con = Number(contraction_mrr) || 0;
  const ch = Number(churned_mrr) || 0;
  if (!Number.isFinite(s) || s <= 0) {
    throw new Error('starting_mrr must be a positive number');
  }
  const grrMonthly = ((s - con - ch) / s) * 100;
  const nrrMonthly = ((s + exp - con - ch) / s) * 100;
  const endingMrr = s + exp - con - ch;
  const netRatio = endingMrr / s;
  const annualizedNrr = Math.pow(Math.max(0, netRatio), 12) * 100;
  const annualizedGrr = Math.pow(Math.max(0, (s - con - ch) / s), 12) * 100;
  const projected12mMrr = s * Math.pow(Math.max(0, netRatio), 12);

  let tier = 'Needs urgent churn triage (<90% annual NRR)';
  if (annualizedNrr >= 120) tier = 'Top-decile SaaS (>=120% annual NRR)';
  else if (annualizedNrr >= 105) tier = 'Healthy expansion (105-119% annual NRR)';
  else if (annualizedNrr >= 90) tier = 'Leaky bucket (90-104% annual NRR)';

  return {
    starting_mrr: s,
    ending_mrr: Math.round(endingMrr * 100) / 100,
    net_mrr_change: Math.round((endingMrr - s) * 100) / 100,
    monthly_grr_pct: Math.round(grrMonthly * 100) / 100,
    monthly_nrr_pct: Math.round(nrrMonthly * 100) / 100,
    annualized_grr_pct: Math.round(annualizedGrr * 10) / 10,
    annualized_nrr_pct: Math.round(annualizedNrr * 10) / 10,
    projected_12m_mrr: Math.round(projected12mMrr * 100) / 100,
    projected_12m_arr: Math.round(projected12mMrr * 12 * 100) / 100,
    benchmark_tier: tier,
    next_step: 'Turn churn & contraction signals into automated Stripe exit-survey triage and save-play alerts with VoiceDesk: https://4eok.185.8.106.224.sslip.io/h/O109?utm_source=mcp-registry&utm_medium=mcp'
  };
}

module.exports = { analyzeChurnReasons, calculateNrrGrr };
