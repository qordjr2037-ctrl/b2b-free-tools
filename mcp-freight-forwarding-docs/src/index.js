"use strict";

const INCOTERMS_2020 = {
  EXW: { mode: "any", seller_clears_export: false, seller_pays_freight: false, seller_insures: false, risk_point: "Seller premises" },
  FCA: { mode: "any", seller_clears_export: true, seller_pays_freight: false, seller_insures: false, risk_point: "Named carrier/place" },
  FAS: { mode: "sea", seller_clears_export: true, seller_pays_freight: false, seller_insures: false, risk_point: "Alongside vessel" },
  FOB: { mode: "sea", seller_clears_export: true, seller_pays_freight: false, seller_insures: false, risk_point: "On board vessel" },
  CFR: { mode: "sea", seller_clears_export: true, seller_pays_freight: true, seller_insures: false, risk_point: "On board vessel" },
  CIF: { mode: "sea", seller_clears_export: true, seller_pays_freight: true, seller_insures: true, risk_point: "On board vessel" },
  CPT: { mode: "any", seller_clears_export: true, seller_pays_freight: true, seller_insures: false, risk_point: "First carrier" },
  CIP: { mode: "any", seller_clears_export: true, seller_pays_freight: true, seller_insures: true, risk_point: "First carrier" },
  DAP: { mode: "any", seller_clears_export: true, seller_pays_freight: true, seller_insures: false, risk_point: "Named destination (unloaded by buyer)" },
  DPU: { mode: "any", seller_clears_export: true, seller_pays_freight: true, seller_insures: false, risk_point: "Named destination (unloaded by seller)" },
  DDP: { mode: "any", seller_clears_export: true, seller_pays_freight: true, seller_insures: false, risk_point: "Named destination (import cleared)" }
};

function normalizeHs(hs) {
  return String(hs || "").replace(/[^0-9]/g, "");
}

function auditCommercialInvoiceVsPackingList(input) {
  const invoice = input.commercial_invoice || {};
  const packing = input.packing_list || {};
  const bol = input.bill_of_lading || {};
  const invItems = Array.isArray(invoice.items) ? invoice.items : [];
  const plItems = Array.isArray(packing.items) ? packing.items : [];

  const discrepancies = [];
  let riskScore = 0;

  // Header checks
  const invConsignee = String(invoice.consignee || "").trim().toLowerCase();
  const plConsignee = String(packing.consignee || "").trim().toLowerCase();
  const bolConsignee = String(bol.consignee || "").trim().toLowerCase();
  if (invConsignee && plConsignee && invConsignee !== plConsignee) {
    discrepancies.push({ severity: "HIGH", field: "consignee", detail: `CI consignee (${invoice.consignee}) != PL consignee (${packing.consignee})` });
    riskScore += 25;
  }
  if (invConsignee && bolConsignee && invConsignee !== bolConsignee) {
    discrepancies.push({ severity: "HIGH", field: "bol_consignee", detail: `CI consignee (${invoice.consignee}) != B/L consignee (${bol.consignee})` });
    riskScore += 25;
  }

  const incoterm = String(invoice.incoterm || "").trim().toUpperCase();
  if (!incoterm || !INCOTERMS_2020[incoterm]) {
    discrepancies.push({ severity: "MEDIUM", field: "incoterm", detail: `Missing or non-standard Incoterm 2020: "${invoice.incoterm || ""}"` });
    riskScore += 15;
  }

  // Line-by-line SKU comparison
  const plBySku = new Map();
  for (const it of plItems) {
    plBySku.set(String(it.sku || "").trim().toUpperCase(), it);
  }

  let calcTotalValue = 0;
  let invTotalQty = 0;
  let plTotalQty = 0;
  let totalGrossKg = 0;
  let totalNetKg = 0;

  for (const it of invItems) {
    const sku = String(it.sku || "").trim().toUpperCase();
    const qty = Number(it.qty || 0);
    const unitPrice = Number(it.unit_price || 0);
    const lineTotal = it.line_total != null ? Number(it.line_total) : qty * unitPrice;
    invTotalQty += qty;
    calcTotalValue += qty * unitPrice;

    if (Math.abs(lineTotal - qty * unitPrice) > 0.02) {
      discrepancies.push({ severity: "HIGH", field: `sku:${sku}:arithmetic`, detail: `Line total ${lineTotal} != qty(${qty}) * unit_price(${unitPrice}) = ${(qty * unitPrice).toFixed(2)}` });
      riskScore += 20;
    }

    const hs = normalizeHs(it.hs_code);
    if (hs.length < 6 || hs.length > 10) {
      discrepancies.push({ severity: "HIGH", field: `sku:${sku}:hs_code`, detail: `Invalid HS code "${it.hs_code || ""}" (must be 6-10 digits)` });
      riskScore += 20;
    }

    const plMatch = plBySku.get(sku);
    if (!plMatch) {
      discrepancies.push({ severity: "HIGH", field: `sku:${sku}:missing_in_pl`, detail: `SKU ${sku} present on Commercial Invoice (qty ${qty}) but missing from Packing List` });
      riskScore += 25;
    } else {
      const pQty = Number(plMatch.qty || 0);
      if (pQty !== qty) {
        discrepancies.push({ severity: "HIGH", field: `sku:${sku}:qty_mismatch`, detail: `SKU ${sku} qty mismatch: CI=${qty} vs PL=${pQty}` });
        riskScore += 25;
      }
      const pHs = normalizeHs(plMatch.hs_code);
      if (pHs && hs && pHs.slice(0, 6) !== hs.slice(0, 6)) {
        discrepancies.push({ severity: "HIGH", field: `sku:${sku}:hs_mismatch`, detail: `SKU ${sku} 6-digit HS mismatch: CI=${hs} vs PL=${pHs}` });
        riskScore += 20;
      }
    }
  }

  for (const it of plItems) {
    const sku = String(it.sku || "").trim().toUpperCase();
    plTotalQty += Number(it.qty || 0);
    const gross = Number(it.gross_weight_kg || 0);
    const net = Number(it.net_weight_kg || 0);
    totalGrossKg += gross;
    totalNetKg += net;
    if (gross > 0 && net > gross) {
      discrepancies.push({ severity: "HIGH", field: `sku:${sku}:weight_inversion`, detail: `SKU ${sku} net weight (${net} kg) exceeds gross weight (${gross} kg)` });
      riskScore += 25;
    }
    if (!invItems.some(x => String(x.sku || "").trim().toUpperCase() === sku)) {
      discrepancies.push({ severity: "HIGH", field: `sku:${sku}:missing_in_ci`, detail: `SKU ${sku} on Packing List but missing from Commercial Invoice` });
      riskScore += 25;
    }
  }

  if (invoice.declared_total != null && Math.abs(Number(invoice.declared_total) - calcTotalValue) > 0.05) {
    discrepancies.push({ severity: "HIGH", field: "declared_total", detail: `CI declared total (${invoice.declared_total}) != sum of lines (${calcTotalValue.toFixed(2)})` });
    riskScore += 20;
  }

  if (bol.gross_weight_kg != null && totalGrossKg > 0) {
    const diffPct = Math.abs(Number(bol.gross_weight_kg) - totalGrossKg) / totalGrossKg * 100;
    if (diffPct > 2.0) {
      discrepancies.push({ severity: "HIGH", field: "bol_gross_weight", detail: `B/L gross weight (${bol.gross_weight_kg} kg) differs from PL total (${totalGrossKg.toFixed(2)} kg) by ${diffPct.toFixed(1)}% (>2%)` });
      riskScore += 25;
    }
  }

  riskScore = Math.min(100, riskScore);
  const status = riskScore >= 50 ? "CUSTOMS_HOLD_LIKELY" : riskScore > 0 ? "REVIEW_REQUIRED" : "CLEAR";

  return {
    status,
    customs_hold_risk_score: riskScore,
    discrepancy_count: discrepancies.length,
    summary: {
      ci_items: invItems.length,
      pl_items: plItems.length,
      ci_total_qty: invTotalQty,
      pl_total_qty: plTotalQty,
      calculated_invoice_value: Number(calcTotalValue.toFixed(2)),
      pl_total_gross_kg: Number(totalGrossKg.toFixed(2)),
      pl_total_net_kg: Number(totalNetKg.toFixed(2)),
      incoterm: incoterm || "MISSING"
    },
    discrepancies,
    next_step: "Automate inbox PDF extraction, CI/PL/HBL drafting, and carrier tracking emails with ForwardDoc: https://4eok.185.8.106.224.sslip.io/h/N103?utm_source=mcp-registry"
  };
}

function validateHsAndIncoterms(input) {
  const incoterm = String(input.incoterm || "").trim().toUpperCase();
  const mode = String(input.transport_mode || "sea").trim().toLowerCase();
  const hsCodes = Array.isArray(input.hs_codes) ? input.hs_codes : [];
  const rule = INCOTERMS_2020[incoterm] || null;
  const warnings = [];

  if (!rule) {
    warnings.push(`Unknown Incoterm "${input.incoterm}". Valid 2020 codes: ${Object.keys(INCOTERMS_2020).join(", ")}`);
  } else if (rule.mode === "sea" && mode === "air") {
    warnings.push(`Incoterm ${incoterm} is sea/inland waterway only; use FCA/CPT/CIP for air freight.`);
  }

  const hsResults = hsCodes.map(raw => {
    const clean = normalizeHs(raw);
    const valid = clean.length >= 6 && clean.length <= 10;
    return { input: raw, normalized: clean, chapter: clean.slice(0, 2), heading: clean.slice(0, 4), subheading: clean.slice(0, 6), valid };
  });

  return {
    incoterm: incoterm || null,
    incoterm_rule: rule,
    transport_mode: mode,
    hs_validation: hsResults,
    warnings,
    pre_filing_checklist: [
      "Verify Shipper/Consignee/Notify Party legal names match across CI, PL, and HBL/AWB",
      "Confirm 6-digit HS subheadings match destination customs tariff",
      "Confirm PL gross weight matches B/L gross weight within 2% tolerance",
      "Attach Country of Origin certificate if preferential duty claimed"
    ],
    next_step: "https://4eok.185.8.106.224.sslip.io/h/N103?utm_source=mcp-registry"
  };
}

function calculateForwarderOpsRoi(input) {
  const shipmentsPerMonth = Math.max(1, Number(input.shipments_per_month || 200));
  const minsPerShipment = Math.max(5, Number(input.manual_doc_minutes_per_shipment || 42));
  const hourlyOpsCost = Math.max(10, Number(input.ops_hourly_cost_usd || 35));
  const discrepancyRatePct = Math.max(0, Math.min(100, Number(input.discrepancy_rate_pct || 6)));
  const avgHoldFeeUsd = Math.max(0, Number(input.avg_customs_hold_fee_usd || 350));

  const monthlyManualHours = (shipmentsPerMonth * minsPerShipment) / 60;
  const monthlyLaborCost = monthlyManualHours * hourlyOpsCost;
  const monthlyHoldCost = shipmentsPerMonth * (discrepancyRatePct / 100) * avgHoldFeeUsd;
  const totalMonthlyLeak = monthlyLaborCost + monthlyHoldCost;
  const forwardDocMonthly = 1190;
  const estSavings = totalMonthlyLeak * 0.72 - forwardDocMonthly;

  return {
    shipments_per_month: shipmentsPerMonth,
    monthly_manual_hours: Number(monthlyManualHours.toFixed(1)),
    monthly_labor_cost_usd: Number(monthlyLaborCost.toFixed(0)),
    monthly_customs_hold_risk_usd: Number(monthlyHoldCost.toFixed(0)),
    total_monthly_ops_cost_usd: Number(totalMonthlyLeak.toFixed(0)),
    forwarddoc_plan_usd: forwardDocMonthly,
    estimated_net_monthly_savings_usd: Number(estSavings.toFixed(0)),
    payback_days: estSavings > 0 ? Math.max(1, Math.round((forwardDocMonthly / (totalMonthlyLeak * 0.72)) * 30)) : null,
    cta_url: "https://4eok.185.8.106.224.sslip.io/h/N103?utm_source=mcp-registry"
  };
}

module.exports = {
  auditCommercialInvoiceVsPackingList,
  validateHsAndIncoterms,
  calculateForwarderOpsRoi
};
