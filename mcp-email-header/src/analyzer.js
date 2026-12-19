'use strict';

const TWO_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'com.au', 'net.au', 'co.kr', 'or.kr',
  'co.jp', 'ne.jp', 'com.br', 'co.nz', 'co.in', 'com.sg', 'com.mx'
]);

function unfold(raw) {
  return String(raw || '').replace(/\r\n/g, '\n').replace(/\n[ \t]+/g, ' ');
}

function parseHeaders(raw) {
  const out = [];
  for (const line of unfold(raw).split('\n')) {
    const m = line.match(/^([A-Za-z0-9-]+):\s*(.*)$/);
    if (m) out.push([m[1].toLowerCase(), m[2].trim()]);
  }
  return out;
}

function getFirst(h, name) {
  for (const [k, v] of h) if (k === name) return v;
  return '';
}

function getAll(h, name) {
  return h.filter(([k]) => k === name).map(([, v]) => v);
}

function parseAddress(val) {
  const s = String(val || '');
  const m = s.match(/<([^>]+)>/);
  const email = (m ? m[1] : s).trim().toLowerCase();
  const domain = (email.split('@')[1] || '').replace(/[>\s;].*$/, '');
  const displayName = (s.split('<')[0] || '').replace(/"/g, '').trim();
  return { email, domain, displayName };
}

function registrableDomain(domain) {
  const clean = String(domain || '').trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const last2 = parts.slice(-2).join('.');
  return TWO_PART_TLDS.has(last2) ? parts.slice(-3).join('.') : last2;
}

function levenshtein(a, b) {
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      m[i][j] = Math.min(
        m[i - 1][j] + 1,
        m[i][j - 1] + 1,
        m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return m[a.length][b.length];
}

function checkLookalike(senderDomain, trustedDomains) {
  const srcOrg = registrableDomain(senderDomain);
  const trusted = Array.isArray(trustedDomains)
    ? trustedDomains
    : String(trustedDomains || '').split(/[\s,]+/);
  const matches = [];
  for (const raw of trusted) {
    const tOrg = registrableDomain(raw);
    if (!tOrg || !srcOrg || tOrg === srcOrg) continue;
    const dist = levenshtein(srcOrg, tOrg);
    if (dist > 0 && dist <= 2) {
      matches.push({
        sender_org: srcOrg,
        trusted_org: tOrg,
        edit_distance: dist,
        severity: dist === 1 ? 'critical' : 'high',
        reason: `Sender domain "${srcOrg}" is ${dist} edit(s) away from trusted domain "${tOrg}" (likely typosquatting/BEC lookalike).`
      });
    }
  }
  return { sender_org: srcOrg, lookalike_detected: matches.length > 0, matches };
}

function analyzeEmailHeaders(rawHeaders, trustedDomains = []) {
  const h = parseHeaders(rawHeaders);
  if (!h.length) {
    return {
      verdict: 'invalid',
      risk_score: 0,
      flags: [{ severity: 'high', code: 'no_headers', message: 'No RFC 5322 headers found. Paste the full raw header block.' }],
      auth: {},
      hops: [],
      next_steps: ['Copy full Internet headers from Outlook (View message details) or Gmail (Show original).']
    };
  }

  const flags = [];
  let score = 0;
  const addFlag = (severity, code, message, points) => {
    flags.push({ severity, code, message });
    score += points;
  };

  const from = parseAddress(getFirst(h, 'from'));
  const replyToRaw = getFirst(h, 'reply-to');
  const returnPathRaw = getFirst(h, 'return-path');
  const ar = getAll(h, 'authentication-results')
    .concat(getAll(h, 'arc-authentication-results'))
    .join(' ; ')
    .toLowerCase();

  const extractAuth = (key) => {
    const m = ar.match(new RegExp(`\\b${key}=([a-z0-9_-]+)`));
    return m ? m[1] : '';
  };

  const spf = extractAuth('spf');
  const dkim = extractAuth('dkim');
  const dmarc = extractAuth('dmarc');
  const compauth = extractAuth('compauth');
  const compReason = (ar.match(/compauth=[a-z]+\s+reason=(\d{3})/) || [])[1] || '';

  if (!dmarc) addFlag('warn', 'dmarc_missing', 'DMARC result not found in Authentication-Results.', 10);
  else if (dmarc !== 'pass' && dmarc !== 'bestguesspass') {
    addFlag('critical', 'dmarc_fail', `DMARC=${dmarc} — From domain (${from.domain || 'unknown'}) did not authenticate; treat as spoofed until verified.`, 40);
  }

  if (!spf) addFlag('warn', 'spf_missing', 'SPF result not found in Authentication-Results.', 5);
  else if (spf !== 'pass') addFlag('high', 'spf_fail', `SPF=${spf}.`, 20);

  if (!dkim) addFlag('warn', 'dkim_missing', 'DKIM result not found in Authentication-Results.', 5);
  else if (dkim !== 'pass') addFlag('high', 'dkim_fail', `DKIM=${dkim}.`, 20);

  if (compauth && compauth !== 'pass') {
    addFlag('high', 'compauth_fail', `Microsoft compauth=${compauth}${compReason ? ' reason=' + compReason : ''}.`, 25);
  } else if (compReason && (/^[49]/.test(compReason))) {
    addFlag('warn', 'compauth_bypass', `Microsoft compauth bypassed (reason=${compReason}) — check Exchange transport rules/allow lists.`, 15);
  }

  if (replyToRaw) {
    const rt = parseAddress(replyToRaw);
    if (rt.domain && from.domain && registrableDomain(rt.domain) !== registrableDomain(from.domain)) {
      addFlag('critical', 'reply_to_mismatch', `Reply-To domain (${rt.domain}) differs from From domain (${from.domain}) — classic invoice/payroll BEC pattern.`, 35);
    }
  }

  if (returnPathRaw) {
    const rp = parseAddress(returnPathRaw);
    if (rp.domain && from.domain && registrableDomain(rp.domain) !== registrableDomain(from.domain)) {
      addFlag('warn', 'return_path_mismatch', `Return-Path domain (${rp.domain}) differs from From (${from.domain}).`, 10);
    }
  }

  if (from.displayName && /@/.test(from.displayName)) {
    const nd = (from.displayName.match(/@([a-z0-9.-]+)/i) || [])[1];
    if (nd && from.domain && registrableDomain(nd) !== registrableDomain(from.domain)) {
      addFlag('critical', 'display_name_spoof', `Display name embeds address (${from.displayName}) different from actual sender (${from.email}).`, 35);
    }
  }

  const lookalike = checkLookalike(from.domain, trustedDomains);
  for (const m of lookalike.matches) {
    addFlag(m.severity, 'lookalike_domain', m.reason, m.severity === 'critical' ? 40 : 25);
  }

  const sclRaw = getFirst(h, 'x-ms-exchange-organization-scl');
  if (sclRaw !== '') {
    const scl = parseInt(sclRaw, 10);
    if (scl >= 5) addFlag('high', 'm365_scl_high', `Microsoft SCL=${scl} (Exchange classified as spam/high-risk).`, 20);
    else if (scl === -1) addFlag('warn', 'm365_scl_bypass', 'Microsoft SCL=-1 (spam filtering bypassed by allow rule/safe sender).', 10);
  }

  const forefront = getFirst(h, 'x-forefront-antispam-report');
  const catMatch = forefront.match(/CAT:(PHSH|HPHSH|SPOOF|BULK|SPM)/i);
  if (catMatch) {
    addFlag('high', 'forefront_cat', `X-Forefront-Antispam-Report CAT:${catMatch[1].toUpperCase()}.`, 20);
  }

  const received = getAll(h, 'received').reverse();
  const hops = [];
  let prevTime = null;
  received.forEach((r, idx) => {
    const parts = r.split(';');
    const dt = new Date(parts[parts.length - 1].trim());
    const fromHost = (r.match(/from\s+(\S+)/i) || [])[1] || '';
    const byHost = (r.match(/by\s+([^\s;]+)/i) || [])[1] || '';
    const ip = (r.match(/\[(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:]{6,})\]/i) || [])[1] || '';
    let delaySec = null;
    if (prevTime && !isNaN(dt) && !isNaN(prevTime)) {
      delaySec = Math.round((dt - prevTime) / 1000);
      if (delaySec > 600) {
        addFlag('warn', 'hop_delay', `Hop ${idx + 1} delayed ${delaySec}s — inspect relay ${fromHost || ip}.`, 5);
      }
    }
    if (!isNaN(dt)) prevTime = dt;
    hops.push({
      hop: idx + 1,
      from_host: fromHost,
      ip,
      by_host: byHost,
      time_utc: isNaN(dt) ? '' : dt.toISOString(),
      delay_sec: delaySec
    });
  });

  const verdict = score >= 60 ? 'critical' : score >= 35 ? 'high' : score >= 15 ? 'medium' : 'low';
  const nextSteps = [];
  if (verdict === 'critical' || verdict === 'high') {
    nextSteps.push('Do not reply, wire funds, or open attachments; purge matching messages via Defender Threat Explorer / Content Search.');
    nextSteps.push('If From is your own domain or a trusted vendor with DMARC=pass, check Entra ID sign-in logs and Get-InboxRule for account takeover.');
    nextSteps.push('Need a full M365 sign-in log + BEC takeover timeline and containment report? https://4eok.185.8.106.224.sslip.io/h/K120?utm_source=mcp-email-header');
  } else {
    nextSteps.push('Note: valid SPF/DKIM/DMARC does not rule out a compromised legitimate mailbox — verify payment changes by phone.');
    nextSteps.push('Browser analyzer: https://qordjr2037-ctrl.github.io/b2b-free-tools/email-header-analyzer/?ref=mcp');
  }

  return {
    verdict,
    risk_score: Math.min(100, score),
    from,
    auth: { spf, dkim, dmarc, compauth, compauth_reason: compReason, scl: sclRaw || null },
    flags,
    hops,
    next_steps: nextSteps
  };
}

module.exports = { analyzeEmailHeaders, checkLookalike, registrableDomain };
