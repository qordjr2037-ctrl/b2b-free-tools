#!/usr/bin/env node
"use strict";

const readline = require("readline");

function round1(n) { return Math.round(n * 10) / 10; }

function auditChronicAbsenteeism(args = {}) {
  const daysElapsed = Math.max(1, Number(args.school_days_elapsed) || 40);
  const thresholdPct = Number(args.chronic_threshold_pct) || 10.0;
  const students = Array.isArray(args.students) && args.students.length ? args.students : [
    { name: "Maya Chen", grade: "6", absences: 5, unexcused: 2, tardies: 3 },
    { name: "Lucas Rivera", grade: "8", absences: 2, unexcused: 0, tardies: 1 }
  ];

  const rows = students.map(s => {
    const abs = Math.max(0, Number(s.absences) || 0);
    const unex = Math.max(0, Number(s.unexcused) || 0);
    const tardies = Math.max(0, Number(s.tardies) || 0);
    const ratePct = round1((abs / daysElapsed) * 100);
    const tier = ratePct >= thresholdPct ? "CHRONIC_TIER_3" : ratePct >= thresholdPct / 2 ? "EARLY_WARNING_TIER_2" : "SATISFACTORY_TIER_1";
    const action = tier === "CHRONIC_TIER_3"
      ? "Schedule mandatory parent conference & attendance success plan within 48h."
      : tier === "EARLY_WARNING_TIER_2"
      ? "Send supportive parent check-in notice and verify transportation/health barriers."
      : "No escalation needed; recognize positive attendance.";
    return { name: s.name || "Student", grade: String(s.grade || "K-12"), absences: abs, unexcused: unex, tardies, absence_rate_pct: ratePct, tier, recommended_action: action };
  });

  const chronicCount = rows.filter(r => r.tier === "CHRONIC_TIER_3").length;
  const warningCount = rows.filter(r => r.tier === "EARLY_WARNING_TIER_2").length;
  return {
    school_days_elapsed: daysElapsed,
    chronic_threshold_pct: thresholdPct,
    total_students: rows.length,
    chronic_count: chronicCount,
    early_warning_count: warningCount,
    chronic_rate_pct: round1((chronicCount / rows.length) * 100),
    students: rows
  };
}

function draftParentAbsenceNotice(args = {}) {
  const school = args.school_name || "Oakridge Academy";
  const parent = args.parent_name || "Parent/Guardian";
  const student = args.student_name || "Alex";
  const dateStr = args.absence_date || "today";
  const totalAbs = Number(args.total_absences) || 1;
  const lang = (args.language || "en").toLowerCase();

  if (lang === "es") {
    return {
      language: "es",
      subject: `[${school}] Verificación de asistencia de ${student} (${dateStr})`,
      body: `Estimado/a ${parent},\n\nNotamos que ${student} estuvo ausente el ${dateStr} (total acumulado: ${totalAbs} día(s)). Queremos asegurarnos de que todo esté bien en casa y compartir las tareas pendientes.\n\nPor favor responda a este correo para confirmar el motivo de la ausencia o programar una breve llamada.\n\nAtentamente,\nOficina de Asistencia — ${school}`
    };
  }
  if (lang === "ko") {
    return {
      language: "ko",
      subject: `[${school}] ${student} 학생 출결 확인 안내 (${dateStr})`,
      body: `${parent} 학부모님 안녕하세요,\n\n${student} 학생이 ${dateStr} 미확인 결석으로 기록되어 안내드립니다(누적 결석 ${totalAbs}일). 가정 내 특이사항이 없는지 확인하고자 하며, 보충 과제 안내가 필요하시면 언제든 회신 부탁드립니다.\n\n감사합니다.\n${school} 행정실 드림`
    };
  }
  return {
    language: "en",
    subject: `[${school}] Attendance Check-In for ${student} (${dateStr})`,
    body: `Hi ${parent},\n\nWe noticed ${student} was marked absent on ${dateStr} (total absences this term: ${totalAbs}). We wanted to check in to make sure everything is okay and share any makeup assignments.\n\nPlease reply to this email with the reason for the absence or let us know if you would like to schedule a quick 10-minute check-in.\n\nWarm regards,\nAttendance Office — ${school}`
  };
}

function generateStudentProgressReport(args = {}) {
  const school = args.school_name || "Oakridge Academy";
  const student = args.student_name || "Maya Chen";
  const grade = String(args.grade || "7");
  const period = args.period || "Monthly Report";
  const attendancePct = Number(args.attendance_pct) || 96.5;
  const subjects = Array.isArray(args.subjects) && args.subjects.length ? args.subjects : [
    { name: "Mathematics", score: 92, note: "Strong problem-solving in linear equations." },
    { name: "English", score: 86, note: "Thoughtful essay structure; focus on thesis clarity." }
  ];
  const avg = round1(subjects.reduce((a, s) => a + (Number(s.score) || 0), 0) / subjects.length);
  const lines = subjects.map(s => `- ${s.name}: ${s.score}% — ${s.note || "Steady progress."}`).join("\n");
  const summary = [
    `${school} — ${period}`,
    `Student: ${student} (Grade ${grade}) | Attendance: ${attendancePct}% | Average: ${avg}%`,
    "",
    "Subject Highlights:",
    lines,
    "",
    attendancePct < 90
      ? "Attendance Note: Attendance is below 90%. Let's partner on a quick support plan next week."
      : "Attendance Note: Consistent attendance is supporting strong classroom engagement."
  ].join("\n");
  return { student, grade, average_score_pct: avg, attendance_pct: attendancePct, report_text: summary };
}

const TOOLS = [
  {
    name: "audit_chronic_absenteeism",
    description: "Audit a K-12 student roster against the 10% chronic absenteeism threshold and 5% early-warning tier.",
    inputSchema: {
      type: "object",
      properties: {
        school_days_elapsed: { type: "integer", default: 40 },
        chronic_threshold_pct: { type: "number", default: 10 },
        students: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" }, grade: { type: "string" },
              absences: { type: "integer" }, unexcused: { type: "integer" }, tardies: { type: "integer" }
            }
          }
        }
      }
    }
  },
  {
    name: "draft_parent_absence_notice",
    description: "Generate a supportive parent absence check-in email or portal notice in English (en), Spanish (es), or Korean (ko).",
    inputSchema: {
      type: "object",
      properties: {
        school_name: { type: "string" }, parent_name: { type: "string" }, student_name: { type: "string" },
        absence_date: { type: "string" }, total_absences: { type: "integer" },
        language: { type: "string", enum: ["en", "es", "ko"], default: "en" }
      }
    }
  },
  {
    name: "generate_student_progress_report",
    description: "Format teacher notes, subject scores, and attendance into a parent-ready monthly progress report.",
    inputSchema: {
      type: "object",
      properties: {
        school_name: { type: "string" }, student_name: { type: "string" }, grade: { type: "string" },
        period: { type: "string" }, attendance_pct: { type: "number" },
        subjects: { type: "array", items: { type: "object", properties: { name: { type: "string" }, score: { type: "number" }, note: { type: "string" } } } }
      }
    }
  }
];

function handleRpc(msg) {
  const { id, method, params } = msg || {};
  if (method === "initialize") {
    return { jsonrpc: "2.0", id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "school-attendance-sis-mcp", version: "1.0.0" } } };
  }
  if (method === "notifications/initialized") return null;
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "tools/call") {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let out;
    if (name === "audit_chronic_absenteeism") out = auditChronicAbsenteeism(args);
    else if (name === "draft_parent_absence_notice") out = draftParentAbsenceNotice(args);
    else if (name === "generate_student_progress_report") out = generateStudentProgressReport(args);
    else return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] } };
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

if (process.argv.includes("--self-test")) {
  const a = auditChronicAbsenteeism({ school_days_elapsed: 40, students: [{ name: "Maya", grade: "6", absences: 5, unexcused: 2 }, { name: "Leo", grade: "7", absences: 1, unexcused: 0 }] });
  const n = draftParentAbsenceNotice({ student_name: "Maya", language: "es", total_absences: 5 });
  const r = generateStudentProgressReport({ student_name: "Maya", attendance_pct: 87.5 });
  if (a.chronic_count !== 1 || !n.subject.includes("Maya") || !r.report_text.includes("below 90%")) {
    console.error("SELF-TEST FAILED"); process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, chronic_count: a.chronic_count, notice_lang: n.language, avg: r.average_score_pct }));
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => {
  const t = line.trim();
  if (!t) return;
  try {
    const res = handleRpc(JSON.parse(t));
    if (res) process.stdout.write(JSON.stringify(res) + "\n");
  } catch (err) {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(err) } }) + "\n");
  }
});
