#!/usr/bin/env node
"use strict";

const MATERIALS = {
  "6061-T6": { name: "Aluminum 6061-T6", density_g_cm3: 2.70, usd_per_kg: 9.5, machinability: 1.00, min_wall_mm: 0.8 },
  "7075-T6": { name: "Aluminum 7075-T6", density_g_cm3: 2.81, usd_per_kg: 15.0, machinability: 0.90, min_wall_mm: 0.8 },
  "304-SS":  { name: "Stainless Steel 304", density_g_cm3: 8.00, usd_per_kg: 11.0, machinability: 0.45, min_wall_mm: 0.8 },
  "316-SS":  { name: "Stainless Steel 316", density_g_cm3: 8.00, usd_per_kg: 14.0, machinability: 0.40, min_wall_mm: 0.8 },
  "1018-ST": { name: "Mild Steel 1018", density_g_cm3: 7.87, usd_per_kg: 5.5, machinability: 0.65, min_wall_mm: 0.8 },
  "TI-64":   { name: "Titanium Ti-6Al-4V", density_g_cm3: 4.43, usd_per_kg: 68.0, machinability: 0.25, min_wall_mm: 1.0 },
  "DELRIN":  { name: "Acetal (Delrin/POM)", density_g_cm3: 1.41, usd_per_kg: 14.0, machinability: 1.35, min_wall_mm: 1.5 },
  "BRASS":   { name: "Brass 360 Free-Machining", density_g_cm3: 8.50, usd_per_kg: 18.0, machinability: 1.30, min_wall_mm: 0.8 }
};

const FINISHES = {
  "as-machined": { name: "As-Machined (125 Ra)", setup_usd: 0, per_part_usd: 0 },
  "bead-blast":  { name: "Bead Blast (Matte)", setup_usd: 25, per_part_usd: 3.5 },
  "anodize-ii":  { name: "Anodize Type II (Clear/Black)", setup_usd: 65, per_part_usd: 4.5 },
  "anodize-iii": { name: "Hardcoat Anodize Type III", setup_usd: 95, per_part_usd: 8.0 },
  "passivate":   { name: "Passivation (ASTM A967)", setup_usd: 55, per_part_usd: 3.0 },
  "powder-coat": { name: "Powder Coat", setup_usd: 85, per_part_usd: 7.5 }
};

const TOLERANCE_MULT = {
  "standard": 1.00,  // +-0.125 mm (+-0.005 in)
  "tight":    1.28,  // +-0.050 mm (+-0.002 in)
  "precision":1.65,  // +-0.025 mm (+-0.001 in)
  "ultra":    2.30   // +-0.012 mm (+-0.0005 in)
};

function estimateCncQuote(args) {
  const matKey = String(args.material || "6061-T6").toUpperCase();
  const mat = MATERIALS[matKey] || MATERIALS["6061-T6"];
  const finKey = String(args.finish || "as-machined").toLowerCase();
  const fin = FINISHES[finKey] || FINISHES["as-machined"];
  const tolKey = String(args.tolerance || "standard").toLowerCase();
  const tolMult = TOLERANCE_MULT[tolKey] || 1.0;

  const length_mm = Math.max(5, Number(args.length_mm || 100));
  const width_mm  = Math.max(5, Number(args.width_mm  || 60));
  const height_mm = Math.max(2, Number(args.height_mm || 25));
  const removal_pct = Math.min(95, Math.max(10, Number(args.removal_pct || 60)));
  const setups = Math.min(6, Math.max(1, Math.round(Number(args.setups || 2))));
  const holes = Math.max(0, Math.round(Number(args.holes || 4)));
  const pockets = Math.max(0, Math.round(Number(args.pockets || 2)));
  const shop_rate_usd = Math.max(40, Number(args.shop_rate_usd || 95));
  const qty = Math.max(1, Math.round(Number(args.quantity || 25)));
  const margin_pct = Math.min(70, Math.max(10, Number(args.margin_pct || 35)));

  // Stock billet with 6mm allowance per axis
  const stock_cm3 = ((length_mm + 6) * (width_mm + 6) * (height_mm + 6)) / 1000;
  const stock_kg = (stock_cm3 * mat.density_g_cm3) / 1000;
  const material_unit_usd = stock_kg * mat.usd_per_kg * 1.15; // 15% scrap/saw allowance

  // Cycle time (minutes per part)
  const removed_cm3 = (length_mm * width_mm * height_mm / 1000) * (removal_pct / 100);
  const base_mrr_cm3_min = 18 * mat.machinability; // conservative 3-axis MRR
  const rough_min = removed_cm3 / base_mrr_cm3_min;
  const feature_min = (holes * 0.75 + pockets * 2.2) / mat.machinability;
  const finish_pass_min = (2 * (length_mm * width_mm + width_mm * height_mm + length_mm * height_mm) / 10000) * 1.4 / mat.machinability;
  const cycle_min = Math.max(2.5, (rough_min + feature_min + finish_pass_min) * tolMult);

  // Setup & programming
  const setup_hours = setups * 0.65 + (pockets > 3 ? 0.5 : 0.25) + (tolMult > 1.5 ? 0.5 : 0);
  const setup_total_usd = setup_hours * shop_rate_usd;

  function calcQty(q) {
    const learning = q >= 250 ? 0.84 : q >= 50 ? 0.90 : q >= 10 ? 0.95 : 1.00;
    const mach_unit = (cycle_min * learning / 60) * shop_rate_usd;
    const setup_unit = setup_total_usd / q;
    const fin_unit = fin.per_part_usd + (fin.setup_usd / q);
    const direct_unit = material_unit_usd + mach_unit + setup_unit + fin_unit;
    const sell_unit = direct_unit / (1 - margin_pct / 100);
    return {
      quantity: q,
      unit_price_usd: Number(sell_unit.toFixed(2)),
      extended_usd: Number((sell_unit * q).toFixed(2)),
      breakdown_unit_usd: {
        material: Number(material_unit_usd.toFixed(2)),
        machining: Number(mach_unit.toFixed(2)),
        setup_amortized: Number(setup_unit.toFixed(2)),
        finish: Number(fin_unit.toFixed(2)),
        direct_cost: Number(direct_unit.toFixed(2))
      }
    };
  }

  const breaks = Array.from(new Set([1, 10, 50, 250, qty])).sort((a, b) => a - b).map(calcQty);
  const selected = calcQty(qty);

  return {
    material: mat.name,
    finish: fin.name,
    tolerance: tolKey,
    bounding_box_mm: [length_mm, width_mm, height_mm],
    stock_weight_kg: Number(stock_kg.toFixed(3)),
    cycle_time_min: Number(cycle_min.toFixed(1)),
    setup_hours: Number(setup_hours.toFixed(2)),
    selected_quote: selected,
    price_breaks: breaks,
    lead_time_days: tolMult >= 1.65 ? 10 : fin.setup_usd > 0 ? 7 : 5
  };
}

function checkDfmWarnings(args) {
  const matKey = String(args.material || "6061-T6").toUpperCase();
  const mat = MATERIALS[matKey] || MATERIALS["6061-T6"];
  const min_wall_mm = Number(args.min_wall_mm ?? 1.5);
  const pocket_depth_mm = Number(args.pocket_depth_mm ?? 15);
  const corner_radius_mm = Number(args.corner_radius_mm ?? 3.0);
  const min_hole_mm = Number(args.min_hole_mm ?? 4.0);
  const hole_depth_mm = Number(args.hole_depth_mm ?? 12.0);
  const tolerance_mm = Number(args.tolerance_mm ?? 0.125);
  const thread_depth_ratio = Number(args.thread_depth_ratio ?? 2.0);
  const has_undercuts = Boolean(args.has_undercuts);
  const setups = Math.round(Number(args.setups || 2));

  const warnings = [];
  if (min_wall_mm < mat.min_wall_mm) {
    warnings.push({
      rule: "THIN_WALL",
      severity: "HIGH",
      detail: `Minimum wall ${min_wall_mm}mm is below ${mat.min_wall_mm}mm recommended for ${mat.name}.`,
      cost_impact: "+20% to +45% (chatter / warp risk)",
      fix: `Increase wall thickness to >= ${mat.min_wall_mm}mm.`
    });
  }
  const pocketRatio = corner_radius_mm > 0 ? pocket_depth_mm / (corner_radius_mm * 2) : 99;
  if (corner_radius_mm < 1.0) {
    warnings.push({
      rule: "SHARP_INTERNAL_CORNER",
      severity: "HIGH",
      detail: `Internal corner radius ${corner_radius_mm}mm requires micro endmill or EDM.`,
      cost_impact: "+30% to +80%",
      fix: "Add internal corner fillet >= 1.5mm (or dogbone relief for mating parts)."
    });
  } else if (pocketRatio > 4.0) {
    warnings.push({
      rule: "DEEP_POCKET_RATIO",
      severity: "MEDIUM",
      detail: `Pocket depth-to-tool-diameter ratio is ${pocketRatio.toFixed(1)}:1 (> 4:1 limit).`,
      cost_impact: "+15% to +35% (slow feeds, long-reach tooling)",
      fix: `Increase internal corner radius to >= ${(pocket_depth_mm / 8).toFixed(1)}mm or reduce pocket depth.`
    });
  }
  if (min_hole_mm < 1.5) {
    warnings.push({
      rule: "MICRO_HOLE",
      severity: "HIGH",
      detail: `Minimum hole diameter ${min_hole_mm}mm (< 1.5mm) has high drill breakage risk.`,
      cost_impact: "+25%",
      fix: "Increase hole diameter to >= 2.0mm or specify EDM."
    });
  }
  if (min_hole_mm > 0 && (hole_depth_mm / min_hole_mm) > 6.0) {
    warnings.push({
      rule: "DEEP_HOLE",
      severity: "MEDIUM",
      detail: `Hole depth/diameter ratio is ${(hole_depth_mm / min_hole_mm).toFixed(1)}:1 (> 6:1).`,
      cost_impact: "+15% (peck drilling / parabolic flutes)",
      fix: "Keep blind holes <= 4x diameter or use through-holes."
    });
  }
  if (tolerance_mm < 0.025) {
    warnings.push({
      rule: "ULTRA_TIGHT_TOLERANCE",
      severity: "HIGH",
      detail: `Tolerance +- ${tolerance_mm}mm requires CMM inspection and grinding/jig boring.`,
      cost_impact: "+65% to +130%",
      fix: "Apply tight tolerances only to critical mating features; keep general tolerance +-0.125mm."
    });
  }
  if (thread_depth_ratio > 3.0) {
    warnings.push({
      rule: "DEEP_THREAD",
      severity: "LOW",
      detail: `Thread depth ${thread_depth_ratio}xD exceeds 3xD (adds no strength, risks tap breakage).`,
      cost_impact: "+10%",
      fix: "Limit tapped thread engagement to 1.5x–2.5x diameter."
    });
  }
  if (has_undercuts) {
    warnings.push({
      rule: "UNDERCUT_FEATURE",
      severity: "MEDIUM",
      detail: "Undercuts require T-slot/lollipop cutters or 5-axis indexing.",
      cost_impact: "+20% to +50%",
      fix: "Use standard T-slot dimensions or redesign to eliminate undercuts."
    });
  }
  if (setups > 3) {
    warnings.push({
      rule: "HIGH_SETUP_COUNT",
      severity: "MEDIUM",
      detail: `${setups} machining setups increase fixture cost and datum stack-up.`,
      cost_impact: "+15% per extra setup",
      fix: "Consolidate features onto 2–3 orthogonal faces or quote 5-axis."
    });
  }

  const high = warnings.filter(w => w.severity === "HIGH").length;
  const med = warnings.filter(w => w.severity === "MEDIUM").length;
  const score = Math.max(0, 100 - high * 22 - med * 10 - (warnings.length - high - med) * 5);

  return {
    manufacturability_score: score,
    grade: score >= 85 ? "READY_TO_QUOTE" : score >= 60 ? "REVIEW_DFM" : "HIGH_RISK_REQUOTE",
    warning_count: warnings.length,
    warnings
  };
}

function draftRfqQuoteEmail(args) {
  const buyer = args.buyer_name || "Engineering Team";
  const company = args.shop_name || "Precision CNC Machine Shop";
  const part = args.part_name || "Machined Housing Rev A";
  const quote = estimateCncQuote(args);
  const dfm = checkDfmWarnings(args);
  const q = quote.selected_quote;
  const breaksText = quote.price_breaks
    .map(b => `  - Qty ${b.quantity}: $${b.unit_price_usd.toFixed(2)}/ea ($${b.extended_usd.toFixed(2)} total)`)
    .join("\n");
  const dfmText = dfm.warnings.length
    ? dfm.warnings.map(w => `  - [${w.severity}] ${w.rule}: ${w.fix} (${w.cost_impact})`).join("\n")
    : "  - No DFM blockers detected; part is ready for immediate 3-axis CNC production.";

  return {
    subject: `Quote Ready: ${part} (${quote.material}, Qty ${q.quantity} @ $${q.unit_price_usd.toFixed(2)}/ea)`,
    body: [
      `Hi ${buyer},`,
      ``,
      `Thank you for sending over the RFQ for ${part}. Here is your itemized CNC machining quote:`,
      ``,
      `Material: ${quote.material} | Finish: ${quote.finish} | Tolerance: ${quote.tolerance}`,
      `Lead Time: ${quote.lead_time_days} business days ARO`,
      ``,
      `Pricing & Quantity Breaks:`,
      breaksText,
      ``,
      `Manufacturability (DFM) Notes (Score ${dfm.manufacturability_score}/100):`,
      dfmText,
      ``,
      `Reply "APPROVE" with your PO number to lock in spindle time this week.`,
      ``,
      `Best regards,`,
      `Estimating Team — ${company}`
    ].join("\n"),
    followup_day3_subject: `Quick follow-up: ${part} CNC quote ($${q.unit_price_usd.toFixed(2)}/ea, ${quote.lead_time_days}-day lead)`
  };
}

const TOOLS = [
  {
    name: "estimate_cnc_quote",
    description: "Estimate CNC milling/turning RFQ unit price, cycle time, setup hours, and quantity price breaks (Paperless Parts style).",
    inputSchema: {
      type: "object",
      properties: {
        material: { type: "string", description: "6061-T6, 7075-T6, 304-SS, 316-SS, 1018-ST, TI-64, DELRIN, BRASS" },
        finish: { type: "string", description: "as-machined, bead-blast, anodize-ii, anodize-iii, passivate, powder-coat" },
        tolerance: { type: "string", description: "standard, tight, precision, ultra" },
        length_mm: { type: "number" },
        width_mm: { type: "number" },
        height_mm: { type: "number" },
        removal_pct: { type: "number" },
        setups: { type: "number" },
        holes: { type: "number" },
        pockets: { type: "number" },
        shop_rate_usd: { type: "number" },
        quantity: { type: "number" },
        margin_pct: { type: "number" }
      }
    }
  },
  {
    name: "check_dfm_warnings",
    description: "Audit CNC part geometry against 8 manufacturability (DFM) rules: thin walls, deep pockets, sharp corners, micro/deep holes, ultra-tight tolerances, threads, undercuts, and setup count.",
    inputSchema: {
      type: "object",
      properties: {
        material: { type: "string" },
        min_wall_mm: { type: "number" },
        pocket_depth_mm: { type: "number" },
        corner_radius_mm: { type: "number" },
        min_hole_mm: { type: "number" },
        hole_depth_mm: { type: "number" },
        tolerance_mm: { type: "number" },
        thread_depth_ratio: { type: "number" },
        has_undercuts: { type: "boolean" },
        setups: { type: "number" }
      }
    }
  },
  {
    name: "draft_rfq_quote_email",
    description: "Generate a complete buyer-ready CNC digital quote email with price breaks, DFM cost-saving notes, and a 3-day follow-up subject line.",
    inputSchema: {
      type: "object",
      properties: {
        buyer_name: { type: "string" },
        shop_name: { type: "string" },
        part_name: { type: "string" },
        material: { type: "string" },
        finish: { type: "string" },
        tolerance: { type: "string" },
        length_mm: { type: "number" },
        width_mm: { type: "number" },
        height_mm: { type: "number" },
        quantity: { type: "number" }
      }
    }
  }
];

function handleTool(name, args) {
  if (name === "estimate_cnc_quote") return estimateCncQuote(args || {});
  if (name === "check_dfm_warnings") return checkDfmWarnings(args || {});
  if (name === "draft_rfq_quote_email") return draftRfqQuoteEmail(args || {});
  throw new Error("Unknown tool: " + name);
}

if (process.argv.includes("--self-test")) {
  const q = estimateCncQuote({ material: "6061-T6", length_mm: 120, width_mm: 80, height_mm: 30, quantity: 50, finish: "anodize-ii", tolerance: "tight" });
  const d = checkDfmWarnings({ material: "6061-T6", min_wall_mm: 0.5, pocket_depth_mm: 30, corner_radius_mm: 0.8, tolerance_mm: 0.015 });
  const e = draftRfqQuoteEmail({ buyer_name: "Alex", part_name: "Sensor Bracket", material: "6061-T6", quantity: 50 });
  if (!(q.selected_quote.unit_price_usd > 0 && d.warning_count >= 3 && e.subject.includes("Sensor Bracket"))) {
    console.error("SELF_TEST_FAIL");
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, unit_price_50: q.selected_quote.unit_price_usd, dfm_warnings: d.warning_count, dfm_score: d.manufacturability_score }));
  process.exit(0);
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf("\n")) !== -1) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    let req;
    try { req = JSON.parse(line); } catch (_) { continue; }
    const id = req.id;
    const send = obj => process.stdout.write(JSON.stringify(obj) + "\n");
    if (req.method === "initialize") {
      send({ jsonrpc: "2.0", id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "cnc-rfq-quote-mcp", version: "1.0.0" } } });
    } else if (req.method === "notifications/initialized") {
      // no-op
    } else if (req.method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    } else if (req.method === "tools/call") {
      try {
        const res = handleTool(req.params && req.params.name, (req.params && req.params.arguments) || {});
        send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(res, null, 2) }] } });
      } catch (err) {
        send({ jsonrpc: "2.0", id, error: { code: -32602, message: String(err.message || err) } });
      }
    } else if (id !== undefined) {
      send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + req.method } });
    }
  }
});
