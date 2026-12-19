#!/usr/bin/env node
"use strict";

const readline = require("readline");

const SERVER_INFO = {
  name: "shipping-document-cross-check-mcp",
  version: "1.0.0"
};

const CTA_URL = "https://4eok.185.8.106.224.sslip.io/h/N103?utm_source=mcp&utm_medium=shipping-document-cross-check";
const WEB_TOOL_URL = "https://qordjr2037-ctrl.github.io/b2b-free-tools/shipping-document-cross-checker/?ref=mcp";

const TOOLS = [
  {
    name: "cross_check_shipping_docs",
    description: "Cross-check Commercial Invoice, Packing List, and Bill of Lading (B/L) text offline to flag package/weight/CBM/container/seal/port/shipper-consignee discrepancies and customs hold risk.",
    inputSchema: {
      type: "object",
      properties: {
        commercial_invoice: { type: "string", description: "Commercial Invoice text" },
        packing_list: { type: "string", description: "Packing List text" },
        bill_of_lading: { type: "string", description: "Bill of Lading (B/L or HBL draft) text" }
      },
      required: ["commercial_invoice", "packing_list", "bill_of_lading"]
    }
  },
  {
    name: "check_isf_10_plus_2",
    description: "Audit US Ocean Import ISF 10+2 mandatory data elements offline (IOR, Consignee, Seller, Buyer, Ship-To, Manufacturer, Country of Origin, HTS-6, Stuffing Location, Consolidator) and estimate CBP penalty exposure ($5,000/violation).",
    inputSchema: {
      type: "object",
      properties: {
        documents_text: { type: "string", description: "Combined shipping documents or ISF worksheet text" }
      },
      required: ["documents_text"]
    }
  },
  {
    name: "generate_ocean_job_file",
    description: "Extract a structured Ocean Import Job File JSON, HBL summary draft, and Arrival Notice draft from pasted shipping documents offline.",
    inputSchema: {
      type: "object",
      properties: {
        documents_text: { type: "string", description: "Combined Commercial Invoice, Packing List, and B/L text" }
      },
      required: ["documents_text"]
    }
  }
];

function extractField(text, patterns) {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) return m[1].trim();
  }
  return null;
}

function parseNumber(val) {
  if (val == null) return null;
  const cleaned = String(val).replace(/,/g, "").trim();
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseDoc(text) {
  const t = String(text || "");
  return {
    shipper: extractField(t, [/(?:shipper|exporter|seller)\s*[:\-]\s*([^\n\r]+)/i]),
    consignee: extractField(t, [/(?:consignee|importer|buyer)\s*[:\-]\s*([^\n\r]+)/i]),
    pol: extractField(t, [/(?:port of loading|pol|loading port)\s*[:\-]\s*([^\n\r]+)/i]),
    pod: extractField(t, [/(?:port of discharge|pod|discharge port|destination port)\s*[:\-]\s*([^\n\r]+)/i]),
    container: extractField(t, [/(?:container(?:\s*no\.?|\s*#)?)\s*[:\-]\s*([A-Z]{4}\s?\d{6,7})/i, /\b([A-Z]{4}\d{7})\b/]),
    seal: extractField(t, [/(?:seal(?:\s*no\.?|\s*#)?)\s*[:\-]\s*([A-Z0-9\-]{4,20})/i]),
    bl_no: extractField(t, [/(?:b\/l(?:\s*no\.?)?|bill of lading(?:\s*no\.?)?|hbl(?:\s*no\.?)?)\s*[:\-]\s*([A-Z0-9\-]{5,25})/i]),
    incoterms: extractField(t, [/(?:incoterms?|terms of delivery)\s*[:\-]\s*([A-Z]{3}\b[^\n\r]*)/i, /\b(FOB|CIF|CFR|EXW|DDP|DAP|FCA)\b/]),
    packages: parseNumber(extractField(t, [/(?:total\s+)?(?:packages?|cartons?|ctns?|pallets?|pkgs?)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i, /\b([0-9,]+)\s*(?:cartons?|ctns?|packages?|pkgs?|pallets?)\b/i])),
    gross_weight_kg: parseNumber(extractField(t, [/(?:gross\s*(?:wt|weight))\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)\s*(?:kg|kgs)?/i])),
    net_weight_kg: parseNumber(extractField(t, [/(?:net\s*(?:wt|weight))\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)\s*(?:kg|kgs)?/i])),
    cbm: parseNumber(extractField(t, [/(?:volume|measurement|cbm)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)\s*(?:cbm|m3)?/i, /\b([0-9,]+(?:\.\d+)?)\s*(?:cbm|m3)\b/i])),
    hs_code: extractField(t, [/(?:hs\s*code|hts(?:\s*code)?|tariff)\s*[:\-]\s*([0-9.\-]{6,12})/i]),
    invoice_value: extractField(t, [/(?:total\s*(?:invoice\s*)?(?:value|amount)|fob\s*value|cif\s*value)\s*[:\-]\s*((?:USD|EUR|CNY|KRW|\$)\s*[0-9,]+(?:\.\d{2})?)/i])
  };
}

function normStr(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function crossCheckShippingDocs(ciText, plText, blText) {
  const ci = parseDoc(ciText);
  const pl = parseDoc(plText);
  const bl = parseDoc(blText);
  const issues = [];

  function checkNum(field, label, severity, tolPct) {
    const vals = { CI: ci[field], PL: pl[field], BL: bl[field] };
    const present = Object.entries(vals).filter(([, v]) => v !== null);
    if (present.length < 2) {
      issues.push({
        field,
        label,
        severity: "MEDIUM",
        status: "MISSING_IN_DOCS",
        values: vals,
        note: `Present in only ${present.length}/3 documents; verify before CBP/customs filing.`
      });
      return;
    }
    const nums = present.map(([, v]) => v);
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const diff = +(max - min).toFixed(3);
    const pct = max > 0 ? +((diff / max) * 100).toFixed(2) : 0;
    if (diff > 0 && pct > tolPct) {
      issues.push({
        field,
        label,
        severity,
        status: "MISMATCH",
        values: vals,
        delta: diff,
        delta_pct: pct,
        note: `${label} differs by ${diff} (${pct}%) across documents — high risk of customs exam or carrier amendment fee ($150-$500).`
      });
    }
  }

  function checkText(field, label, severity) {
    const vals = { CI: ci[field], PL: pl[field], BL: bl[field] };
    const present = Object.entries(vals).filter(([, v]) => v);
    if (present.length < 2) return;
    const norms = new Set(present.map(([, v]) => normStr(v)));
    if (norms.size > 1) {
      issues.push({
        field,
        label,
        severity,
        status: "MISMATCH",
        values: vals,
        note: `${label} does not match across documents.`
      });
    }
  }

  checkNum("packages", "Package / Carton Count", "CRITICAL", 0);
  checkNum("gross_weight_kg", "Gross Weight (kg)", "CRITICAL", 0.5);
  checkNum("cbm", "Volume (CBM)", "HIGH", 1.0);
  checkText("container", "Container Number", "CRITICAL");
  checkText("seal", "Seal Number", "HIGH");
  checkText("shipper", "Shipper / Exporter", "HIGH");
  checkText("consignee", "Consignee / Importer", "CRITICAL");
  checkText("pol", "Port of Loading (POL)", "HIGH");
  checkText("pod", "Port of Discharge (POD)", "CRITICAL");

  if (pl.net_weight_kg !== null && pl.gross_weight_kg !== null && pl.net_weight_kg > pl.gross_weight_kg) {
    issues.push({
      field: "net_vs_gross",
      label: "Net Weight > Gross Weight",
      severity: "CRITICAL",
      status: "INVALID",
      values: { net: pl.net_weight_kg, gross: pl.gross_weight_kg },
      note: "Net weight exceeds gross weight on Packing List."
    });
  }

  const critical = issues.filter(i => i.severity === "CRITICAL").length;
  const high = issues.filter(i => i.severity === "HIGH").length;
  const riskScore = Math.min(100, critical * 30 + high * 15 + issues.filter(i => i.severity === "MEDIUM").length * 5);

  return {
    summary: {
      discrepancy_count: issues.length,
      critical_count: critical,
      high_count: high,
      customs_hold_risk_score: riskScore,
      filing_ready: critical === 0 && high === 0
    },
    extracted: { commercial_invoice: ci, packing_list: pl, bill_of_lading: bl },
    discrepancies: issues,
    automation_upgrade: {
      service: "ForwardDoc (Ocean Import Job File + HBL + Discrepancy Automation)",
      url: CTA_URL,
      free_web_checker: WEB_TOOL_URL
    }
  };
}

function checkIsf10Plus2(text) {
  const t = String(text || "");
  const elements = [
    { key: "importer_of_record", label: "Importer of Record (IOR / EIN)", re: /(?:importer of record|ior|ein|consignee tax id)\s*[:\-]\s*([^\n\r]+)/i },
    { key: "consignee_number", label: "Consignee Number", re: /(?:consignee(?:\s*no\.?|\s*number|\s*id)?)\s*[:\-]\s*([^\n\r]+)/i },
    { key: "seller", label: "Seller (Name & Address)", re: /(?:seller|exporter|shipper)\s*[:\-]\s*([^\n\r]+)/i },
    { key: "buyer", label: "Buyer (Name & Address)", re: /(?:buyer|purchaser|consignee)\s*[:\-]\s*([^\n\r]+)/i },
    { key: "ship_to_party", label: "Ship-To Party", re: /(?:ship[\s\-]*to|delivery address|final destination)\s*[:\-]\s*([^\n\r]+)/i },
    { key: "manufacturer", label: "Manufacturer / Supplier", re: /(?:manufacturer|supplier|factory)\s*[:\-]\s*([^\n\r]+)/i },
    { key: "country_of_origin", label: "Country of Origin", re: /(?:country of origin|origin)\s*[:\-]\s*([^\n\r]+)/i },
    { key: "hts_6", label: "Commodity HTSUS (6+ digits)", re: /(?:hts(?:us)?|hs\s*code|tariff)\s*[:\-]?\s*([0-9]{4}\.?[0-9]{2})/i },
    { key: "stuffing_location", label: "Container Stuffing Location", re: /(?:stuffing location|loaded at|warehouse)\s*[:\-]\s*([^\n\r]+)/i },
    { key: "consolidator", label: "Consolidator (Stuffer)", re: /(?:consolidator|stuffer|cfs)\s*[:\-]\s*([^\n\r]+)/i }
  ];

  const found = [];
  const missing = [];
  for (const el of elements) {
    const m = t.match(el.re);
    if (m && m[1] && m[1].trim().length > 1) {
      found.push({ key: el.key, label: el.label, value: m[1].trim() });
    } else {
      missing.push({ key: el.key, label: el.label });
    }
  }

  return {
    isf_ready: missing.length === 0,
    present_count: found.length,
    missing_count: missing.length,
    cbp_liquidated_damages_exposure_usd: missing.length > 0 ? 5000 : 0,
    deadline_rule: "Must be filed at least 24 hours before vessel lading at foreign port.",
    found,
    missing,
    automation_upgrade: {
      service: "ForwardDoc — Automated Ocean Import Job File & ISF Prep",
      url: CTA_URL
    }
  };
}

function generateOceanJobFile(text) {
  const d = parseDoc(text);
  const jobRef = "JOB-" + (d.container || "OCEAN").replace(/[^A-Z0-9]/g, "").slice(-6);
  return {
    job_file: {
      job_reference: jobRef,
      mode: "OCEAN_IMPORT",
      bl_number: d.bl_no || "PENDING",
      container_number: d.container || "PENDING",
      seal_number: d.seal || "PENDING",
      shipper: d.shipper || "MISSING",
      consignee: d.consignee || "MISSING",
      port_of_loading: d.pol || "MISSING",
      port_of_discharge: d.pod || "MISSING",
      incoterms: d.incoterms || "UNSPECIFIED",
      packages: d.packages,
      gross_weight_kg: d.gross_weight_kg,
      net_weight_kg: d.net_weight_kg,
      volume_cbm: d.cbm,
      hs_code_hint: d.hs_code || "VERIFY_WITH_BROKER",
      declared_value: d.invoice_value || "MISSING"
    },
    hbl_draft_header: `HBL DRAFT | Ref: ${jobRef} | Shipper: ${d.shipper || "TBD"} | Consignee: ${d.consignee || "TBD"} | ${d.pol || "POL"} -> ${d.pod || "POD"} | Container: ${d.container || "TBD"} | ${d.packages || "?"} pkgs / ${d.gross_weight_kg || "?"} kg / ${d.cbm || "?"} CBM`,
    arrival_notice_draft: `ARRIVAL NOTICE DRAFT (${jobRef}): Please prepare customs release for Consignee ${d.consignee || "TBD"} at ${d.pod || "POD"}. B/L: ${d.bl_no || "TBD"}, Container: ${d.container || "TBD"} (Seal ${d.seal || "TBD"}).`,
    automation_upgrade: {
      service: "ForwardDoc — Full Forwarder Workspace (Mailbox -> Job File + HBL + Tracking)",
      url: CTA_URL
    }
  };
}

function handleCallTool(name, args) {
  if (name === "cross_check_shipping_docs") {
    return crossCheckShippingDocs(args.commercial_invoice, args.packing_list, args.bill_of_lading);
  }
  if (name === "check_isf_10_plus_2") {
    return checkIsf10Plus2(args.documents_text);
  }
  if (name === "generate_ocean_job_file") {
    return generateOceanJobFile(args.documents_text);
  }
  throw new Error(`Unknown tool: ${name}`);
}

if (process.argv.includes("--self-test")) {
  const sampleCI = "Shipper: Ningbo Apex Precision Co Ltd\nConsignee: Pacific Industrial Supply LLC\nPort of Loading: Ningbo, China\nPort of Discharge: Los Angeles, CA\nContainer: MSKU9048215\nSeal: CN884120\nPackages: 420 cartons\nGross Weight: 8400 kg\nVolume: 28.4 CBM\nHS Code: 8481.80\nTotal Invoice Value: USD 68,400.00";
  const samplePL = "Shipper: Ningbo Apex Precision Co Ltd\nConsignee: Pacific Industrial Supply LLC\nContainer: MSKU9048215\nSeal: CN884120\nCartons: 420 cartons\nGross Weight: 8820 kg\nNet Weight: 8100 kg\nCBM: 28.4 CBM";
  const sampleBL = "B/L No: MAEU229810441\nShipper: Ningbo Apex Precision Co Ltd\nConsignee: Pacific Industrial Supply LLC\nPort of Loading: Ningbo, China\nPort of Discharge: Long Beach, CA\nContainer: MSKU9048216\nSeal: CN884120\nPackages: 420 cartons\nGross Weight: 8400 kg\nVolume: 28.4 CBM";
  const r1 = crossCheckShippingDocs(sampleCI, samplePL, sampleBL);
  const r2 = checkIsf10Plus2(sampleCI);
  const r3 = generateOceanJobFile(sampleCI + "\n" + sampleBL);
  if (r1.summary.critical_count < 2 || r2.missing_count < 1 || !r3.job_file.container_number) {
    console.error("SELF-TEST FAILED", { r1, r2, r3 });
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, discrepancies: r1.summary.discrepancy_count, critical: r1.summary.critical_count, isf_missing: r2.missing_count, job_ref: r3.job_file.job_reference }));
  process.exit(0);
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  const { id, method, params } = req;
  if (method === "notifications/initialized") return;
  if (method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: (params && params.protocolVersion) || "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    });
  }
  if (method === "tools/list") {
    return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }
  if (method === "tools/call") {
    try {
      const out = handleCallTool(params.name, params.arguments || {});
      return send({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] }
      });
    } catch (err) {
      return send({
        jsonrpc: "2.0",
        id,
        result: { isError: true, content: [{ type: "text", text: String(err.message || err) }] }
      });
    }
  }
  if (id !== undefined) {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
