'use strict';

const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/O109?utm_source=mcp-registry&utm_medium=mcp-tool';
const WEB_CALC_URL = 'https://qordjr2037-ctrl.github.io/b2b-free-tools/churn-lost-revenue-calculator/?utm_source=mcp-registry';

const THEME_RULES = [
  { id: 'pricing_value', label: 'Pricing & ROI', weight: 3, rx: /\b(price|pricing|expensive|cost|too much|budget|roi|billing|overcharg|invoice|cheaper|discount|seat|tier)\b/i },
  { id: 'reliability_bugs', label: 'Reliability & Bugs', weight: 4, rx: /\b(bug|crash|broken|down|outage|error|fail|failed|glitch|unstable|freeze|sync|data loss|500|timeout)\b/i },
  { id: 'onboarding_ux', label: 'Onboarding & UX', weight: 2, rx: /\b(confus|hard to use|complex|clunky|ux|ui|onboarding|setup|learning curve|intuitive|interface|workflow)\b/i },
  { id: 'missing_feature', label: 'Missing Feature / Integration', weight: 3, rx: /\b(missing|feature|integrat|api|webhook|export|sso|saml|slack|salesforce|hubspot|zapier|roadmap|doesn'?t support)\b/i },
  { id: 'support_speed', label: 'Support Speed & Quality', weight: 3, rx: /\b(support|response|ticket|slow reply|no answer|unhelpful|rep|account manager|ghosted|wait)\b/i },
  { id: 'performance', label: 'Speed & Performance', weight: 2, rx: /\b(slow|lag|latency|loading|performance|sluggish|takes forever)\b/i },
  { id: 'security_compliance', label: 'Security & Compliance', weight: 4, rx: /\b(soc2|soc 2|gdpr|hipaa|iso|security|audit|permission|rbac|compliance|privacy)\b/i },
  { id: 'competitor_switch', label: 'Competitor Switch', weight: 5, rx: /\b(switch|moving to|migrating|competitor|alternative|instead of|cancel|cancelling|canceling|churn|leaving|terminate|end contract)\b/i }
];

const NEG_RX = /\b(cancel|churn|leaving|terrible|worst|broken|bug|slow|expensive|frustrat|disappoint|useless|fail|hate|unacceptable|refund|switch|poor|bad|issue|problem|missing)\b/gi;
const POS_RX = /\b(love|great|awesome|fast|helpful|easy|excellent|saved|amazing|smooth|reliable|best|thank|intuitive|solid)\b/gi;
const URGENT_RX = /\b(cancel|canceling|cancelling|churn|terminate|refund|leaving|switching|outage|data loss|unacceptable|immediately|today|this week|end of month)\b/i;

function normalizeItems(input) {
  if (Array.isArray(input)) {
    return input.map((item, idx) => {
      if (typeof item === 'string') return { id: `item_${idx + 1}`, text: item.trim(), mrr_usd: 0 };
      if (item && typeof item === 'object') {
        return {
          id: String(item.id || `item_${idx + 1}`),
          text: String(item.text || item.comment || item.feedback || '').trim(),
          mrr_usd: Number(item.mrr_usd || item.mrr || 0) || 0,
          account: item.account ? String(item.account) : undefined
        };
      }
      return { id: `item_${idx + 1}`, text: '', mrr_usd: 0 };
    }).filter((x) => x.text.length > 0);
  }
  if (typeof input === 'string') {
    return input.split(/\r?\n+/).map((s) => s.trim()).filter(Boolean).map((text, idx) => ({
      id: `item_${idx + 1}`,
      text,
      mrr_usd: 0
    }));
  }
  return [];
}

function classifyOne(item, defaultArpa) {
  const text = item.text;
  const themes = [];
  let themeWeight = 0;
  for (const rule of THEME_RULES) {
    if (rule.rx.test(text)) {
      themes.push(rule.id);
      themeWeight += rule.weight;
    }
  }
  if (themes.length === 0) themes.push('general_feedback');

  const negMatches = (text.match(NEG_RX) || []).length;
  const posMatches = (text.match(POS_RX) || []).length;
  const urgent = URGENT_RX.test(text);

  let sentiment = 'neutral';
  if (negMatches > posMatches) sentiment = 'negative';
  else if (posMatches > negMatches) sentiment = 'positive';

  let riskScore = Math.min(100, (negMatches * 15) + (urgent ? 35 : 0) + (themeWeight * 4) - (posMatches * 10));
  riskScore = Math.max(0, riskScore);

  let churnRisk = 'low';
  if (riskScore >= 70 || (urgent && sentiment === 'negative')) churnRisk = 'critical';
  else if (riskScore >= 45) churnRisk = 'high';
  else if (riskScore >= 20) churnRisk = 'medium';

  const mrr = item.mrr_usd > 0 ? item.mrr_usd : (defaultArpa > 0 ? defaultArpa : 0);
  const atRiskArr = (churnRisk === 'critical' || churnRisk === 'high') ? Math.round(mrr * 12) : 0;

  return {
    id: item.id,
    account: item.account,
    sentiment,
    churn_risk: churnRisk,
    risk_score: riskScore,
    themes,
    mrr_usd: mrr,
    at_risk_arr_usd: atRiskArr,
    excerpt: text.slice(0, 140)
  };
}

function analyzeCustomerFeedback(feedbackInput, defaultArpaUsd = 0) {
  const items = normalizeItems(feedbackInput);
  const arpa = Number(defaultArpaUsd) || 0;
  const results = items.map((it) => classifyOne(it, arpa));

  const sentimentCounts = { positive: 0, neutral: 0, negative: 0 };
  const riskCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  const themeAgg = {};
  let totalAtRiskArr = 0;

  for (const r of results) {
    sentimentCounts[r.sentiment] += 1;
    riskCounts[r.churn_risk] += 1;
    totalAtRiskArr += r.at_risk_arr_usd;
    for (const t of r.themes) {
      if (!themeAgg[t]) themeAgg[t] = { theme: t, count: 0, critical_or_high: 0, at_risk_arr_usd: 0 };
      themeAgg[t].count += 1;
      if (r.churn_risk === 'critical' || r.churn_risk === 'high') themeAgg[t].critical_or_high += 1;
      themeAgg[t].at_risk_arr_usd += r.at_risk_arr_usd;
    }
  }

  const rankedThemes = Object.values(themeAgg).sort((a, b) => (b.at_risk_arr_usd - a.at_risk_arr_usd) || (b.critical_or_high - a.critical_or_high) || (b.count - a.count));

  return {
    total_items: results.length,
    sentiment_counts: sentimentCounts,
    churn_risk_counts: riskCounts,
    total_at_risk_arr_usd: totalAtRiskArr,
    top_themes: rankedThemes.slice(0, 6),
    items: results,
    next_step: `Automate weekly VoC + churn-reason + lost-ARR reports across tickets, calls & surveys with VoiceDesk: ${CTA_URL}`,
    web_calculator: WEB_CALC_URL
  };
}

function calculateChurnRevenueImpact(params = {}) {
  const customers = Math.max(0, Number(params.customers) || 0);
  const monthlyChurnPct = Math.max(0, Math.min(100, Number(params.monthly_churn_pct) || 0));
  const arpaUsd = Math.max(0, Number(params.arpa_usd) || 0);
  const grossMarginPct = params.gross_margin_pct !== undefined ? Math.max(0, Math.min(100, Number(params.gross_margin_pct))) : 80;

  const startingMrr = customers * arpaUsd;
  const r = monthlyChurnPct / 100;
  const rImproved = Math.max(0, (monthlyChurnPct - 1) / 100);

  let mrrCur = startingMrr;
  let mrrImp = startingMrr;
  let lost12m = 0;
  let lost12mImp = 0;
  for (let m = 1; m <= 12; m++) {
    const lostCur = mrrCur * r;
    mrrCur -= lostCur;
    lost12m += (startingMrr - mrrCur);

    const lostI = mrrImp * rImproved;
    mrrImp -= lostI;
    lost12mImp += (startingMrr - mrrImp);
  }

  const month1LostMrr = Math.round(startingMrr * r);
  const annualizedRunRateLoss = Math.round(month1LostMrr * 12);
  const compounded12mLostRevenue = Math.round(lost12m);
  const recovery1ppArr = Math.round(lost12m - lost12mImp);
  const grossProfitLost12m = Math.round(compounded12mLostRevenue * (grossMarginPct / 100));

  return {
    inputs: { customers, monthly_churn_pct: monthlyChurnPct, arpa_usd: arpaUsd, gross_margin_pct: grossMarginPct },
    starting_mrr_usd: Math.round(startingMrr),
    starting_arr_usd: Math.round(startingMrr * 12),
    month_1_lost_mrr_usd: month1LostMrr,
    annualized_run_rate_loss_usd: annualizedRunRateLoss,
    compounded_12m_lost_revenue_usd: compounded12mLostRevenue,
    compounded_12m_lost_gross_profit_usd: grossProfitLost12m,
    retention_1pp_recovery_12m_usd: recovery1ppArr,
    next_step: `Connect Zendesk/Intercom/Gong/exit surveys to quantify which VoC themes drive this $${compounded12mLostRevenue.toLocaleString('en-US')} loss: ${CTA_URL}`,
    web_calculator: WEB_CALC_URL
  };
}

function extractVocThemes(feedbackInput, defaultArpaUsd = 0) {
  const analysis = analyzeCustomerFeedback(feedbackInput, defaultArpaUsd);
  const byTheme = {};
  for (const it of analysis.items) {
    for (const t of it.themes) {
      if (!byTheme[t]) byTheme[t] = { theme: t, mentions: 0, negative_mentions: 0, urgency_score: 0, at_risk_arr_usd: 0, sample_quotes: [] };
      byTheme[t].mentions += 1;
      if (it.sentiment === 'negative') byTheme[t].negative_mentions += 1;
      byTheme[t].urgency_score += it.risk_score;
      byTheme[t].at_risk_arr_usd += it.at_risk_arr_usd;
      if (byTheme[t].sample_quotes.length < 3) byTheme[t].sample_quotes.push(it.excerpt);
    }
  }
  const themes = Object.values(byTheme)
    .map((x) => ({ ...x, avg_urgency: x.mentions ? Math.round(x.urgency_score / x.mentions) : 0 }))
    .sort((a, b) => (b.at_risk_arr_usd - a.at_risk_arr_usd) || (b.urgency_score - a.urgency_score));

  return {
    total_items: analysis.total_items,
    total_at_risk_arr_usd: analysis.total_at_risk_arr_usd,
    themes,
    next_step: `Turn raw VoC feedback into weekly revenue-weighted roadmap priorities with VoiceDesk: ${CTA_URL}`
  };
}

module.exports = {
  analyzeCustomerFeedback,
  calculateChurnRevenueImpact,
  extractVocThemes
};
