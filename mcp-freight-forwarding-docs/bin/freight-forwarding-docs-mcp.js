#!/usr/bin/env node
"use strict";

const {
  auditCommercialInvoiceVsPackingList,
  validateHsAndIncoterms,
  calculateForwarderOpsRoi
} = require("../src/index.js");

if (process.argv.includes("--self-test")) {
  const r1 = auditCommercialInvoiceVsPackingList({
    commercial_invoice: {
      consignee: "Acme Imports LLC",
      incoterm: "FOB",
      declared_total: 12000,
      items: [
        { sku: "VALVE-100", qty: 100, unit_price: 120, hs_code: "8481.80" }
      ]
    },
    packing_list: {
      consignee: "Acme Imports LLC",
      items: [
        { sku: "VALVE-100", qty: 95, hs_code: "8481.80", gross_weight_kg: 520, net_weight_kg: 490 }
      ]
    },
    bill_of_lading: { consignee: "Acme Imports LLC", gross_weight_kg: 580 }
  });
  const r2 = validateHsAndIncoterms({ incoterm: "FOB", transport_mode: "air", hs_codes: ["8481.80", "99"] });
  const r3 = calculateForwarderOpsRoi({ shipments_per_month: 250 });
  if (r1.discrepancy_count < 2 || r2.warnings.length < 1 || r3.estimated_net_monthly_savings_usd <= 0) {
    console.error("SELF-TEST FAILED", { r1, r2, r3 });
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, discrepancies: r1.discrepancy_count, risk: r1.customs_hold_risk_score, warnings: r2.warnings.length, savings: r3.estimated_net_monthly_savings_usd }));
  process.exit(0);
}

const TOOLS = [
  {
    name: "audit_commercial_invoice_vs_packing_list",
    description: "Audit Commercial Invoice vs Packing List and Bill of Lading for SKU qty mismatches, gross/net weight inversions, >2% B/L weight variance, HS code errors, arithmetic mismatches, and customs hold risk.",
    inputSchema: {
      type: "object",
      properties: {
        commercial_invoice: { type: "object" },
        packing_list: { type: "object" },
        bill_of_lading: { type: "object" }
      },
      required: ["commercial_invoice", "packing_list"]
    }
  },
  {
    name: "validate_hs_and_incoterms",
    description: "Validate 6-10 digit HS/HTS tariff codes and Incoterms 2020 transport-mode compatibility (sea vs air) with pre-filing checklist.",
    inputSchema: {
      type: "object",
      properties: {
        incoterm: { type: "string" },
        transport_mode: { type: "string", enum: ["sea", "air", "road", "rail"] },
        hs_codes: { type: "array", items: { type: "string" } }
      },
      required: ["incoterm"]
    }
  },
  {
    name: "calculate_forwarder_ops_roi",
    description: "Calculate freight forwarder monthly ops labor cost, customs hold penalty exposure, and AI document automation ROI.",
    inputSchema: {
      type: "object",
      properties: {
        shipments_per_month: { type: "number" },
        manual_doc_minutes_per_shipment: { type: "number" },
        ops_hourly_cost_usd: { type: "number" },
        discrepancy_rate_pct: { type: "number" },
        avg_customs_hold_fee_usd: { type: "number" }
      }
    }
  }
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => {
  buf += chunk;
  let idx;
  while ((idx = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    let req;
    try { req = JSON.parse(line); } catch { continue; }
    if (req.method === "initialize") {
      send({ jsonrpc: "2.0", id: req.id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "freight-forwarding-docs-mcp", version: "1.0.0" } } });
    } else if (req.method === "notifications/initialized") {
      // no-op
    } else if (req.method === "tools/list") {
      send({ jsonrpc: "2.0", id: req.id, result: { tools: TOOLS } });
    } else if (req.method === "tools/call") {
      const name = req.params && req.params.name;
      const args = (req.params && req.params.arguments) || {};
      let out;
      if (name === "audit_commercial_invoice_vs_packing_list") out = auditCommercialInvoiceVsPackingList(args);
      else if (name === "validate_hs_and_incoterms") out = validateHsAndIncoterms(args);
      else if (name === "calculate_forwarder_ops_roi") out = calculateForwarderOpsRoi(args);
      else {
        send({ jsonrpc: "2.0", id: req.id, error: { code: -32601, message: "Unknown tool: " + name } });
        continue;
      }
      send({ jsonrpc: "2.0", id: req.id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] } });
    } else if (req.id !== undefined) {
      send({ jsonrpc: "2.0", id: req.id, error: { code: -32601, message: "Method not found" } });
    }
  }
});
