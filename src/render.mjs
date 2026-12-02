// 渲染层：把 metrics/insights 编译成「单文件、离线、可交互」的 HTML 仪表盘。
// 不使用 CDN 与图表库，图形全部是手写 SVG，双击即可在无网环境打开。

const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const css = `
:root{--bg:#0f1420;--panel:#171e2c;--panel2:#1e2738;--line:#2a3548;--txt:#e8edf6;--dim:#93a1b8;--acc:#4da3ff;--ok:#3fbf8f;--warn:#f0b23c;--risk:#ff6b6b;--grad:linear-gradient(135deg,#4da3ff,#8f6bff)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:14px/1.55 "Segoe UI","Microsoft YaHei",system-ui,sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:28px 20px 64px}
h1{font-size:22px;margin:0 0 6px;letter-spacing:.5px}
.sub{color:var(--dim);font-size:12.5px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:22px 0}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.kpi .lab{color:var(--dim);font-size:12px}.kpi .val{font-size:26px;font-weight:650;margin-top:4px}
.kpi .val small{font-size:13px;color:var(--dim);font-weight:400}
.grid{display:grid;grid-template-columns:1.15fr .85fr;gap:14px}
@media(max-width:860px){.grid{grid-template-columns:1fr}}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin-bottom:14px}
.card h2{font-size:13.5px;margin:0 0 12px;color:#cfe0f5;letter-spacing:.6px;text-transform:uppercase;font-weight:600}
.bar{display:flex;align-items:center;gap:8px;margin:7px 0;font-size:12.5px}
.bar .nm{width:74px;color:var(--dim);flex:none}
.bar .tk{flex:1;height:9px;background:var(--panel2);border-radius:6px;overflow:hidden}
.bar .fl{height:100%;background:var(--grad);border-radius:6px}
.bar .vl{width:62px;text-align:right;color:var(--dim);flex:none}
table{width:100%;border-collapse:collapse;font-size:12.8px}
th,td{padding:9px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{color:var(--dim);font-weight:600;font-size:12px;cursor:pointer;user-select:none;white-space:nowrap}
th:hover{color:var(--acc)}
tr:hover td{background:#1b2333}
.tag{display:inline-block;padding:1px 7px;border-radius:20px;font-size:11.5px;border:1px solid}
.t-ok{color:var(--ok);border-color:#2e6f57;background:#12301f}
.t-warn{color:var(--warn);border-color:#6b5426;background:#2b2313}
.t-risk{color:var(--risk);border-color:#6e3030;background:#2e1616}
.t-mut{color:var(--dim);border-color:var(--line);background:#1b2333}
.filters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
input,select{background:var(--panel2);color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:7px 10px;font-size:12.5px;outline:none}
input:focus,select:focus{border-color:var(--acc)}
.ins{border-left:3px solid var(--acc);padding:9px 12px;margin:9px 0;background:#161d2b;border-radius:0 8px 8px 0}
.ins.warn{border-color:var(--warn)}.ins.risk{border-color:var(--risk)}
.ins .t{font-weight:600;font-size:13px}.ins .e{color:var(--dim);font-size:12.3px;margin-top:3px}
.ins .a{color:#9fc2e8;font-size:12.3px;margin-top:3px}
code{background:#101725;padding:1px 5px;border-radius:5px;font-size:12px;color:#a9c7ec}
.foot{color:var(--dim);font-size:11.8px;margin-top:20px;border-top:1px solid var(--line);padding-top:12px}
.pill{font-size:11.5px;color:var(--dim);border:1px solid var(--line);border-radius:20px;padding:2px 9px;margin-right:6px}
`;

function kpiCards(m) {
  const k = m.kpi;
  const items = [
    ["在架挑战", k.totalChallenges, "分母（剔除测试挑战）"],
    ["已提交", k.submitted, `覆盖率 ${k.coverage}%`],
    ["未提交", k.missing, "缺口清单见下方表格"],
    ["待教师终审", k.pendingTeacherReview, "已评分 0 条时即瓶颈"],
    ["活跃提交日", k.activeDays, "按提交时间取日"],
  ];
  return items.map(([l, v, s]) => `<div class="kpi"><div class="lab">${esc(l)}</div><div class="val">${esc(v)}<small> ${esc(s)}</small></div></div>`).join("");
}

function donut(statusCount, total) {
  const colors = { checked: "#4da3ff", pending: "#f0b23c", failed: "#ff6b6b", rejected: "#8f6bff" };
  const r = 52, c = 2 * Math.PI * r;
  let off = 0;
  const segs = Object.entries(statusCount).map(([k, v]) => {
    const len = total ? (v / total) * c : 0;
    const s = `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${colors[k] || "#93a1b8"}" stroke-width="16" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)" />`;
    off += len;
    return s;
  });
  const legend = Object.entries(statusCount).map(([k, v]) => `<div class="bar"><span class="nm" style="width:52px"><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${colors[k] || "#93a1b8"};margin-right:6px"></i>${esc(k)}</span><span class="vl" style="width:38px">${v}</span></div>`).join("");
  return `<div style="display:flex;align-items:center;gap:16px"><svg width="140" height="140" viewBox="0 0 140 140">${segs.join("")}<text x="70" y="66" text-anchor="middle" fill="#e8edf6" font-size="20">${total}</text><text x="70" y="84" text-anchor="middle" fill="#93a1b8" font-size="10">条提交</text></svg><div style="flex:1">${legend || '<span class="sub">暂无提交</span>'}</div></div>`;
}

function familyBars(families) {
  if (!families.length) return '<span class="sub">无数据</span>';
  const max = Math.max(...families.map((f) => f.total), 1);
  return families
    .map(
      (f) => `<div class="bar"><span class="nm">${esc(f.family)}</span><span class="tk"><span class="fl" style="width:${(f.submitted / max) * 100}%"></span></span><span class="vl">${f.submitted}/${f.total}</span></div>`
    )
    .join("");
}

function timeline(tl) {
  if (!tl.length) return '<span class="sub">无数据</span>';
  const max = Math.max(...tl.map((t) => t.count), 1);
  return tl
    .map((t) => `<div class="bar"><span class="nm">${esc(t.month)}</span><span class="tk"><span class="fl" style="width:${(t.count / max) * 100}%"></span></span><span class="vl">${t.count} 条</span></div>`)
    .join("");
}

function statusTag(r) {
  if (!r.submitted) return '<span class="tag t-mut">未提交</span>';
  const cls = r.status === "checked" ? "t-ok" : r.status === "failed" || r.status === "rejected" ? "t-risk" : "t-warn";
  return `<span class="tag ${cls}">${esc(r.status)}</span>`;
}

function rowsHtml(rows) {
  return rows
    .map(
      (r) => `<tr data-fam="${esc(r.family)}" data-st="${r.submitted ? esc(r.status) : "not_submitted"}">
<td><b>${esc(r.family)}</b></td>
<td>${esc(r.title.replace(/^[A-Z]\d+[A-Z]?\s*/, ""))}</td>
<td>${statusTag(r)}</td>
<td>${esc(r.taskState || "—")}</td>
<td>${esc((r.submittedAt || "—").replace("T", " ").slice(0, 16))}</td>
<td>${r.repoUrl ? `<a href="${esc(r.repoUrl)}" target="_blank" style="color:#7fb6ee">${esc(r.repoUrl.replace("https://github.com/", ""))}</a>` : "—"}</td>
</tr>`
    )
    .join("");
}

function insightsHtml(insights) {
  return insights
    .map((i) => `<div class="ins ${i.severity}"><div class="t">${esc(i.title)}</div><div class="e">证据：${esc(i.evidence)}</div><div class="a">→ ${esc(i.action)}</div></div>`)
    .join("");
}

export function renderDashboard({ metrics: m, insights, dataset, meta }) {
  const rows = dataset.rows.slice().sort((a, b) => (a.challengeId < b.challengeId ? -1 : 1));
  const fams = [...new Set(rows.map((r) => r.family))].sort();
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>提交数据仪表盘 · ${esc(meta.title || "C6A")}</title><style>${css}</style></head>
<body><div class="wrap">
<h1>提交数据仪表盘</h1>
<div class="sub">${esc(meta.subtitle || "")}</div>
<div style="margin-top:8px"><span class="pill">数据源 ${esc(meta.source)}</span><span class="pill">生成时间 ${esc(meta.generatedAt)}</span><span class="pill">口径 ${esc(meta.scope)}</span></div>
<div class="kpis">${kpiCards(m)}</div>
<div class="grid">
  <div>
    <div class="card"><h2>提交状态分布</h2>${donut(m.statusCount, m.kpi.submitted)}</div>
    <div class="card"><h2>挑战族覆盖（已交 / 总数）</h2>${familyBars(m.families)}</div>
    <div class="card"><h2>提交时间分布（按月）</h2>${timeline(m.timeline)}</div>
  </div>
  <div>
    <div class="card"><h2>洞察与行动（规则生成，每条带证据）</h2>${insightsHtml(insights)}</div>
  </div>
</div>
<div class="card">
  <h2>明细表（可筛选 / 排序）</h2>
  <div class="filters">
    <input id="q" placeholder="搜索挑战标题…" style="min-width:190px">
    <select id="fam"><option value="">全部挑战族</option>${fams.map((f) => `<option>${esc(f)}</option>`).join("")}</select>
    <select id="st"><option value="">全部状态</option><option value="checked">checked</option><option value="pending">pending</option><option value="not_submitted">未提交</option></select>
    <span class="sub" id="cnt" style="align-self:center"></span>
  </div>
  <table id="tb"><thead><tr>
    <th data-k="0">族</th><th data-k="1">挑战</th><th data-k="2">状态</th><th data-k="3">任务态</th><th data-k="4">提交时间</th><th data-k="5">仓库</th>
  </tr></thead><tbody>${rowsHtml(rows)}</tbody></table>
</div>
<div class="foot">本文件为离线单文件产物，无外部依赖；数据来自课堂平台导出，不含他人提交。重新生成：<code>node src/cli.mjs data/challenges.json data/submissions.json output/</code></div>
</div>
<script>
(function(){
  var tb=document.getElementById('tb'),q=document.getElementById('q'),fam=document.getElementById('fam'),st=document.getElementById('st'),cnt=document.getElementById('cnt');
  var trs=[].slice.call(tb.tBodies[0].rows);
  function apply(){
    var kw=q.value.trim().toLowerCase(),f=fam.value,s=st.value,n=0;
    trs.forEach(function(tr){
      var ok=(!kw||tr.cells[1].textContent.toLowerCase().indexOf(kw)>-1)&&(!f||tr.dataset.fam===f)&&(!s||tr.dataset.st===s);
      tr.style.display=ok?'':'none'; if(ok)n++;
    });
    cnt.textContent='显示 '+n+' / '+trs.length;
  }
  [q,fam,st].forEach(function(el){el.addEventListener('input',apply)});
  var dir={};
  [].slice.call(tb.tHead.rows[0].cells).forEach(function(th){
    th.addEventListener('click',function(){
      var k=+th.dataset.k;dir[k]=!dir[k];
      trs.sort(function(a,b){var x=a.cells[k].textContent.trim(),y=b.cells[k].textContent.trim();return (x>y?1:x<y?-1:0)*(dir[k]?1:-1)});
      trs.forEach(function(tr){tb.tBodies[0].appendChild(tr)});
    });
  });
  apply();
})();
</script>
</body></html>`;
}

/** 供报告复用的纯文本摘要 */
export function renderSummaryMd({ metrics: m, insights, dataset, meta }) {
  const lines = [];
  lines.push(`# 提交数据摘要`);
  lines.push("");
  lines.push(`- 生成时间：${meta.generatedAt}`);
  lines.push(`- 数据源：${meta.source}`);
  lines.push(`- 口径：${meta.scope}`);
  lines.push("");
  lines.push(`## 核心指标`);
  lines.push("");
  lines.push(`| 指标 | 值 |`);
  lines.push(`| --- | --- |`);
  lines.push(`| 在架挑战 | ${m.kpi.totalChallenges} |`);
  lines.push(`| 已提交 | ${m.kpi.submitted} |`);
  lines.push(`| 未提交 | ${m.kpi.missing} |`);
  lines.push(`| 覆盖率 | ${m.kpi.coverage}% |`);
  lines.push(`| 待教师终审 | ${m.kpi.pendingTeacherReview} |`);
  lines.push(`| 活跃提交日 | ${m.kpi.activeDays} |`);
  lines.push("");
  lines.push(`## 挑战族覆盖`);
  lines.push("");
  lines.push(`| 族 | 已交/总数 | 覆盖率 |`);
  lines.push(`| --- | --- | --- |`);
  for (const f of m.families) lines.push(`| ${f.family} | ${f.submitted}/${f.total} | ${f.coverage}% |`);
  lines.push("");
  lines.push(`## 洞察`);
  lines.push("");
  for (const i of insights) {
    lines.push(`### [${i.severity}] ${i.title}`);
    lines.push(`- 证据：${i.evidence}`);
    lines.push(`- 行动：${i.action}`);
    lines.push("");
  }
  lines.push(`## 未提交清单`);
  lines.push("");
  for (const r of dataset.rows.filter((x) => !x.submitted)) lines.push(`- ${r.family} ${r.title}（截止 ${r.deadline}）`);
  return lines.join("\n") + "\n";
}

export function renderCsv(dataset) {
  const head = ["challengeId", "family", "title", "submitted", "status", "taskState", "submittedAt", "repoUrl"];
  const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
  const body = dataset.rows.map((r) => [r.challengeId, r.family, r.title, r.submitted ? 1 : 0, r.status, r.taskState, r.submittedAt, r.repoUrl].map(q).join(","));
  return [head.join(","), ...body].join("\n") + "\n";
}
