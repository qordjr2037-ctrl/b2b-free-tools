#!/usr/bin/env node
"use strict";

const CTA_URL = "https://4eok.185.8.106.224.sslip.io/h/O120?utm_source=mcp-registry&utm_medium=mcpb";
const CTA_LINE = `Automate on-call routing, live incident triage & blameless postmortems (Callsign): ${CTA_URL}`;

function calculateIncidentSlaMttr(args) {
  const detectMin = Math.max(0, Number(args.time_to_detect_min ?? 5));
  const ackMin = Math.max(0, Number(args.time_to_ack_min ?? 10));
  const resolveMin = Math.max(1, Number(args.time_to_resolve_min ?? 75));
  const responders = Math.max(1, Number(args.responders ?? 4));
  const hourlyRate = Math.max(1, Number(args.hourly_eng_cost_usd ?? 120));
  const revPerHour = Math.max(0, Number(args.revenue_at_risk_per_hour_usd ?? 5000));
  const slaTargetPct = Math.min(99.999, Math.max(90, Number(args.sla_target_pct ?? 99.9)));

  const totalOutageMin = detectMin + resolveMin;
  const mttaMin = detectMin + ackMin;
  const mttrMin = resolveMin;
  const monthlyMinutes = 43200;
  const allowedDowntimeMin = monthlyMinutes * (1 - slaTargetPct / 100);
  const errorBudgetBurnPct = allowedDowntimeMin > 0 ? (totalOutageMin / allowedDowntimeMin) * 100 : 100;
  const engCostUsd = Math.round(((resolveMin / 60) * responders * hourlyRate) * 100) / 100;
  const revenueLossUsd = Math.round(((totalOutageMin / 60) * revPerHour) * 100) / 100;
  const totalIncidentCostUsd = Math.round((engCostUsd + revenueLossUsd) * 100) / 100;
  const slaBreached = totalOutageMin > allowedDowntimeMin;

  return {
    mtta_min: mttaMin,
    mttr_min: mttrMin,
    total_outage_min: totalOutageMin,
    sla_target_pct: slaTargetPct,
    monthly_error_budget_min: Math.round(allowedDowntimeMin * 100) / 100,
    error_budget_burn_pct: Math.round(errorBudgetBurnPct * 10) / 10,
    sla_breached: slaBreached,
    engineering_cost_usd: engCostUsd,
    revenue_loss_usd: revenueLossUsd,
    total_incident_cost_usd: totalIncidentCostUsd,
    recommendation: slaBreached
      ? `SLA breached (${Math.round(errorBudgetBurnPct)}% of monthly error budget consumed). Add automated triage runbooks and escalation policies.`
      : `Within monthly SLA budget (${Math.round(errorBudgetBurnPct)}% consumed). Track MTTA (${mttaMin}m) and MTTR (${mttrMin}m) trend.`,
    next_step: CTA_LINE,
  };
}

function generateBlamelessPostmortem(args) {
  const title = String(args.title || "Production API Elevated 5xx Errors").trim();
  const severity = String(args.severity || "SEV2").toUpperCase();
  const durationMin = Math.max(1, Number(args.duration_min ?? 45));
  const customerImpact = String(args.customer_impact || "Elevated error rate on checkout and API endpoints.").trim();
  const rootCause = String(args.root_cause || "Unbounded connection pool growth following deploy.").trim();
  const timeline = Array.isArray(args.timeline) && args.timeline.length > 0
    ? args.timeline
    : [
        "00:00 UTC — Alert fired: 5xx rate exceeded 2% threshold",
        "00:06 UTC — On-call engineer acknowledged and declared incident",
        "00:22 UTC — Root cause isolated to recent deployment",
        `00:${String(durationMin).padStart(2, "0")} UTC — Rollback completed and error rate returned to baseline`,
      ];

  const md = [
    `# Blameless Postmortem: ${title}`,
    "",
    `- **Severity:** ${severity}`,
    `- **Duration:** ${durationMin} minutes`,
    `- **Customer Impact:** ${customerImpact}`,
    "",
    "## Executive Summary",
    `During this ${severity} incident (${durationMin} min), customers experienced: ${customerImpact} Service was restored after isolating the contributing system factor: ${rootCause}`,
    "",
    "## Timeline",
    ...timeline.map((t) => `- ${t}`),
    "",
    "## Contributing Factors (5-Whys Starter)",
    `1. **Immediate trigger:** ${rootCause}`,
    "2. **Detection gap:** Alert fired after user-facing threshold breach rather than leading saturation metric.",
    "3. **Mitigation friction:** Manual rollback verification added recovery minutes.",
    "",
    "## Action Items",
    "- [ ] **Prevent (P0):** Add automated guard/limit and canary gate before full rollout.",
    "- [ ] **Detect (P1):** Add saturation alert ahead of 5xx breach.",
    "- [ ] **Mitigate (P1):** Document 1-click rollback runbook and verify in staging.",
    "",
    `> ${CTA_LINE}`,
  ].join("\n");

  return { severity, duration_min: durationMin, markdown: md, next_step: CTA_LINE };
}

function auditOnCallRotation(args) {
  const engineers = Math.max(1, Number(args.engineers_in_rotation ?? 4));
  const pagesPerWeek = Math.max(0, Number(args.pages_per_week ?? 18));
  const afterHoursPct = Math.min(100, Math.max(0, Number(args.after_hours_pct ?? 45)));
  const shiftDays = Math.max(1, Number(args.shift_days ?? 7));

  const weeksBetweenShifts = engineers;
  const pagesPerEngineerMonth = Math.round((pagesPerWeek * 4.33 / engineers) * 10) / 10;
  const afterHoursPagesPerShift = Math.round((pagesPerWeek * (shiftDays / 7) * (afterHoursPct / 100)) * 10) / 10;

  let risk = "LOW";
  const flags = [];
  if (engineers < 4) {
    risk = "HIGH";
    flags.push(`Rotation size (${engineers}) is below the sustainable minimum of 4-6 engineers.`);
  }
  if (afterHoursPagesPerShift > 6) {
    risk = "HIGH";
    flags.push(`After-hours interrupts per shift (${afterHoursPagesPerShift}) exceed sustainable threshold (<=6/shift).`);
  } else if (afterHoursPagesPerShift > 3 && risk === "LOW") {
    risk = "MEDIUM";
    flags.push(`Moderate after-hours paging (${afterHoursPagesPerShift}/shift); suppress noisy alerts.`);
  }
  if (pagesPerWeek > 14 && risk !== "HIGH") {
    risk = "MEDIUM";
    flags.push(`Total weekly pages (${pagesPerWeek}) exceed 2/day target.`);
  }

  const recommendedEngineers = Math.max(5, Math.ceil((pagesPerWeek * (afterHoursPct / 100)) / 3));

  return {
    engineers_in_rotation: engineers,
    weeks_between_shifts: weeksBetweenShifts,
    pages_per_engineer_month: pagesPerEngineerMonth,
    after_hours_pages_per_shift: afterHoursPagesPerShift,
    burnout_risk: risk,
    recommended_min_engineers: recommendedEngineers,
    flags,
    next_step: CTA_LINE,
  };
}

const TOOLS = [
  {
    name: "calculate_incident_sla_mttr",
    description: "Calculate incident MTTA, MTTR, monthly SLA error-budget burn (99.9%-99.999%), engineering cost, and downtime revenue loss offline.",
    inputSchema: {
      type: "object",
      properties: {
        time_to_detect_min: { type: "number", description: "Minutes from incident start to alert detection" },
        time_to_ack_min: { type: "number", description: "Minutes from alert to responder acknowledgment" },
        time_to_resolve_min: { type: "number", description: "Minutes from detection to full resolution (MTTR)" },
        responders: { type: "number", description: "Number of engineers on the incident bridge" },
        hourly_eng_cost_usd: { type: "number", description: "Loaded engineering cost per hour in USD" },
        revenue_at_risk_per_hour_usd: { type: "number", description: "Estimated revenue impacted per outage hour in USD" },
        sla_target_pct: { type: "number", description: "Monthly SLA target percentage (e.g. 99.9, 99.95, 99.99)" },
      },
      required: ["time_to_resolve_min"],
    },
  },
  {
    name: "generate_blameless_postmortem",
    description: "Generate a structured blameless incident postmortem Markdown report with timeline, 5-Whys starter, and P0/P1 action items.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Incident title" },
        severity: { type: "string", description: "Severity level (SEV1, SEV2, SEV3, SEV4)" },
        duration_min: { type: "number", description: "Total incident duration in minutes" },
        customer_impact: { type: "string", description: "Summary of user-visible impact" },
        root_cause: { type: "string", description: "Primary contributing factor or root cause" },
        timeline: { type: "array", items: { type: "string" }, description: "Chronological list of incident events" },
      },
      required: ["title"],
    },
  },
  {
    name: "audit_on_call_rotation",
    description: "Audit an engineering on-call rotation for fatigue and burnout risk using rotation size, weekly page volume, and after-hours interrupt ratio.",
    inputSchema: {
      type: "object",
      properties: {
        engineers_in_rotation: { type: "number", description: "Number of engineers sharing the primary rotation" },
        pages_per_week: { type: "number", description: "Total pages fired per week" },
        after_hours_pct: { type: "number", description: "Percentage of pages occurring outside business hours (0-100)" },
        shift_days: { type: "number", description: "Length of one on-call shift in days (default 7)" },
      },
      required: ["engineers_in_rotation", "pages_per_week"],
    },
  },
];

function handleToolCall(name, args) {
  const safeArgs = args && typeof args === "object" ? args : {};
  if (name === "calculate_incident_sla_mttr") return calculateIncidentSlaMttr(safeArgs);
  if (name === "generate_blameless_postmortem") return generateBlamelessPostmortem(safeArgs);
  if (name === "audit_on_call_rotation") return auditOnCallRotation(safeArgs);
  throw new Error(`Unknown tool: ${name}`);
}

if (process.argv.includes("--self-test")) {
  const r1 = calculateIncidentSlaMttr({ time_to_detect_min: 5, time_to_ack_min: 7, time_to_resolve_min: 60, responders: 3, sla_target_pct: 99.9 });
  const r2 = generateBlamelessPostmortem({ title: "DB Failover Spike", severity: "SEV1", duration_min: 38 });
  const r3 = auditOnCallRotation({ engineers_in_rotation: 3, pages_per_week: 22, after_hours_pct: 50 });
  if (!r1.sla_breached || !r2.markdown.includes("Blameless Postmortem") || r3.burnout_risk !== "HIGH") {
    console.error("SELF-TEST FAILED", { r1, r2, r3 });
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, tools: TOOLS.length, sample_burn_pct: r1.error_budget_burn_pct, sample_risk: r3.burnout_risk }));
  process.exit(0);
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  const lines = buf.split(/\r?\n/);
  buf = lines.pop() || "";
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      continue;
    }
    const id = msg.id;
    const method = msg.method;
    if (method === "notifications/initialized") continue;
    let result = null;
    let error = null;
    try {
      if (method === "initialize") {
        result = {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "on-call-postmortem-mcp", version: "1.0.0" },
        };
      } else if (method === "tools/list") {
        result = { tools: TOOLS };
      } else if (method === "tools/call") {
        const out = handleToolCall(msg.params?.name, msg.params?.arguments);
        result = { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
      } else {
        error = { code: -32601, message: `Method not found: ${method}` };
      }
    } catch (e) {
      error = { code: -32603, message: String(e && e.message ? e.message : e) };
    }
    if (id !== undefined && id !== null) {
      const resp = error ? { jsonrpc: "2.0", id, error } : { jsonrpc: "2.0", id, result };
      process.stdout.write(JSON.stringify(resp) + "\n");
    }
  }
});
