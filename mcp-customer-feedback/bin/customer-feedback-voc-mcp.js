#!/usr/bin/env node
'use strict';

const fs = require('fs');
const { analyzeCustomerFeedback, calculateChurnRevenueImpact, extractVocThemes } = require('../src/voc');

const SERVER_INFO = { name: 'customer-feedback-voc-mcp', version: '1.0.0' };

const TOOLS = [
  {
    name: 'analyze_customer_feedback',
    description: 'Classify customer feedback, exit surveys, reviews, or support tickets offline into Voice of Customer (VoC) themes, sentiment, churn risk, and estimated ARR at risk.',
    inputSchema: {
      type: 'object',
      properties: {
        feedback: {
          description: 'Array of feedback strings/objects ({id, text, mrr_usd, account}) or newline-delimited feedback text.',
          oneOf: [
            { type: 'string' },
            { type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'object' }] } }
          ]
        },
        default_arpa_usd: {
          type: 'number',
          description: 'Optional default monthly revenue per account (USD) when item mrr_usd is omitted.'
        }
      },
      required: ['feedback']
    }
  },
  {
    name: 'calculate_churn_revenue_impact',
    description: 'Calculate monthly and 12-month compounded lost revenue, gross profit impact, and 1pp retention recovery from churn rate and ARPA.',
    inputSchema: {
      type: 'object',
      properties: {
        customers: { type: 'number', description: 'Active paying customers.' },
        monthly_churn_pct: { type: 'number', description: 'Monthly logo or revenue churn percentage (e.g. 4.5).' },
        arpa_usd: { type: 'number', description: 'Average monthly revenue per account in USD.' },
        gross_margin_pct: { type: 'number', description: 'Gross margin percentage (default 80).' }
      },
      required: ['customers', 'monthly_churn_pct', 'arpa_usd']
    }
  },
  {
    name: 'extract_voc_themes',
    description: 'Aggregate customer comments into ranked VoC themes with urgency scores, ARR at risk, and representative quotes.',
    inputSchema: {
      type: 'object',
      properties: {
        feedback: {
          description: 'Array of feedback strings/objects or newline-delimited feedback text.',
          oneOf: [
            { type: 'string' },
            { type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'object' }] } }
          ]
        },
        default_arpa_usd: {
          type: 'number',
          description: 'Optional default monthly ARPA in USD.'
        }
      },
      required: ['feedback']
    }
  }
];

function runSelfTest() {
  const sample = [
    { id: 'c1', text: 'We are canceling at end of month due to repeated sync bugs and slow support replies.', mrr_usd: 450 },
    { id: 'c2', text: 'Pricing is too expensive for our budget and missing Salesforce integration.', mrr_usd: 300 },
    { id: 'c3', text: 'Love how fast and intuitive the onboarding workflow is!', mrr_usd: 200 }
  ];
  const res = analyzeCustomerFeedback(sample, 250);
  if (res.total_items !== 3 || res.churn_risk_counts.critical < 1 || res.total_at_risk_arr_usd < 5000) {
    console.error('Self-test failed (analyze):', JSON.stringify(res));
    process.exit(1);
  }
  const calc = calculateChurnRevenueImpact({ customers: 200, monthly_churn_pct: 5, arpa_usd: 150, gross_margin_pct: 80 });
  if (calc.compounded_12m_lost_revenue_usd <= 0 || calc.retention_1pp_recovery_12m_usd <= 0) {
    console.error('Self-test failed (calc):', JSON.stringify(calc));
    process.exit(1);
  }
  const themes = extractVocThemes(sample, 250);
  if (!themes.themes.length) {
    console.error('Self-test failed (themes)');
    process.exit(1);
  }
  console.log(JSON.stringify({
    ok: true,
    items: res.total_items,
    critical: res.churn_risk_counts.critical,
    at_risk_arr_usd: res.total_at_risk_arr_usd,
    lost_12m_usd: calc.compounded_12m_lost_revenue_usd,
    themes: themes.themes.length
  }));
  process.exit(0);
}

function sendMsg(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function handleRpc(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return sendMsg({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    });
  }
  if (method === 'notifications/initialized') return;
  if (method === 'ping') return sendMsg({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') return sendMsg({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let resultObj;
    if (name === 'analyze_customer_feedback') {
      resultObj = analyzeCustomerFeedback(args.feedback || [], args.default_arpa_usd || 0);
    } else if (name === 'calculate_churn_revenue_impact') {
      resultObj = calculateChurnRevenueImpact(args);
    } else if (name === 'extract_voc_themes') {
      resultObj = extractVocThemes(args.feedback || [], args.default_arpa_usd || 0);
    } else {
      return sendMsg({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } });
    }
    return sendMsg({
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: JSON.stringify(resultObj, null, 2) }] }
    });
  }
  if (id !== undefined) {
    sendMsg({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  runSelfTest();
} else if (args.includes('--cli')) {
  const fileArg = args.find((a) => !a.startsWith('--'));
  const raw = fileArg ? fs.readFileSync(fileArg, 'utf8') : fs.readFileSync(0, 'utf8');
  console.log(JSON.stringify(analyzeCustomerFeedback(raw), null, 2));
} else {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        handleRpc(JSON.parse(line));
      } catch (err) {
        sendMsg({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } });
      }
    }
  });
}
