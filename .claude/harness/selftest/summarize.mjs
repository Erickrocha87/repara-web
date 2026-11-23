#!/usr/bin/env node
// Summarizes a selftest results directory: reads runs.tsv and each <id>.jsonl (claude -p stream-json)
// and prints Markdown with per-run metrics, per-model usage, agent calls (requested vs actual model),
// skill calls, permission denials, and guard blocks. Also writes summary.json next to it.
// Usage: node summarize.mjs <results-dir>
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node summarize.mjs <results-dir>");
  process.exit(64);
}

const readText = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
const fmtUsd = (n) => (typeof n === "number" ? `$${n.toFixed(4)}` : "-");
const fmtInt = (n) => (typeof n === "number" ? n.toLocaleString("en-US") : "-");
const oneLine = (s, n = 90) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const pick = (o, ...keys) => {
  for (const k of keys) if (o && o[k] !== undefined) return o[k];
  return undefined;
};

function textOf(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === "string" ? c : c?.text ?? "")).join("\n");
  return "";
}

function parseRun(file) {
  const run = {
    init: null, result: null, agents: [], skills: [], denials: [], guardBlocks: [],
    modelsByParent: new Map(), parseErrors: 0, assistantModels: new Set(), seenBlocks: new Set(),
  };
  const lines = readText(file).split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    let ev;
    try { ev = JSON.parse(line); } catch { run.parseErrors++; continue; }
    if (ev.type === "system" && ev.subtype === "init") run.init = ev;
    if (ev.type === "result") run.result = ev;
    if (ev.type === "system" && ev.subtype === "permission_denied") run.denials.push(ev);

    const parent = ev.parent_tool_use_id ?? null;
    const msg = ev.message;
    if (ev.type === "assistant" && msg) {
      if (msg.model) {
        run.assistantModels.add(msg.model);
        if (!run.modelsByParent.has(parent)) run.modelsByParent.set(parent, new Set());
        run.modelsByParent.get(parent).add(msg.model);
      }
      for (const block of Array.isArray(msg.content) ? msg.content : []) {
        if (block?.type !== "tool_use") continue;
        const input = block.input ?? {};
        if (block.name === "Agent" || block.name === "Task") {
          run.agents.push({
            id: block.id, parent,
            type: pick(input, "subagent_type", "subagentType", "agent") ?? "(default)",
            model: pick(input, "model") ?? "",
            effort: pick(input, "effort") ?? "",
            background: pick(input, "run_in_background") ? "yes" : "",
            description: pick(input, "description") ?? "",
          });
        } else if (block.name === "Skill") {
          run.skills.push(pick(input, "skill", "name", "command") ?? "?");
        }
      }
    }
    if (ev.type === "user" && msg && Array.isArray(msg.content)) {
      for (const block of msg.content) {
        if (block?.type !== "tool_result") continue;
        const t = textOf(block.content);
        const m = t.match(/Blocked by (read-only guard|write guard|planner guard)[^\n]*/);
        const key = m?.[0] ?? "";
        if (m && !run.seenBlocks.has(key)) { run.seenBlocks.add(key); run.guardBlocks.push({ parent, text: oneLine(m[0], 160) }); }
      }
    }
  }
  return run;
}

function depthOf(agent, byId) {
  let d = 0, p = agent.parent;
  while (p && byId.has(p) && d < 10) { d++; p = byId.get(p).parent; }
  return d;
}

const runsTsv = readText(path.join(dir, "runs.tsv")).split(/\r?\n/).filter(Boolean).slice(1)
  .map((l) => { const [id, exit, seconds, commit, status] = l.split("\t"); return { id, exit, seconds, commit, status: status || "-" }; });
if (fs.existsSync(path.join(dir, "report.jsonl"))) runsTsv.push({ id: "report", exit: "", seconds: "", commit: "", status: "-" });

const out = [];
const json = { runs: [], totalsByModel: {} };
out.push("# Selftest summary", "");
out.push("```", readText(path.join(dir, "env.txt")).trim(), "```", "");
const hooks = readText(path.join(dir, "hooks-check.txt")).trim();
if (hooks) out.push("## Hook checks (deterministic)", "", "```", hooks, "```", "");

const rows = [];
const details = [];
const totals = {};
for (const r of runsTsv) {
  const file = path.join(dir, `${r.id}.jsonl`);
  if (!fs.existsSync(file)) {
    rows.push(`| ${r.id} | ${r.exit} | ${r.status} | - | ${r.seconds}s | (no transcript) | | | | | | | |`); continue; }
  const run = parseRun(file);
  const res = run.result ?? {};
  const modelUsage = pick(res, "modelUsage", "model_usage") ?? {};
  for (const [model, u] of Object.entries(modelUsage)) {
    const t = (totals[model] ??= { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 });
    t.input += pick(u, "inputTokens", "input_tokens") ?? 0;
    t.output += pick(u, "outputTokens", "output_tokens") ?? 0;
    t.cacheRead += pick(u, "cacheReadInputTokens", "cache_read_input_tokens") ?? 0;
    t.cacheWrite += pick(u, "cacheCreationInputTokens", "cache_creation_input_tokens") ?? 0;
    t.cost += pick(u, "costUSD", "cost_usd") ?? 0;
  }
  const denialKey = (x) => {
    const inp = x.tool_input ?? x.toolInput ?? {};
    const what = inp.command ?? inp.file_path ?? x.message ?? JSON.stringify(inp);
    return `${x.tool_name ?? x.toolName ?? ""}|${String(what).replace(/^.*command (.*) has been denied.*$/s, "$1")}`;
  };
  const seenDenials = new Set();
  const denials = [...run.denials, ...(pick(res, "permission_denials") ?? [])]
    .filter((x) => { const k = denialKey(x); if (seenDenials.has(k)) return false; seenDenials.add(k); return true; });
  const modelsCol = Object.entries(modelUsage)
    .map(([m, u]) => `${m.replace(/^claude-/, "")} ${fmtUsd(pick(u, "costUSD", "cost_usd"))}`).join("<br>") || "-";
  const triage = String(res.result ?? "").match(/\*{0,2}Triag(?:e|em)\*{0,2}:?\*{0,2}\s*\*{0,2}([SML])\b/);
  rows.push(`| ${r.id} | ${r.exit} | ${r.status} | ${triage ? triage[1] : "-"} | ${r.seconds}s | ${pick(res, "num_turns") ?? "-"} | ${fmtUsd(pick(res, "total_cost_usd"))} | ${modelsCol} | ${run.agents.length} | ${run.skills.join(", ") || "-"} | ${denials.length} | ${run.guardBlocks.length} | ${(r.commit || "").slice(0, 8)} |`);

  const byId = new Map(run.agents.map((a) => [a.id, a]));
  const d = [];
  d.push(`## ${r.id}`, "");
  d.push(`- Main model: ${run.init?.model ?? "?"}; permission mode: ${run.init?.permissionMode ?? run.init?.permission_mode ?? "?"}; result: ${res.subtype ?? "?"}${res.is_error ? " (error)" : ""}; duration ${fmtInt(res.duration_ms)} ms`);
  const plugins = (run.init?.plugins ?? []).map((p) => p.name ?? p).join(", ");
  if (plugins) d.push(`- Plugins loaded: ${plugins}`);
  if (run.parseErrors) d.push(`- Unparseable lines: ${run.parseErrors}`);
  d.push("");
  if (run.agents.length) {
    d.push("| # | Depth | Agent | Requested model | Effort | Actual model(s) | Bg | Description |", "|---|---|---|---|---|---|---|---|");
    run.agents.forEach((a, i) => {
      const actual = [...(run.modelsByParent.get(a.id) ?? [])].map((m) => m.replace(/^claude-/, "")).join(", ") || "?";
      d.push(`| ${i + 1} | ${depthOf(a, byId)} | ${a.type} | ${a.model || "(frontmatter)"} | ${a.effort || "-"} | ${actual} | ${a.background} | ${oneLine(a.description, 60)} |`);
    });
    d.push("");
  } else {
    d.push("No subagent calls.", "");
  }
  if (denials.length) {
    d.push("Permission denials:");
    for (const x of denials.slice(0, 20)) d.push(`- ${oneLine(x.tool_name ?? x.toolName ?? "")}: ${oneLine(JSON.stringify(x.tool_input ?? x.toolInput ?? x.message ?? x), 140)}`);
    d.push("");
  }
  if (run.guardBlocks.length) {
    d.push("Guard blocks:");
    for (const g of run.guardBlocks.slice(0, 20)) d.push(`- ${g.text}`);
    d.push("");
  }
  const finalText = String(res.result ?? "").split(/\r?\n/).slice(0, 60).join("\n");
  if (finalText) d.push("<details><summary>Final message (first 60 lines)</summary>", "", finalText, "", "</details>", "");
  details.push(...d);

  json.runs.push({
    id: r.id, exit: r.exit, status: r.status, seconds: r.seconds, commit: r.commit,
    turns: pick(res, "num_turns"), costUsd: pick(res, "total_cost_usd"), modelUsage,
    agents: run.agents.map((a) => ({ ...a, actualModels: [...(run.modelsByParent.get(a.id) ?? [])], depth: depthOf(a, byId) })),
    skills: run.skills, denials: denials.length, guardBlocks: run.guardBlocks,
  });
}

out.push("## Runs", "");
out.push("| Task | Exit | Status | Level | Time | Turns | Cost (est.) | Cost by model | Agent calls | Skills | Denials | Guard blocks | Commit |");
out.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
out.push(...rows, "");

out.push("## Totals by model", "");
out.push("| Model | Input | Output | Cache read | Cache write | Cost (est.) |", "|---|---|---|---|---|---|");
let grand = 0;
for (const [m, t] of Object.entries(totals)) {
  grand += t.cost;
  out.push(`| ${m} | ${fmtInt(t.input)} | ${fmtInt(t.output)} | ${fmtInt(t.cacheRead)} | ${fmtInt(t.cacheWrite)} | ${fmtUsd(t.cost)} |`);
}
out.push(`| **total** | | | | | **${fmtUsd(grand)}** |`, "");
out.push("Costs are client-side estimates from Claude Code; on a subscription plan they indicate relative usage, not a bill.", "");
json.totalsByModel = totals;

out.push(...details);
fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify(json, null, 2));
process.stdout.write(out.join("\n") + "\n");
