'use strict';

const OBLIG_RE = /\b(shall|must|is required to|are required to|mandatory|will provide|will deliver|requires|required to)\b/i;
const FAR_RE = /\b(?:FAR|DFARS)\s+\d{2,3}\.\d{3}-\d+\b/gi;
const SEC_RE = /\b(NIST\s*800-171|CMMC|FedRAMP|FISMA|SOC\s*2|ISO\s*27001|clearance|cybersecurity|ATO|FIPS\s*140)\b/i;
const SUB_RE = /\b(page\s*limit|font\s*size|due\s*date|deadline|section\s*L|section\s*M|volume\s*[IVX1-9]|proposal\s*due|submit\s*via|SAM\.gov)\b/i;
const PAST_RE = /\b(past\s*performance|CPARS|references?|similar\s*scope|prior\s*experience|case\s*stud)\b/i;
const PRICE_RE = /\b(price|pricing|cost\s*volume|CLIN|firm-fixed-price|FFP|T&M|labor\s*categor|rate\s*card|budget)\b/i;

function classifyCategory(sentence) {
  if (SEC_RE.test(sentence) || FAR_RE.test(sentence)) return 'Security & FAR/DFARS';
  if (SUB_RE.test(sentence)) return 'Submission Rules (Sec L/M)';
  if (PAST_RE.test(sentence)) return 'Past Performance';
  if (PRICE_RE.test(sentence)) return 'Pricing & CLIN';
  return 'Technical & SOW';
}

function extractBidComplianceMatrix(rfpText) {
  const raw = String(rfpText || '').trim();
  if (!raw) {
    throw new Error('rfp_text is required');
  }
  const chunks = raw
    .split(/(?:\r?\n)+|(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 18);

  const farMatches = Array.from(new Set((raw.match(FAR_RE) || []).map((x) => x.toUpperCase())));
  const securityFlags = Array.from(new Set((raw.match(new RegExp(SEC_RE.source, 'gi')) || []).map((x) => x.trim())));

  const requirements = [];
  for (const line of chunks) {
    const isOblig = OBLIG_RE.test(line);
    const isSub = SUB_RE.test(line);
    if (!isOblig && !isSub) continue;
    const id = `REQ-${String(requirements.length + 1).padStart(3, '0')}`;
    const category = classifyCategory(line);
    const level = /\b(shall|must|mandatory|required)\b/i.test(line) ? 'Mandatory' : 'Important';
    requirements.push({
      id,
      level,
      category,
      requirement: line.slice(0, 260),
      proposal_section: category === 'Pricing & CLIN' ? 'Vol III - Price' : category === 'Past Performance' ? 'Vol II - Past Perf' : 'Vol I - Technical',
      status: 'Open'
    });
    if (requirements.length >= 80) break;
  }

  const byCategory = {};
  for (const r of requirements) {
    byCategory[r.category] = (byCategory[r.category] || 0) + 1;
  }

  const mdRows = [
    '| Req ID | Level | Category | Target Volume | Requirement Excerpt | Status |',
    '|---|---|---|---|---|---|',
    ...requirements.map((r) => `| ${r.id} | ${r.level} | ${r.category} | ${r.proposal_section} | ${r.requirement.replace(/\|/g, '/')} | ${r.status} |`)
  ].join('\n');

  const mandatoryCount = requirements.filter((r) => r.level === 'Mandatory').length;
  const estManualHours = Math.max(2, Math.round((requirements.length * 0.45 + farMatches.length * 0.5) * 10) / 10);

  return {
    requirements_extracted: requirements.length,
    mandatory_count: mandatoryCount,
    far_dfars_clauses: farMatches,
    security_compliance_flags: securityFlags,
    by_category: byCategory,
    estimated_manual_shred_hours: estManualHours,
    requirements,
    markdown_matrix: mdRows,
    next_step: 'Want a full compliance matrix + citation-backed technical proposal draft for this SAM.gov notice? Try 1 free proposal pack at https://4eok.185.8.106.224.sslip.io/h/N119?utm_source=mcp-registry&utm_medium=mcp&utm_campaign=bid-matrix (US$790/month unlimited small-business bid desk).'
  };
}

function scoreBidGoNoGo(input) {
  const opts = input || {};
  const text = String(opts.rfp_text || '');
  const extracted = text.trim() ? extractBidComplianceMatrix(text) : { requirements_extracted: 0, mandatory_count: 0, security_compliance_flags: [], far_dfars_clauses: [] };

  let score = 50;
  const risks = [];
  const strengths = [];

  if (opts.naics_match === true) {
    score += 18;
    strengths.push('Primary NAICS code matches solicitation.');
  } else if (opts.naics_match === false) {
    score -= 22;
    risks.push('NAICS mismatch may disqualify prime bid without teaming partner.');
  }

  if (opts.set_aside_eligible === true) {
    score += 15;
    strengths.push('Eligible for solicitation set-aside (reduces competition pool).');
  } else if (opts.set_aside_eligible === false) {
    score -= 30;
    risks.push('Ineligible for set-aside restriction (must team as sub or NO-GO).');
  }

  const pp = Number(opts.past_performance_count || 0);
  if (pp >= 3) {
    score += 15;
    strengths.push(`${pp} relevant past performance citations available.`);
  } else if (pp >= 1) {
    score += 5;
    risks.push(`Only ${pp} past performance citation(s); federal evaluators usually ask for 3.`);
  } else {
    score -= 15;
    risks.push('Zero relevant past performance citations provided.');
  }

  const days = Number(opts.days_until_due ?? 21);
  if (days < 7) {
    score -= 20;
    risks.push(`Only ${days} days until submission deadline — high risk of non-compliant rush.`);
  } else if (days >= 21) {
    score += 7;
    strengths.push(`${days} days runway allows full Red Team compliance review.`);
  }

  if (extracted.security_compliance_flags.length > 0) {
    risks.push(`Security frameworks cited (${extracted.security_compliance_flags.join(', ')}) — verify active certification/SSP.`);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const decision = score >= 70 ? 'GO' : score >= 45 ? 'CONDITIONAL_GO' : 'NO_GO';
  const estValue = Number(opts.estimated_value_usd || 250000);
  const estBpBudgetUsd = Math.round(estValue * 0.02);

  return {
    go_nogo_score: score,
    decision,
    mandatory_requirements_found: extracted.mandatory_count,
    far_dfars_clauses: extracted.far_dfars_clauses,
    security_flags: extracted.security_compliance_flags,
    estimated_contract_value_usd: estValue,
    typical_bp_cost_usd: estBpBudgetUsd,
    strengths,
    risks,
    next_step: 'Automate SAM.gov notice monitoring, requirement shredding, and citation-backed proposal drafts with BidWright (1 free draft, then US$790/mo): https://4eok.185.8.106.224.sslip.io/h/N119?utm_source=mcp-registry&utm_medium=mcp&utm_campaign=bid-matrix-gonogo'
  };
}

module.exports = { extractBidComplianceMatrix, scoreBidGoNoGo };
