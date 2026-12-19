#!/usr/bin/env node
'use strict';

const readline = require('readline');
const { triageSecurityQuestionnaire, calculateQuestionnaireRoi } = require('../src/analyzer');

const SERVER_INFO = { name: 'security-questionnaire-mcp', version: '1.0.0' };
const TOOLS = [
  {
    name: 'triage_security_questionnaire',
    description: 'Offline triage for SIG Lite, CAIQ, VSAQ, and enterprise security questionnaires: classifies questions by SOC 2 domain, maps citations against your policy text, and flags missing evidence gaps.',
    inputSchema: {
      type: 'object',
      properties: {
        questions: {
          type: 'string',
          description: 'Newline-separated security questionnaire questions.'
        },
        policy_text: {
          type: 'string',
          description: 'Optional policy snippets, SOC 2 summary, or past approved answers to cite against.'
        }
      },
      required: ['questions']
    }
  },
  {
    name: 'calculate_security_questionnaire_roi',
    description: 'Calculate engineering/security hours spent on enterprise security questionnaires, automation savings, ROI multiple, and payback days.',
    inputSchema: {
      type: 'object',
      properties: {
        monthly_questionnaires: { type: 'number', description: 'Security questionnaires received per month (default 6).' },
        avg_questions_per_sheet: { type: 'number', description: 'Average questions per questionnaire (default 120).' },
        hourly_rate_usd: { type: 'number', description: 'Blended security/SE hourly cost in USD (default 140).' },
        minutes_per_question: { type: 'number', description: 'Manual minutes per question including review (default 4).' }
      }
    }
  }
];

if (process.argv.includes('--self-test')) {
  const sampleQ = '1. Is customer data encrypted at rest using AES-256 and in transit via TLS 1.2+?\n2. Do you enforce MFA and SSO (SAML) for production access?\n3. What is your RPO and RTO for disaster recovery failover?';
  const sampleP = 'All customer data is encrypted at rest with AES-256 via AWS KMS and in transit using TLS 1.3. Production infrastructure enforces Okta SSO with hardware MFA and RBAC.';
  const r1 = triageSecurityQuestionnaire(sampleQ, sampleP);
  const r2 = calculateQuestionnaireRoi({ monthly_questionnaires: 8, avg_questions_per_sheet: 150, hourly_rate_usd: 150, minutes_per_question: 4 });
  if (r1.questions_analyzed !== 3 || r1.cited_draft_count !== 2 || r1.evidence_gap_count !== 1 || r2.net_monthly_savings_usd <= 0) {
    console.error('SELF_TEST_FAILED', { r1, r2 });
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, triage_security_questionnaire: r1, calculate_security_questionnaire_roi: r2 }, null, 2));
  process.exit(0);
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch (e) {
    return;
  }
  const { id, method, params } = req;
  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    });
  } else if (method === 'notifications/initialized') {
    // no-op
  } else if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  } else if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    try {
      let out;
      if (name === 'triage_security_questionnaire') {
        out = triageSecurityQuestionnaire(args.questions || '', args.policy_text || '');
      } else if (name === 'calculate_security_questionnaire_roi') {
        out = calculateQuestionnaireRoi(args);
      } else {
        throw new Error(`Unknown tool: ${name}`);
      }
      send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] }
      });
    } catch (err) {
      send({
        jsonrpc: '2.0',
        id,
        result: { isError: true, content: [{ type: 'text', text: String(err.message || err) }] }
      });
    }
  } else if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
