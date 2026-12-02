// CLI 入口：node src/cli.mjs <challenges.json> <submissions.json> <outDir>
// 产物：dashboard.html（单文件交互） / summary.md / submissions.csv / metrics.json
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { buildDataset, computeMetrics, deriveInsights } from "./metrics.mjs";
import { renderDashboard, renderSummaryMd, renderCsv } from "./render.mjs";

const [chPath, subPath, outDir = "output"] = process.argv.slice(2);
if (!chPath || !subPath) {
  console.error("用法: node src/cli.mjs <challenges.json> <submissions.json> [outDir]");
  process.exit(1);
}

const challenges = JSON.parse(readFileSync(resolve(chPath), "utf8"));
const submissions = JSON.parse(readFileSync(resolve(subPath), "utf8"));
const excludeTest = !process.argv.includes("--include-test");

const dataset = buildDataset(challenges, submissions, { excludeTest });
const metrics = computeMetrics(dataset);
const insights = deriveInsights(metrics, dataset);

const meta = {
  title: "C6A 提交数据仪表盘",
  subtitle: "把课程平台的挑战清单与我的提交记录 join 成一张可解释的交付看板：覆盖率、状态分布、挑战族缺口与评审瓶颈。",
  source: "课程平台 list-challenges + list-my-submissions",
  generatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
  scope: excludeTest ? "当前在架挑战，剔除测试挑战" : "当前在架挑战，含测试挑战",
};

mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, "dashboard.html"), renderDashboard({ metrics, insights, dataset, meta }), "utf8");
writeFileSync(resolve(outDir, "summary.md"), renderSummaryMd({ metrics, insights, dataset, meta }), "utf8");
writeFileSync(resolve(outDir, "submissions.csv"), renderCsv(dataset), "utf8");
writeFileSync(resolve(outDir, "metrics.json"), JSON.stringify({ meta, metrics, insights }, null, 2), "utf8");

console.log(`已生成到 ${outDir}/：dashboard.html / summary.md / submissions.csv / metrics.json`);
console.log(`覆盖率 ${metrics.kpi.coverage}% (${metrics.kpi.submitted}/${metrics.kpi.totalChallenges})，未提交 ${metrics.kpi.missing}，待终审 ${metrics.kpi.pendingTeacherReview}`);
