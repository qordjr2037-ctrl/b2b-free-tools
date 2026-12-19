#!/usr/bin/env node
'use strict';

const readline = require('readline');
const { analyzeChurnReasons, calculateNrrGrr } = require('../src/analyzer');

const SERVER_INFO = { name: 'saas-churn-nrr-mcp', version: '1.0.0' };
const TOOLS = [
  {
    name: 'analyze_churn_reasons',
    description: 'Group free-text SaaS cancellation reasons with MRR into 8 standard churn categories, split avoidable vs unavoidable churn, and rank by lost MRR & annualized ARR.',
    inputSchema: {
      type: 'object',
      properties: {
        cancellations: {
          type: 'string',
          description: 'Lines formatted as "<reason>, <mrr>" (e.g. "Missing Salesforce integration, 450\\nToo expensive, 299").'
        },
        starting_mrr: {
          type: 'number',
          description: 'Optional starting period MRR in USD to compute monthly revenue churn %.'
        }
      },
      required: ['cancellations']
    }
  },
  {
    name: 'calculate_nrr_grr',
    description: 'Compute monthly & annualized Gross Revenue Retention (GRR), Net Revenue Retention (NRR), net MRR delta, 12-month compounded ARR trajectory, and SaaS benchmark tier.',
    inputSchema: {
      type: 'object',
      properties: {
        starting_mrr: { type: 'number', description: 'Starting MRR at period open (USD).' },
        expansion_mrr: { type: 'number', description: 'Expansion / upsell MRR during period (USD).' },
        contraction_mrr: { type: 'number', description: 'Downgrade / contraction MRR during period (USD).' },
        churned_mrr: { type: 'number', description: 'Churned / cancelled MRR during period (USD).' }
      },
      required: ['starting_mrr']
    }
  }
];

if (process.argv.includes('--self-test')) {
  const sample = 'Missing Salesforce integration, 450\nToo expensive after renewal, 299\nCompany was acquired, 640\nReports kept timing out, 510';
  const r1 = analyzeChurnReasons(sample, 100000);
  const r2 = calculateNrrGrr({ starting_mrr: 100000, expansion_mrr: 4200, contraction_mrr: 1200, churned_mrr: 1899 });
  if (r1.accounts_analyzed !== 4 || r1.total_lost_mrr !== 1899 || r2.ending_mrr !== 101101) {
    console.error('SELF_TEST_FAILED', { r1, r2 });
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, analyze_churn_reasons: r1, calculate_nrr_grr: r2 }, null, 2));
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
      if (name === 'analyze_churn_reasons') {
        out = analyzeChurnReasons(args.cancellations || '', args.starting_mrr);
      } else if (name === 'calculate_nrr_grr') {
        out = calculateNrrGrr(args);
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
