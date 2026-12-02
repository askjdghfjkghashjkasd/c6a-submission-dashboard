// 从课程平台导出真实数据：挑战清单 + 我的提交记录（用于 C6A 仪表盘的口径与样本）
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";

const call = (cmd, args) => {
  const r = spawnSync(process.env.COGSEED_NODE || "node", [process.env.COGSEED_PC_DIR + "/bin/run-skill.cjs", "eduseed-student-submit", "runtime", "--", cmd, JSON.stringify(args)], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const lines = (r.stdout || "").split("\n").filter(l => l.trim().startsWith("{"));
  if (!lines.length) throw new Error(cmd + " 无 JSON 输出: " + (r.stdout || r.stderr || "").slice(0, 500));
  return JSON.parse(lines[lines.length - 1]);
};

mkdirSync("data", { recursive: true });
const ch = call("list-challenges", {});
if (!ch.ok) throw new Error("list-challenges 失败");
writeFileSync("data/challenges.json", JSON.stringify(ch.challenges, null, 2));
const sb = call("list-my-submissions", {});
if (!sb.ok) throw new Error("list-my-submissions 失败");
writeFileSync("data/submissions.json", JSON.stringify(sb.submissions, null, 2));
console.log("challenges", ch.challenges.length, "submissions", sb.submissions.length);
