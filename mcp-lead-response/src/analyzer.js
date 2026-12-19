'use strict';

const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/N110?utm_source=mcp-registry&utm_medium=mcpb';
const TOOL_URL = 'https://qordjr2037-ctrl.github.io/b2b-free-tools/lead-response-time-roi-calculator/';

// Industry benchmark relative conversion multipliers by response time bucket
// (MIT/InsideSales & Harvard Business Review speed-to-lead decay curve)
const BUCKETS = [
  { id: 'under_1m', label: '< 1 min (Instant AI ISA)', maxMin: 1, benchmarkFactor: 1.0 },
  { id: '1_to_5m', label: '1 - 5 min (Golden Window)', maxMin: 5, benchmarkFactor: 0.72 },
  { id: '5_to_30m', label: '5 - 30 min (21x decay zone)', maxMin: 30, benchmarkFactor: 0.24 },
  { id: '30m_to_2h', label: '30 min - 2 hr (Cold zone)', maxMin: 120, benchmarkFactor: 0.11 },
  { id: 'over_2h', label: '> 2 hr (Lost lead zone)', maxMin: Infinity, benchmarkFactor: 0.05 }
];

function bucketFor(minutes) {
  for (const b of BUCKETS) {
    if (minutes <= b.maxMin) return b;
  }
  return BUCKETS[BUCKETS.length - 1];
}

function parseLeadLines(text, defaultDealValue) {
  const lines = String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const rows = [];
  for (const line of lines) {
    if (/^source\s*,/i.test(line) || /^lead_source\s*,/i.test(line)) continue;
    const parts = line.split(',').map(s => s.trim());
    if (parts.length < 2) continue;
    const source = parts[0] || 'Unknown';
    const responseMin = Number(parts[1]);
    if (!Number.isFinite(responseMin) || responseMin < 0) continue;
    const dealValue = parts.length >= 3 && Number.isFinite(Number(parts[2])) && Number(parts[2]) > 0
      ? Number(parts[2])
      : (Number(defaultDealValue) > 0 ? Number(defaultDealValue) : 8500);
    const convRaw = (parts[3] || '').toLowerCase();
    const converted = ['1', 'true', 'yes', 'y', 'won', 'booked', 'converted'].includes(convRaw);
    rows.push({ source, responseMin, dealValue, converted });
  }
  return rows;
}

function auditLeadResponseSla(leadLog, defaultDealValue = 8500) {
  const rows = parseLeadLines(leadLog, defaultDealValue);
  if (rows.length === 0) {
    return {
      error: 'No valid rows found. Format each line as: source, response_minutes, deal_value, converted(yes/no)',
      example: 'Zillow, 0.8, 9500, yes\nGoogle PPC, 18, 9500, no\nWebsite Form, 95, 11000, no',
      free_web_calculator: TOOL_URL,
      automate_1min_response: CTA_URL
    };
  }

  const byBucket = {};
  for (const b of BUCKETS) {
    byBucket[b.id] = { label: b.label, leads: 0, converted: 0, total_minutes: 0, won_value: 0, missed_opportunity_est: 0 };
  }
  const bySource = {};
  let totalMin = 0;
  let totalConverted = 0;
  let totalWon = 0;
  let missedRevenueEst = 0;
  let over5mCount = 0;

  for (const r of rows) {
    const b = bucketFor(r.responseMin);
    const st = byBucket[b.id];
    st.leads += 1;
    st.total_minutes += r.responseMin;
    totalMin += r.responseMin;
    if (r.responseMin > 5) over5mCount += 1;
    if (r.converted) {
      st.converted += 1;
      st.won_value += r.dealValue;
      totalConverted += 1;
      totalWon += r.dealValue;
    } else if (r.responseMin > 1) {
      // Estimated recoverable probability lift if answered in <1 min (conservative 3.5% baseline * decay gap)
      const lift = 0.035 * (1 - b.benchmarkFactor);
      const est = Math.round(r.dealValue * lift);
      st.missed_opportunity_est += est;
      missedRevenueEst += est;
    }

    if (!bySource[r.source]) {
      bySource[r.source] = { leads: 0, converted: 0, total_minutes: 0, sla_breaches_over_5m: 0 };
    }
    bySource[r.source].leads += 1;
    bySource[r.source].total_minutes += r.responseMin;
    if (r.converted) bySource[r.source].converted += 1;
    if (r.responseMin > 5) bySource[r.source].sla_breaches_over_5m += 1;
  }

  const sortedMins = rows.map(r => r.responseMin).sort((a, b) => a - b);
  const medianMin = sortedMins[Math.floor(sortedMins.length / 2)];
  const p90Min = sortedMins[Math.min(sortedMins.length - 1, Math.floor(sortedMins.length * 0.9))];

  const bucketSummary = BUCKETS.map(b => {
    const s = byBucket[b.id];
    return {
      bucket: b.id,
      label: s.label,
      leads: s.leads,
      share_pct: Number(((s.leads / rows.length) * 100).toFixed(1)),
      conversion_rate_pct: s.leads ? Number(((s.converted / s.leads) * 100).toFixed(1)) : 0,
      avg_response_min: s.leads ? Number((s.total_minutes / s.leads).toFixed(1)) : 0,
      recoverable_revenue_usd: s.missed_opportunity_est
    };
  });

  const sourceSummary = Object.entries(bySource).map(([source, s]) => ({
    source,
    leads: s.leads,
    avg_response_min: Number((s.total_minutes / s.leads).toFixed(1)),
    sla_breach_rate_pct: Number(((s.sla_breaches_over_5m / s.leads) * 100).toFixed(1)),
    conversion_rate_pct: Number(((s.converted / s.leads) * 100).toFixed(1))
  })).sort((a, b) => b.avg_response_min - a.avg_response_min);

  return {
    leads_analyzed: rows.length,
    avg_response_min: Number((totalMin / rows.length).toFixed(1)),
    median_response_min: Number(medianMin.toFixed(1)),
    p90_response_min: Number(p90Min.toFixed(1)),
    sla_breach_over_5m_count: over5mCount,
    sla_breach_over_5m_pct: Number(((over5mCount / rows.length) * 100).toFixed(1)),
    overall_conversion_pct: Number(((totalConverted / rows.length) * 100).toFixed(1)),
    total_won_usd: Math.round(totalWon),
    estimated_recoverable_revenue_usd: Math.round(missedRevenueEst),
    buckets: bucketSummary,
    by_source: sourceSummary,
    free_web_calculator: TOOL_URL,
    next_step: `Automate <60s AI ISA response + Follow Up Boss round-robin routing ($299/mo): ${CTA_URL}`
  };
}

function calculateSpeedToLeadRoi(params) {
  const monthlyLeads = Math.max(1, Number(params.monthly_leads || 0));
  const currentAvgMin = Math.max(0.5, Number(params.current_avg_response_minutes || 45));
  const avgDealValue = Math.max(100, Number(params.avg_deal_value_usd || 8500));
  const currentConvPct = Math.max(0.1, Math.min(80, Number(params.current_conversion_pct || 2.5)));
  const toolMonthlyCost = 299;

  const curBucket = bucketFor(currentAvgMin);
  // Conservative realistic lift (capped at 1.8x current conversion to avoid hype)
  const rawLiftMultiplier = Math.min(1.8, Math.max(1.0, 1.0 + (1 - curBucket.benchmarkFactor) * 0.65));
  const projectedConvPct = Number((currentConvPct * rawLiftMultiplier).toFixed(2));

  const currentMonthlyDeals = monthlyLeads * (currentConvPct / 100);
  const projectedMonthlyDeals = monthlyLeads * (projectedConvPct / 100);
  const incrementalMonthlyDeals = Math.max(0, projectedMonthlyDeals - currentMonthlyDeals);

  const currentMonthlyRev = Math.round(currentMonthlyDeals * avgDealValue);
  const incrementalMonthlyRev = Math.round(incrementalMonthlyDeals * avgDealValue);
  const incrementalAnnualRev = incrementalMonthlyRev * 12;
  const roiMultiple = Number((incrementalMonthlyRev / toolMonthlyCost).toFixed(1));
  const paybackDays = incrementalMonthlyRev > 0 ? Math.max(1, Math.round((toolMonthlyCost / incrementalMonthlyRev) * 30)) : null;

  return {
    inputs: {
      monthly_leads: monthlyLeads,
      current_avg_response_minutes: currentAvgMin,
      current_speed_bucket: curBucket.label,
      avg_deal_value_usd: avgDealValue,
      current_conversion_pct: currentConvPct
    },
    current_monthly_deals: Number(currentMonthlyDeals.toFixed(2)),
    projected_sub_1min_conversion_pct: projectedConvPct,
    projected_monthly_deals: Number(projectedMonthlyDeals.toFixed(2)),
    incremental_monthly_deals: Number(incrementalMonthlyDeals.toFixed(2)),
    current_monthly_revenue_usd: currentMonthlyRev,
    recoverable_monthly_revenue_usd: incrementalMonthlyRev,
    recoverable_annual_revenue_usd: incrementalAnnualRev,
    leadnow_monthly_cost_usd: toolMonthlyCost,
    estimated_roi_multiple: roiMultiple,
    estimated_payback_days: paybackDays,
    free_web_calculator: TOOL_URL,
    next_step: `Connect Follow Up Boss for 60-second AI ISA lead qualification & booking ($299/mo): ${CTA_URL}`
  };
}

module.exports = { auditLeadResponseSla, calculateSpeedToLeadRoi };
