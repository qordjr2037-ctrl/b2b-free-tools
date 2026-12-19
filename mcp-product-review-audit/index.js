#!/usr/bin/env node
"use strict";

const THEMES = [
  ["Sizing / Fit", /\b(size|sizing|small|large|tight|loose|fit|short|long|shrink|shrunk)\b/i],
  ["Shipping / Delivery", /\b(ship|shipping|deliver|delivery|late|delay|delayed|arrived|carrier|tracking|lost)\b/i],
  ["Product Quality / Defect", /\b(broke|broken|defect|rip|ripped|tear|torn|stitch|cheap|flimsy|leak|leaking|stopped working|stain|smell)\b/i],
  ["Packaging / Damage", /\b(box|package|packaging|dented|crushed|damaged|open|missing part)\b/i],
  ["Support / Returns", /\b(support|refund|return|exchange|customer service|no reply|unresponsive|rude)\b/i],
  ["Price / Value", /\b(price|expensive|overpriced|not worth|value)\b/i]
];

function detectTheme(text) {
  for (const [name, rx] of THEMES) {
    if (rx.test(text)) return name;
  }
  return "General Experience";
}

function parseReviews(raw) {
  const lines = String(raw || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const items = [];
  for (const line of lines) {
    const m = line.match(/^([1-5])(?:\s*stars?|\s*★)?\s*[|,\t:-]\s*(.+)$/i);
    if (m) {
      const rating = Number(m[1]);
      const rest = m[2].trim();
      const verified = /\bverified\b/i.test(rest) || !/\bunverified\b/i.test(rest);
      items.push({ rating, text: rest.replace(/\|\s*(un)?verified/i, "").trim(), verified });
    } else {
      const rating = /\b(love|great|perfect|amazing|awesome|fast|soft)\b/i.test(line) ? 5 :
                     /\b(broke|late|terrible|worst|small|cheap|damaged|refund)\b/i.test(line) ? 2 : 3;
      items.push({ rating, text: line, verified: true });
    }
  }
  return items;
}

function auditProductReviews({ reviews_text, store_name = "Your Store" }) {
  const items = parseReviews(reviews_text);
  const total = items.length;
  if (!total) return { store_name, total: 0, avg_rating: 0, negative_share_pct: 0, verified_share_pct: 0, themes: [] };
  const avg = items.reduce((s, r) => s + r.rating, 0) / total;
  const neg = items.filter(r => r.rating <= 3);
  const ver = items.filter(r => r.verified).length;
  const buckets = {};
  for (const r of neg) {
    const t = detectTheme(r.text);
    buckets[t] = buckets[t] || { theme: t, count: 0, examples: [] };
    buckets[t].count++;
    if (buckets[t].examples.length < 2) buckets[t].examples.push(r.text.slice(0, 120));
  }
  const themes = Object.values(buckets).sort((a, b) => b.count - a.count);
  return {
    store_name,
    total,
    avg_rating: Number(avg.toFixed(2)),
    negative_count: neg.length,
    negative_share_pct: Number(((neg.length / total) * 100).toFixed(1)),
    verified_share_pct: Number(((ver / total) * 100).toFixed(1)),
    top_negative_theme: themes[0] ? themes[0].theme : "None",
    themes
  };
}

function draftReviewReplies({ reviews_text, brand_name = "our team", support_email = "support@yourstore.com" }) {
  const items = parseReviews(reviews_text);
  return items.map((r, idx) => {
    const theme = detectTheme(r.text);
    let reply;
    if (r.rating >= 4) {
      reply = `Thank you so much for sharing this ${r.rating}-star review! We are thrilled you had a great experience with ${brand_name} and truly appreciate your support.`;
    } else if (theme === "Sizing / Fit") {
      reply = `Thank you for the honest feedback on fit. We are sorry this size did not work as expected — please reach out to ${support_email} with your order number for a quick, free size exchange and we will share your note with our fit team.`;
    } else if (theme === "Shipping / Delivery" || theme === "Packaging / Damage") {
      reply = `We are very sorry your order arrived late or damaged. Please email ${support_email} with your order number so ${brand_name} can send a priority replacement or refund right away.`;
    } else {
      reply = `Thank you for letting us know about your experience (${theme}). This is below the standard we set at ${brand_name} — please contact ${support_email} with your order number so we can make this right immediately.`;
    }
    return { index: idx + 1, rating: r.rating, theme, review_snippet: r.text.slice(0, 90), suggested_reply: reply };
  });
}

function calculateReviewConversionRoi({ monthly_orders = 800, aov_usd = 78, current_review_rate_pct = 2.5, target_review_rate_pct = 11.0, monthly_sessions = 35000, current_cvr_pct = 2.2 }) {
  const curReviews = Math.round(monthly_orders * (current_review_rate_pct / 100));
  const tgtReviews = Math.round(monthly_orders * (target_review_rate_pct / 100));
  const extraReviews = Math.max(0, tgtReviews - curReviews);
  // Conservative benchmark: moving from sparse to verified review coverage lifts PDP CVR by +8% relative (capped at +15%)
  const relLift = Math.min(0.15, Math.max(0.03, (target_review_rate_pct - current_review_rate_pct) * 0.01));
  const newCvr = current_cvr_pct * (1 + relLift);
  const extraOrders = Math.round(monthly_sessions * ((newCvr - current_cvr_pct) / 100));
  const extraMonthlyRev = Math.round(extraOrders * aov_usd);
  return {
    current_monthly_reviews: curReviews,
    projected_monthly_reviews: tgtReviews,
    incremental_monthly_reviews: extraReviews,
    projected_cvr_pct: Number(newCvr.toFixed(2)),
    relative_cvr_lift_pct: Number((relLift * 100).toFixed(1)),
    incremental_monthly_orders: extraOrders,
    incremental_monthly_revenue_usd: extraMonthlyRev,
    incremental_annual_revenue_usd: extraMonthlyRev * 12
  };
}

const TOOL_DEFS = [
  {
    name: "audit_product_reviews",
    description: "Audit product reviews for average rating, negative share, verified-buyer ratio, and top defect themes.",
    inputSchema: {
      type: "object",
      properties: {
        reviews_text: { type: "string", description: "One review per line, e.g. '2 | Runs way too small after first wash | verified'" },
        store_name: { type: "string", description: "Optional store name" }
      },
      required: ["reviews_text"]
    }
  },
  {
    name: "draft_review_replies",
    description: "Draft concise, policy-safe merchant replies for 1-5 star product reviews.",
    inputSchema: {
      type: "object",
      properties: {
        reviews_text: { type: "string", description: "One review per line" },
        brand_name: { type: "string" },
        support_email: { type: "string" }
      },
      required: ["reviews_text"]
    }
  },
  {
    name: "calculate_review_conversion_roi",
    description: "Estimate incremental monthly and annual revenue from automated post-delivery review invitations and verified widgets.",
    inputSchema: {
      type: "object",
      properties: {
        monthly_orders: { type: "number" },
        aov_usd: { type: "number" },
        current_review_rate_pct: { type: "number" },
        target_review_rate_pct: { type: "number" },
        monthly_sessions: { type: "number" },
        current_cvr_pct: { type: "number" }
      }
    }
  }
];

function handleCall(name, args) {
  if (name === "audit_product_reviews") return auditProductReviews(args || {});
  if (name === "draft_review_replies") return draftReviewReplies(args || {});
  if (name === "calculate_review_conversion_roi") return calculateReviewConversionRoi(args || {});
  throw new Error("Unknown tool: " + name);
}

if (process.argv.includes("--self-test")) {
  const sample = "5 | Super soft cotton and fast shipping | verified\n2 | Runs way too small in the shoulders after one wash | verified\n1 | Box arrived crushed and stitching tore on day 2 | verified\n3 | Good quality but delivery took 12 days | unverified";
  const a = auditProductReviews({ reviews_text: sample, store_name: "Demo Apparel" });
  const d = draftReviewReplies({ reviews_text: sample, brand_name: "Demo Apparel" });
  const r = calculateReviewConversionRoi({ monthly_orders: 800, aov_usd: 78 });
  if (a.total !== 4 || a.negative_count !== 3 || d.length !== 4 || r.incremental_monthly_revenue_usd <= 0) {
    console.error("SELF-TEST FAILED", { a, d, r });
    process.exit(1);
  }
  console.log("SELF-TEST PASS", JSON.stringify({ avg_rating: a.avg_rating, top_theme: a.top_negative_theme, replies: d.length, lift_usd: r.incremental_monthly_revenue_usd }));
  process.exit(0);
}

const readline = require("readline");
const rl = readline.createInterface({ input: process.stdin, terminal: false });
function send(obj) { process.stdout.write(JSON.stringify(obj) + "\n"); }

rl.on("line", (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (method === "initialize") {
    return send({ jsonrpc: "2.0", id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "product-review-audit-mcp", version: "1.0.0" } } });
  }
  if (method === "notifications/initialized") return;
  if (method === "tools/list") {
    return send({ jsonrpc: "2.0", id, result: { tools: TOOL_DEFS } });
  }
  if (method === "tools/call") {
    try {
      const out = handleCall(params.name, params.arguments);
      return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] } });
    } catch (e) {
      return send({ jsonrpc: "2.0", id, error: { code: -32602, message: e.message } });
    }
  }
  if (id !== undefined) {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + method } });
  }
});
