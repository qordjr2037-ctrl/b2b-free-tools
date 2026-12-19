#!/usr/bin/env node
'use strict';

const fs = require('fs');
const { analyzeEmailHeaders, checkLookalike } = require('../src/analyzer');

const SERVER_INFO = { name: 'email-header-bec-mcp', version: '1.0.0' };

const TOOLS = [
  {
    name: 'analyze_email_headers',
    description: 'Analyze raw Microsoft 365 or Gmail email headers for BEC, spoofing, DMARC/SPF/DKIM/compauth failures, Reply-To mismatch, lookalike sender domains, and Received hop delays.',
    inputSchema: {
      type: 'object',
      properties: {
        raw_headers: { type: 'string', description: 'Raw RFC 5322 email header block.' },
        trusted_domains: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of your company, bank, and vendor domains for lookalike/typosquatting detection.'
        }
      },
      required: ['raw_headers']
    }
  },
  {
    name: 'check_lookalike_domain',
    description: 'Check whether a sender domain is within edit distance 1-2 of any trusted company, bank, or supplier domain (typosquatting/BEC check).',
    inputSchema: {
      type: 'object',
      properties: {
        sender_domain: { type: 'string', description: 'Sender domain extracted from email From/Reply-To.' },
        trusted_domains: {
          type: 'array',
          items: { type: 'string' },
          description: 'Trusted domains to compare against.'
        }
      },
      required: ['sender_domain', 'trusted_domains']
    }
  }
];

function runSelfTest() {
  const sample = [
    'Received: from mail.contosso.com ([203.0.113.45]) by mx.protection.outlook.com; Sat, 19 Dec 2026 05:00:00 +0000',
    'Authentication-Results: spf=fail dkim=fail dmarc=fail compauth=fail reason=000',
    'X-MS-Exchange-Organization-SCL: 6',
    'From: "CFO Billing" <billing@contosso.com>',
    'Reply-To: payments@external-wire-desk.co',
    'Return-Path: <bounce@contosso.com>'
  ].join('\n');
  const res = analyzeEmailHeaders(sample, ['contoso.com']);
  if (res.verdict !== 'critical') {
    console.error('Self-test failed: expected critical verdict, got', res.verdict);
    process.exit(1);
  }
  const codes = new Set(res.flags.map((f) => f.code));
  for (const need of ['dmarc_fail', 'reply_to_mismatch', 'lookalike_domain']) {
    if (!codes.has(need)) {
      console.error('Self-test failed: missing flag', need);
      process.exit(1);
    }
  }
  console.log(JSON.stringify({ ok: true, verdict: res.verdict, risk_score: res.risk_score, flags: res.flags.length, hops: res.hops.length }));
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
    if (name === 'analyze_email_headers') {
      resultObj = analyzeEmailHeaders(args.raw_headers || '', args.trusted_domains || []);
    } else if (name === 'check_lookalike_domain') {
      resultObj = checkLookalike(args.sender_domain || '', args.trusted_domains || []);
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
  const trustedIdx = args.indexOf('--trusted');
  const trusted = trustedIdx >= 0 && args[trustedIdx + 1] ? args[trustedIdx + 1].split(',') : [];
  console.log(JSON.stringify(analyzeEmailHeaders(raw, trusted), null, 2));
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
