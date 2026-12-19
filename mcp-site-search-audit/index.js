#!/usr/bin/env node
"use strict";
const readline = require("readline");

const COMMON_SYNONYMS = {
  sso: ["single sign-on", "saml", "oidc"],
  mfa: ["2fa", "two-factor", "multi-factor"],
  "2fa": ["mfa", "two-factor", "totp"],
  auth: ["authentication", "login", "sign-in"],
  k8s: ["kubernetes", "helm", "kubectl"],
  api: ["rest", "endpoint", "sdk"],
  billing: ["invoice", "payment", "subscription"],
  webhook: ["callback", "event hook", "http push"],
  rbac: ["roles", "permissions", "access control"],
  rate: ["throttling", "quota", "429"]
};

function auditZeroResultQueries(args) {
  const rows = Array.isArray(args.queries) ? args.queries : [];
  const ticketCost = Number(args.support_ticket_cost_usd || 18);
  const deflectRate = Number(args.ticket_deflection_rate || 0.25);

  let totalSearches = 0, zeroSearches = 0, noClickSearches = 0;
  const zeroList = [], noClickList = [];

  for (const r of rows) {
    const q = String(r.query || "").trim();
    if (!q) continue;
    const searches = Math.max(1, Number(r.searches || 1));
    const results = Number(r.results_count ?? 1);
    const clicks = Number(r.clicks ?? 0);
    totalSearches += searches;
    if (results <= 0) {
      zeroSearches += searches;
      zeroList.push({ query: q, searches, action: "ADD_SYNONYM_OR_DOC", est_monthly_ticket_cost_usd: Math.round(searches * deflectRate * ticketCost) });
    } else if (clicks <= 0) {
      noClickSearches += searches;
      noClickList.push({ query: q, searches, results_count: results, action: "PIN_RESULT_OR_REWRITE_SNIPPET", est_monthly_ticket_cost_usd: Math.round(searches * deflectRate * 0.6 * ticketCost) });
    }
  }
  zeroList.sort((a, b) => b.searches - a.searches);
  noClickList.sort((a, b) => b.searches - a.searches);
  const zeroRate = totalSearches ? Math.round((zeroSearches / totalSearches) * 1000) / 10 : 0;
  const noClickRate = totalSearches ? Math.round((noClickSearches / totalSearches) * 1000) / 10 : 0;
  const estMonthlyCost = zeroList.reduce((s, x) => s + x.est_monthly_ticket_cost_usd, 0) + noClickList.reduce((s, x) => s + x.est_monthly_ticket_cost_usd, 0);

  return {
    total_searches: totalSearches,
    zero_result_searches: zeroSearches,
    zero_result_rate_pct: zeroRate,
    no_click_searches: noClickSearches,
    no_click_rate_pct: noClickRate,
    est_monthly_support_leak_usd: estMonthlyCost,
    status: zeroRate >= 10 ? "CRITICAL" : zeroRate >= 5 ? "NEEDS_TUNING" : "HEALTHY",
    top_zero_result_queries: zeroList.slice(0, 15),
    top_no_click_queries: noClickList.slice(0, 10)
  };
}

function suggestSearchSynonyms(args) {
  const queries = Array.isArray(args.queries) ? args.queries : [];
  const rules = [];
  const seen = new Set();
  for (const raw of queries) {
    const q = String(raw || "").toLowerCase().trim();
    if (!q) continue;
    for (const token of q.split(/[^a-z0-9]+/)) {
      if (COMMON_SYNONYMS[token] && !seen.has(token)) {
        seen.add(token);
        rules.push({ term: token, synonyms: COMMON_SYNONYMS[token], elastic_rule: `${token}, ${COMMON_SYNONYMS[token].join(", ")}` });
      }
    }
  }
  return { rules_count: rules.length, elastic_synonyms: rules.map(r => r.elastic_rule), rules };
}

function auditSitemapSearchReadiness(args) {
  const xml = String(args.sitemap_xml || "");
  const urls = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/gi)).map(m => m[1].trim());
  const lastmods = Array.from(xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/gi)).map(m => m[1].trim());
  const seen = new Set(), dupes = [];
  for (const u of urls) {
    if (seen.has(u)) dupes.push(u);
    else seen.add(u);
  }
  const missingLastmod = Math.max(0, urls.length - lastmods.length);
  const issues = [];
  if (urls.length === 0) issues.push("No <loc> URLs found in sitemap XML");
  if (missingLastmod > 0) issues.push(`${missingLastmod} URLs missing <lastmod> (breaks incremental re-indexing)`);
  if (dupes.length > 0) issues.push(`${dupes.length} duplicate URLs in sitemap`);
  return { url_count: urls.length, lastmod_count: lastmods.length, missing_lastmod: missingLastmod, duplicate_urls: dupes.length, ready_for_incremental_sync: issues.length === 0, issues };
}

const TOOLS = [
  {
    name: "audit_zero_result_queries",
    description: "Audit site or docs search logs to compute zero-result rate, no-click rate, estimated monthly support-ticket leak, and prioritized synonym/content fixes.",
    inputSchema: {
      type: "object",
      properties: {
        queries: {
          type: "array",
          items: {
            type: "object",
            properties: {
              query: { type: "string" },
              searches: { type: "number" },
              results_count: { type: "number" },
              clicks: { type: "number" }
            },
            required: ["query"]
          }
        },
        support_ticket_cost_usd: { type: "number" },
        ticket_deflection_rate: { type: "number" }
      },
      required: ["queries"]
    }
  },
  {
    name: "suggest_search_synonyms",
    description: "Generate Elasticsearch/SearchOne synonym rules from failed or abbreviated search queries.",
    inputSchema: {
      type: "object",
      properties: { queries: { type: "array", items: { type: "string" } } },
      required: ["queries"]
    }
  },
  {
    name: "audit_sitemap_search_readiness",
    description: "Audit a sitemap.xml payload for incremental search indexing readiness (URL count, missing lastmod tags, duplicate slugs).",
    inputSchema: {
      type: "object",
      properties: { sitemap_xml: { type: "string" } },
      required: ["sitemap_xml"]
    }
  }
];

function handleTool(name, args) {
  if (name === "audit_zero_result_queries") return auditZeroResultQueries(args || {});
  if (name === "suggest_search_synonyms") return suggestSearchSynonyms(args || {});
  if (name === "audit_sitemap_search_readiness") return auditSitemapSearchReadiness(args || {});
  throw new Error(`Unknown tool: ${name}`);
}

if (process.argv.includes("--self-test")) {
  const r1 = auditZeroResultQueries({ queries: [{ query: "sso setup", searches: 420, results_count: 0, clicks: 0 }, { query: "2fa reset", searches: 180, results_count: 0, clicks: 0 }, { query: "api key", searches: 900, results_count: 12, clicks: 640 }] });
  const r2 = suggestSearchSynonyms({ queries: ["sso setup", "2fa reset", "k8s helm"] });
  const r3 = auditSitemapSearchReadiness({ sitemap_xml: "<urlset><url><loc>https://docs.example.com/a</loc><lastmod>2026-12-19</lastmod></url><url><loc>https://docs.example.com/b</loc></url></urlset>" });
  if (r1.status !== "CRITICAL" || r2.rules_count < 3 || r3.missing_lastmod !== 1) {
    console.error("SELF-TEST FAILED", { r1, r2, r3 });
    process.exit(1);
  }
  console.log("SELF-TEST OK:", JSON.stringify({ zero_rate: r1.zero_result_rate_pct, leak_usd: r1.est_monthly_support_leak_usd, synonyms: r2.rules_count, missing_lastmod: r3.missing_lastmod }));
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const id = req.id;
  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
  const err = (code, message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n");
  if (req.method === "initialize") {
    reply({ protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "site-search-audit-mcp", version: "1.0.0" } });
  } else if (req.method === "notifications/initialized") {
    return;
  } else if (req.method === "tools/list") {
    reply({ tools: TOOLS });
  } else if (req.method === "tools/call") {
    try {
      const out = handleTool(req.params && req.params.name, (req.params && req.params.arguments) || {});
      reply({ content: [{ type: "text", text: JSON.stringify(out, null, 2) }] });
    } catch (e) {
      err(-32602, e.message);
    }
  } else if (id !== undefined) {
    err(-32601, `Method not found: ${req.method}`);
  }
});
