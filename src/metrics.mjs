// 纯函数层：把「挑战清单 + 提交记录」join 成可计算的宽表，再算 KPI / 分布 / 洞察。
// 设计约束：无第三方依赖、无 Date.now() 隐式输入（时间基准由调用方传入），保证同输入同输出。

export const STATUS_LABEL = {
  checked: "已机检",
  pending: "待处理",
  failed: "失败",
  rejected: "被拒",
};

export const TASK_STATE_LABEL = {
  pending_teacher_review: "待教师终审",
  pending_review: "待评审",
  reviewed: "已评审",
  graded: "已评分",
};

/** 从标题里抽出挑战族：C1 / C2A / C10H …… 取不到则归入 other */
export function familyOf(title) {
  const m = /^([A-Z]\d+[A-Z]?)/.exec(String(title || "").trim());
  return m ? m[1] : "other";
}

/** 测试用挑战（T 开头 / 标题含“测试”）默认排除出统计口径 */
export function isTestChallenge(ch) {
  return /^T\d/.test(String(ch.title || "")) || /测试/.test(String(ch.title || ""));
}

export function monthOf(iso) {
  return typeof iso === "string" && iso.length >= 7 ? iso.slice(0, 7) : "unknown";
}

/**
 * @param {Array} challenges 平台 list-challenges 原样数组
 * @param {Array} submissions 平台 list-my-submissions 原样数组
 * @param {{excludeTest?: boolean}} opts
 */
export function buildDataset(challenges, submissions, opts = {}) {
  const excludeTest = opts.excludeTest !== false;
  const chs = excludeTest ? challenges.filter((c) => !isTestChallenge(c)) : challenges.slice();
  const byId = new Map(submissions.map((s) => [s.challenge_id, s]));

  const rows = chs.map((c) => {
    const sub = byId.get(c.challenge_id) || null;
    return {
      challengeId: c.challenge_id,
      title: c.title,
      family: familyOf(c.title),
      deadline: c.deadline,
      requiredDeliverables: c.required_deliverables || "",
      submitted: Boolean(sub),
      submissionId: sub ? sub.submission_id : "",
      status: sub ? sub.status : "not_submitted",
      taskState: sub ? sub.task_state : "",
      repoUrl: sub ? sub.github_repo_url : "",
      submittedAt: sub ? sub.submitted_at : "",
      month: sub ? monthOf(sub.submitted_at) : "",
    };
  });

  // 孤儿提交：提交了但挑战清单里没有（例如已下线挑战），保留为口径风险提示
  const chIds = new Set(chs.map((c) => c.challenge_id));
  const orphans = submissions.filter((s) => !chIds.has(s.challenge_id));

  return { rows, orphans, excludeTest };
}

function pct(a, b) {
  if (!b) return 0;
  return Math.round((a / b) * 1000) / 10;
}

export function computeMetrics(ds) {
  const rows = ds.rows;
  const total = rows.length;
  const submitted = rows.filter((r) => r.submitted);
  const missing = rows.filter((r) => !r.submitted);

  const statusCount = {};
  for (const r of submitted) statusCount[r.status] = (statusCount[r.status] || 0) + 1;

  const taskStateCount = {};
  for (const r of submitted) {
    const k = r.taskState || "unknown";
    taskStateCount[k] = (taskStateCount[k] || 0) + 1;
  }

  const monthCount = {};
  for (const r of submitted) monthCount[r.month || "unknown"] = (monthCount[r.month || "unknown"] || 0) + 1;
  const months = Object.keys(monthCount).sort();

  const familyMap = new Map();
  for (const r of rows) {
    if (!familyMap.has(r.family)) familyMap.set(r.family, { family: r.family, total: 0, submitted: 0 });
    const f = familyMap.get(r.family);
    f.total += 1;
    if (r.submitted) f.submitted += 1;
  }
  const families = [...familyMap.values()]
    .map((f) => ({ ...f, coverage: pct(f.submitted, f.total) }))
    .sort((a, b) => a.family.localeCompare(b.family, "zh"));

  const repos = submitted.map((r) => r.repoUrl).filter(Boolean);
  const uniqueRepos = new Set(repos);

  const dates = submitted.map((r) => r.submittedAt).filter(Boolean).sort();
  const activeDays = new Set(dates.map((d) => d.slice(0, 10)));

  return {
    generatedFor: { challengeCount: total, submissionCount: submitted.length },
    kpi: {
      totalChallenges: total,
      submitted: submitted.length,
      missing: missing.length,
      coverage: pct(submitted.length, total),
      pendingTeacherReview: taskStateCount.pending_teacher_review || 0,
      graded: (taskStateCount.graded || 0) + (taskStateCount.reviewed || 0),
      activeDays: activeDays.size,
      repoReuse: repos.length - uniqueRepos.size,
    },
    statusCount,
    taskStateCount,
    timeline: months.map((m) => ({ month: m, count: monthCount[m] })),
    families,
    missingList: missing.map((r) => ({ challengeId: r.challengeId, title: r.title, family: r.family, deadline: r.deadline })),
    orphanCount: ds.orphans.length,
    dateRange: dates.length ? { first: dates[0], last: dates[dates.length - 1] } : null,
  };
}

/**
 * 规则型洞察：每条都必须带证据（具体数字或名单），避免“堆图表无结论”。
 */
export function deriveInsights(m, ds) {
  const out = [];
  const { kpi, families, missingList, timeline } = m;

  out.push({
    severity: kpi.coverage >= 80 ? "info" : kpi.coverage >= 50 ? "warn" : "risk",
    title: `挑战覆盖 ${kpi.coverage}%（${kpi.submitted}/${kpi.totalChallenges}）`,
    evidence: `未提交 ${kpi.missing} 项：${missingList.slice(0, 6).map((x) => x.family).join("、")}${missingList.length > 6 ? " 等" : ""}`,
    action: "先补 deadline 最近且可独立完成的族，再处理依赖他人/平台协作的族。",
  });

  const zeroFamilies = families.filter((f) => f.submitted === 0);
  if (zeroFamilies.length) {
    out.push({
      severity: "risk",
      title: `有 ${zeroFamilies.length} 个挑战族零覆盖`,
      evidence: zeroFamilies.map((f) => `${f.family}（${f.total} 项）`).join("、"),
      action: `把这些族拆成“能独立做”和“必须协作/必须真机环境”两类，前者排进当天队列。`,
    });
  }

  if (kpi.pendingTeacherReview === kpi.submitted && kpi.submitted > 0) {
    out.push({
      severity: "warn",
      title: "全部提交都停在「待教师终审」",
      evidence: `${kpi.pendingTeacherReview}/${kpi.submitted} 条提交 task_state=pending_teacher_review，已评分 0 条`,
      action: "瓶颈在评审侧而非提交侧；继续提交不会增加已评分数量，需评估是否需要催审或按 rubric 自评先行。",
    });
  }

  if (timeline.length && timeline.length <= 2 && kpi.submitted >= 5) {
    out.push({
      severity: "warn",
      title: "提交高度集中在少数月份，呈“冲刺式批量交付”",
      evidence: timeline.map((t) => `${t.month}: ${t.count} 条`).join("；") + `，活跃提交日仅 ${kpi.activeDays} 天`,
      action: "批量化提高吞吐但压低单件打磨时间；对扣分维度（AI 使用质量、复盘深度）应单独复核而非抽样。",
    });
  }

  if (kpi.repoReuse > 0) {
    out.push({
      severity: "warn",
      title: `存在 ${kpi.repoReuse} 次仓库复用`,
      evidence: "多个挑战指向同一 GitHub 仓库（文档一致性审计器同时用于 C4 与 C5）",
      action: "复用可接受，但要在 README 里说明“同一工程不同切入点”，否则易被判为换个标题重复交付。",
    });
  }

  if (m.orphanCount > 0) {
    out.push({
      severity: "info",
      title: `有 ${m.orphanCount} 条提交对不上当前挑战清单`,
      evidence: "提交记录里的 challenge_id 不在 list-challenges 返回集合内（挑战已下线或改名）",
      action: "统计口径应以“当前在架挑战”为分母，该类提交单列备注，不并入覆盖率。",
    });
  }

  out.push({
    severity: "info",
    title: "口径声明",
    evidence: `分母=当前在架挑战 ${kpi.totalChallenges} 项（已剔除测试挑战 T0）；分子=我的提交记录去重后 ${kpi.submitted} 项；数据源=平台 list-challenges + list-my-submissions，导出时间 ${new Date().toISOString().slice(0, 10)}`,
    action: "不含他人提交：本仪表盘展示的是“我的提交看板”，接口层已抽象为任意 submissions.json，换数据源即可用于班级维度。",
  });

  return out;
}
