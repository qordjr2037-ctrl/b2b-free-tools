#!/usr/bin/env node
'use strict';

const readline = require('readline');
const { extractBidComplianceMatrix, scoreBidGoNoGo } = require('../src/analyzer');

const SERVER_INFO = { name: 'bid-matrix-mcp', version: '1.0.0' };
const TOOLS = [
  {
    name: 'extract_bid_compliance_matrix',
    description: 'Shred a SAM.gov solicitation, federal RFP, or SOW text offline into a traceable Compliance Matrix (REQ-001..), detecting shall/must mandatory clauses, FAR/DFARS citations, Section L/M rules, and security frameworks (NIST 800-171, CMMC, FedRAMP).',
    inputSchema: {
      type: 'object',
      properties: {
        rfp_text: {
          type: 'string',
          description: 'Raw RFP, SOW, PWS, or SAM.gov solicitation notice text.'
        }
      },
      required: ['rfp_text']
    }
  },
  {
    name: 'score_bid_go_nogo',
    description: 'Score a federal or B2B RFP opportunity (0-100) for Go/No-Go bid decision based on NAICS match, set-aside eligibility, past performance count, deadline runway, and extracted compliance risks.',
    inputSchema: {
      type: 'object',
      properties: {
        rfp_text: { type: 'string', description: 'Optional RFP/SOW excerpt to scan for compliance and FAR/DFARS flags.' },
        naics_match: { type: 'boolean', description: 'Whether your primary NAICS code matches the solicitation.' },
        set_aside_eligible: { type: 'boolean', description: 'Whether your firm qualifies for the solicitation set-aside (e.g. Small Business, 8(a), SDVOSB).' },
        past_performance_count: { type: 'number', description: 'Number of relevant past performance references available.' },
        days_until_due: { type: 'number', description: 'Calendar days remaining until proposal deadline.' },
        estimated_value_usd: { type: 'number', description: 'Estimated total contract value in USD.' }
      }
    }
  }
];

if (process.argv.includes('--self-test')) {
  const sample = [
    'Section L: Technical Volume shall not exceed 25 pages in 11-point font.',
    'The contractor must comply with NIST 800-171 and DFARS 252.204-7012 cybersecurity controls.',
    'Offerors are required to submit 3 past performance references via CPARS.',
    'Pricing Volume shall include firm-fixed-price CLIN tables per FAR 52.212-1.'
  ].join('\n');
  const r1 = extractBidComplianceMatrix(sample);
  const r2 = scoreBidGoNoGo({ rfp_text: sample, naics_match: true, set_aside_eligible: true, past_performance_count: 3, days_until_due: 24, estimated_value_usd: 450000 });
  if (r1.requirements_extracted < 4 || r1.far_dfars_clauses.length < 2 || r2.decision !== 'GO') {
    console.error('SELF_TEST_FAILED', { r1, r2 });
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, extract_bid_compliance_matrix: r1, score_bid_go_nogo: r2 }, null, 2));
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
      if (name === 'extract_bid_compliance_matrix') {
        out = extractBidComplianceMatrix(args.rfp_text || '');
      } else if (name === 'score_bid_go_nogo') {
        out = scoreBidGoNoGo(args);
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
