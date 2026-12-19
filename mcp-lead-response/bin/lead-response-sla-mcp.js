#!/usr/bin/env node
'use strict';

const readline = require('readline');
const { auditLeadResponseSla, calculateSpeedToLeadRoi } = require('../src/analyzer');

const SERVER_INFO = { name: 'lead-response-sla-mcp', version: '1.0.0' };
const TOOLS = [
  {
    name: 'audit_lead_response_sla',
    description: 'Audit inbound lead response logs (source, response_minutes, deal_value, converted) to find >5-minute SLA breach rates, source bottlenecks, and recoverable revenue from <60s AI ISA response.',
    inputSchema: {
      type: 'object',
      properties: {
        lead_log: {
          type: 'string',
          description: 'CSV lines formatted as "source, response_minutes, deal_value, converted(yes/no)".'
        },
        default_deal_value_usd: {
          type: 'number',
          description: 'Fallback average commission or deal value in USD when omitted in a row (default 8500).'
        }
      },
      required: ['lead_log']
    }
  },
  {
    name: 'calculate_speed_to_lead_roi',
    description: 'Calculate monthly/annual recoverable revenue, ROI multiple, and payback days from cutting inbound lead response time to under 1 minute.',
    inputSchema: {
      type: 'object',
      properties: {
        monthly_leads: { type: 'number', description: 'Inbound leads received per month.' },
        current_avg_response_minutes: { type: 'number', description: 'Current average first-response time in minutes.' },
        avg_deal_value_usd: { type: 'number', description: 'Average deal or commission value in USD.' },
        current_conversion_pct: { type: 'number', description: 'Current lead-to-close conversion rate in % (e.g. 2.5).' }
      },
      required: ['monthly_leads', 'current_avg_response_minutes']
    }
  }
];

if (process.argv.includes('--self-test')) {
  const sample = 'Zillow, 0.8, 9500, yes\nZillow, 24, 9500, no\nGoogle PPC, 68, 11000, no\nWebsite Form, 145, 8500, no';
  const r1 = auditLeadResponseSla(sample, 9500);
  const r2 = calculateSpeedToLeadRoi({ monthly_leads: 300, current_avg_response_minutes: 42, avg_deal_value_usd: 9000, current_conversion_pct: 2.0 });
  if (r1.leads_analyzed !== 4 || r1.sla_breach_over_5m_count !== 3 || r2.recoverable_monthly_revenue_usd <= 0) {
    console.error('SELF_TEST_FAILED', { r1, r2 });
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, audit_lead_response_sla: r1, calculate_speed_to_lead_roi: r2 }, null, 2));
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
      if (name === 'audit_lead_response_sla') {
        out = auditLeadResponseSla(args.lead_log || '', args.default_deal_value_usd);
      } else if (name === 'calculate_speed_to_lead_roi') {
        out = calculateSpeedToLeadRoi(args);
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
