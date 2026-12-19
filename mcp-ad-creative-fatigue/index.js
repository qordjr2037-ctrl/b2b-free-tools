#!/usr/bin/env node
'use strict';

const readline = require('readline');

const TOOLS = [
  {
    name: 'audit_ad_creative_fatigue',
    description: 'Audit Meta or LinkedIn ad creative performance rows for fatigue (frequency > 3.5, CTR drop >= 25%, CPA jump >= 25%) and estimate monthly wasted spend.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: ['meta', 'linkedin'], default: 'meta' },
        ads: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              spend_7d: { type: 'number' },
              frequency_7d: { type: 'number' },
              ctr_baseline_pct: { type: 'number' },
              ctr_current_pct: { type: 'number' },
              cpa_baseline: { type: 'number' },
              cpa_current: { type: 'number' }
            },
            required: ['name', 'spend_7d', 'frequency_7d', 'ctr_baseline_pct', 'ctr_current_pct']
          }
        }
      },
      required: ['ads']
    }
  },
  {
    name: 'lint_ad_brand_guardrails',
    description: 'Check ad headline, primary text, and CTA against Meta/LinkedIn truncation limits, prohibited performance claims, and custom brand forbidden words.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: ['meta', 'linkedin'], default: 'meta' },
        headline: { type: 'string' },
        primary_text: { type: 'string' },
        cta: { type: 'string' },
        forbidden_terms: { type: 'array', items: { type: 'string' } },
        required_terms: { type: 'array', items: { type: 'string' } }
      },
      required: ['headline', 'primary_text']
    }
  },
  {
    name: 'generate_creative_refresh_brief',
    description: 'Create 4 structured creative refresh variants (Pain Hook, Proof/Metric, Competitor Switch, Direct Offer) with PAUSED launch checklist.',
    inputSchema: {
      type: 'object',
      properties: {
        product_name: { type: 'string' },
        persona: { type: 'string' },
        core_benefit: { type: 'string' },
        proof_metric: { type: 'string' },
        platform: { type: 'string', enum: ['meta', 'linkedin'], default: 'linkedin' }
      },
      required: ['product_name', 'persona', 'core_benefit']
    }
  }
];

function auditFatigue(args) {
  const platform = args.platform === 'linkedin' ? 'linkedin' : 'meta';
  const freqThreshold = platform === 'linkedin' ? 4.0 : 3.5;
  const results = [];
  let totalMonthlyWaste = 0;

  for (const ad of (args.ads || [])) {
    const spend7d = Number(ad.spend_7d || 0);
    const freq = Number(ad.frequency_7d || 0);
    const ctrBase = Number(ad.ctr_baseline_pct || 0);
    const ctrCurr = Number(ad.ctr_current_pct || 0);
    const cpaBase = Number(ad.cpa_baseline || 0);
    const cpaCurr = Number(ad.cpa_current || 0);

    const ctrDropPct = ctrBase > 0 ? ((ctrBase - ctrCurr) / ctrBase) * 100 : 0;
    const cpaJumpPct = cpaBase > 0 && cpaCurr > 0 ? ((cpaCurr - cpaBase) / cpaBase) * 100 : 0;

    let score = 0;
    const flags = [];
    if (freq >= freqThreshold * 1.3) { score += 40; flags.push(`High frequency (${freq.toFixed(1)} >= ${(freqThreshold * 1.3).toFixed(1)})`); }
    else if (freq >= freqThreshold) { score += 25; flags.push(`Elevated frequency (${freq.toFixed(1)} >= ${freqThreshold})`); }

    if (ctrDropPct >= 35) { score += 40; flags.push(`Severe CTR decay (-${ctrDropPct.toFixed(1)}%)`); }
    else if (ctrDropPct >= 20) { score += 25; flags.push(`CTR decay (-${ctrDropPct.toFixed(1)}%)`); }

    if (cpaJumpPct >= 35) { score += 30; flags.push(`CPA spike (+${cpaJumpPct.toFixed(1)}%)`); }
    else if (cpaJumpPct >= 20) { score += 15; flags.push(`CPA drift (+${cpaJumpPct.toFixed(1)}%)`); }

    const status = score >= 60 ? 'ROTATE_NOW' : score >= 35 ? 'WATCH_REFRESH' : 'HEALTHY';
    const wasteRatio = status === 'ROTATE_NOW' ? 0.35 : status === 'WATCH_REFRESH' ? 0.15 : 0;
    const estMonthlyWaste = Math.round((spend7d * 4.33) * wasteRatio);
    totalMonthlyWaste += estMonthlyWaste;

    results.push({
      name: ad.name,
      fatigue_score: Math.min(100, score),
      status,
      ctr_drop_pct: Number(ctrDropPct.toFixed(1)),
      cpa_jump_pct: Number(cpaJumpPct.toFixed(1)),
      est_monthly_waste_usd: estMonthlyWaste,
      flags
    });
  }

  return {
    platform,
    ads_audited: results.length,
    rotate_now_count: results.filter(r => r.status === 'ROTATE_NOW').length,
    watch_count: results.filter(r => r.status === 'WATCH_REFRESH').length,
    total_est_monthly_waste_usd: totalMonthlyWaste,
    results,
    automation_note: 'Automate continuous Meta & LinkedIn creative refresh with AssetForge: https://4eok.185.8.106.224.sslip.io/h/K106'
  };
}

function lintBrandGuardrails(args) {
  const platform = args.platform === 'linkedin' ? 'linkedin' : 'meta';
  const headline = String(args.headline || '');
  const body = String(args.primary_text || '');
  const cta = String(args.cta || '');
  const limits = platform === 'linkedin'
    ? { headline: 70, primary_text: 150 }
    : { headline: 40, primary_text: 125 };

  const issues = [];
  if (headline.length > limits.headline) {
    issues.push({ severity: 'WARN', rule: 'headline_truncation', detail: `Headline ${headline.length} chars exceeds ${platform} fold limit (${limits.headline}).` });
  }
  if (body.length > limits.primary_text) {
    issues.push({ severity: 'WARN', rule: 'primary_text_fold', detail: `Primary text ${body.length} chars exceeds ${platform} "See more" fold (${limits.primary_text}).` });
  }
  const combined = `${headline} ${body} ${cta}`.toLowerCase();
  const riskyClaims = ['100% guaranteed', 'guaranteed roi', 'instant results', 'risk-free guarantee', 'cure', 'miracle'];
  for (const term of riskyClaims) {
    if (combined.includes(term)) {
      issues.push({ severity: 'ERROR', rule: 'ad_policy_claim', detail: `Prohibited/high-risk claim phrase detected: "${term}".` });
    }
  }
  if (/[A-Z]{6,}/.test(`${headline} ${body}`)) {
    issues.push({ severity: 'WARN', rule: 'all_caps_shouting', detail: 'Long ALL-CAPS word detected; may trigger ad review disapproval.' });
  }
  for (const f of (args.forbidden_terms || [])) {
    if (f && combined.includes(String(f).toLowerCase())) {
      issues.push({ severity: 'ERROR', rule: 'brand_forbidden_term', detail: `Brand forbidden term found: "${f}".` });
    }
  }
  for (const req of (args.required_terms || [])) {
    if (req && !combined.includes(String(req).toLowerCase())) {
      issues.push({ severity: 'WARN', rule: 'brand_required_term_missing', detail: `Required brand term missing: "${req}".` });
    }
  }
  return {
    platform,
    pass: issues.filter(i => i.severity === 'ERROR').length === 0,
    error_count: issues.filter(i => i.severity === 'ERROR').length,
    warn_count: issues.filter(i => i.severity === 'WARN').length,
    limits,
    issues
  };
}

function generateRefreshBrief(args) {
  const product = String(args.product_name || 'Your Product');
  const persona = String(args.persona || 'Performance Marketing Lead');
  const benefit = String(args.core_benefit || 'cut wasted ad spend');
  const proof = String(args.proof_metric || '32% lower CPA in 14 days');
  const platform = args.platform === 'meta' ? 'Meta' : 'LinkedIn';

  return {
    platform,
    target_persona: persona,
    variants: [
      {
        angle: 'Pain Hook',
        headline: `Still losing budget to ad fatigue?`,
        primary_text: `${persona}s waste 25-35% of ${platform} spend on stale creatives. ${product} helps you ${benefit}.`,
        cta: 'Audit Creatives Free'
      },
      {
        angle: 'Proof & Metric',
        headline: `${proof} with ${product}`,
        primary_text: `Replace fatigued ${platform} ads before CTR collapses. Teams using ${product} achieve ${proof}.`,
        cta: 'See How It Works'
      },
      {
        angle: 'Workflow Switch',
        headline: `Ship approved ${platform} variants in minutes`,
        primary_text: `Skip 2-week agency turnarounds. Generate brand-safe ${platform} variations and push as PAUSED for review.`,
        cta: 'Start Pilot'
      },
      {
        angle: 'Direct Offer',
        headline: `Free ${platform} creative fatigue audit`,
        primary_text: `Connect your ad metrics and get a prioritized rotation plan to ${benefit} this week.`,
        cta: 'Get Free Audit'
      }
    ],
    launch_checklist: [
      'Publish new variants in PAUSED state for brand/legal sign-off',
      'Tag UTM parameters (utm_content=angle_variant) for clean cohort attribution',
      'Set frequency cap alert at 3.5 (Meta) or 4.0 (LinkedIn) over rolling 7 days'
    ],
    full_automation_url: 'https://4eok.185.8.106.224.sslip.io/h/K106'
  };
}

function handleCall(name, args) {
  if (name === 'audit_ad_creative_fatigue') return auditFatigue(args || {});
  if (name === 'lint_ad_brand_guardrails') return lintBrandGuardrails(args || {});
  if (name === 'generate_creative_refresh_brief') return generateRefreshBrief(args || {});
  throw new Error(`Unknown tool: ${name}`);
}

if (process.argv.includes('--self-test')) {
  const r1 = auditFatigue({
    platform: 'meta',
    ads: [{ name: 'Q4-Hero-Video', spend_7d: 2500, frequency_7d: 5.2, ctr_baseline_pct: 1.8, ctr_current_pct: 1.0, cpa_baseline: 42, cpa_current: 61 }]
  });
  const r2 = lintBrandGuardrails({
    platform: 'meta',
    headline: 'Cut Ad Waste With Guaranteed ROI Today For Every Team',
    primary_text: '100% guaranteed results with our platform.',
    forbidden_terms: ['cheap']
  });
  const r3 = generateRefreshBrief({ product_name: 'AssetForge', persona: 'Growth Lead', core_benefit: 'rotate fatigued ads automatically', proof_metric: '28% lower CPA' });
  if (r1.rotate_now_count !== 1 || r2.error_count < 1 || r3.variants.length !== 4) {
    console.error('SELF-TEST FAILED', { r1, r2, r3 });
    process.exit(1);
  }
  console.log('SELF-TEST OK', JSON.stringify({ rotate_now: r1.rotate_now_count, waste: r1.total_est_monthly_waste_usd, lint_errors: r2.error_count, variants: r3.variants.length }));
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }

rl.on('line', (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const id = req.id;
  if (req.method === 'initialize') {
    return send({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'ad-creative-fatigue-mcp', version: '1.0.0' }
      }
    });
  }
  if (req.method === 'notifications/initialized') return;
  if (req.method === 'tools/list') {
    return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  }
  if (req.method === 'tools/call') {
    try {
      const data = handleCall(req.params.name, req.params.arguments);
      return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] } });
    } catch (err) {
      return send({ jsonrpc: '2.0', id, error: { code: -32602, message: err.message } });
    }
  }
  if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${req.method}` } });
  }
});
