# 数据目录说明

| 文件 | 内容 | 来源 | 用途 |
| --- | --- | --- | --- |
| `challenges.json` | 平台全部挑战（含测试挑战 T0，共 21 条） | 课程平台 `list-challenges` | 覆盖率分母 |
| `submissions.json` | 我的全部提交记录（9 条） | 课程平台 `list-my-submissions` | 覆盖率分子 |
| `提交明细.csv` | 上述两者 join 后的宽表（20 行，已剔除测试挑战） | `src/cli.mjs` 生成 | 给 Excel / BI 复核 |

## 字段口径

- `challenges[].challenge_id` 与 `submissions[].challenge_id` 是一对多关系的键；本看板对同一挑战只取**最新一条**提交，因此按 `challenge_id` 去重后再 join。
- `submissions[].status` 是机器检查结果（`checked` / `pending` / `failed` / `rejected`），`task_state` 是人工评审状态（本项目全部为 `pending_teacher_review`）。二者不能混为一谈：前者说明交付物齐了，后者说明还没被评分。
- `deadline` 取自挑战定义（`2026-12-31T23:59`），不是个人延期后的日期。
- 剔除规则：标题以 `T` 开头或含“测试”的挑战不计入分母（`--include-test` 可关闭该规则）。

## 重新导出

```bash
node src/fetch-data.mjs          # 从平台拉取并覆盖 data/*.json
node src/cli.mjs data/challenges.json data/submissions.json output/
```
