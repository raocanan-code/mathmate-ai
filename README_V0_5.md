# MathMate AI V0.5 部署说明（知识库阶段 · 完全免费版）

> 本版为完全免费方案：Render free 实例，**不使用 PostgreSQL、不购买付费实例、
> 不挂 Persistent Disk、不创建任何收费资源**。本地已开发验证，未部署、未推 GitHub。

## 包含文件
- `server.js`：后端（文字辅导、拍照识题、知识库、无状态推荐）。**后端不写任何文件。**
- `knowledge.js` / `knowledge.json` / `problems.json`：知识库逻辑与静态数据
  （13 章 38 知识点，38 道自编 verified 题 + 2 道 draft 示例，draft 不进教学）。
  静态文件随代码部署，实例重启/休眠/重新部署都不会丢失。
- `mathmate_ai_v0_4.html`：前端（文件名沿用 V0.4，含知识库页、薄弱分析、导出/导入）。
- `store.js`：**仅保留的未来 PostgreSQL 迁移设计，默认不启用**，`server.js` 不引用它。
- `test_mathmate.js`、`test_knowledge.js`：自动化测试。`package.json`、`render.yaml`、`.gitignore`。
- `MATHMATE_AI_HANDOFF_V0_5.md`：交接文档；V0.4/V0.3 文档与页面为回滚参考。

## 学习记录（免费方案）
- 记录只保存在**浏览器 localStorage**（`mathmate_records_v1` + 原进度键
  `mathmate_ai_progress_v02`），服务器不保存、不落盘。
- 薄弱分析在前端本地计算；推荐把本地记录随请求发给 `POST /api/recommend`
  做无状态计算，后端算完即弃。
- 换设备/备份：学习档案页「导出学习记录 JSON」下载文件，另一台设备「导入」；
  导入先校验格式（version/records/字段类型），按记录 id 去重合并，不覆盖已有记录，
  并提示新增/跳过条数；坏文件报错且不改动本机数据。
- 限制：清除浏览器数据、换浏览器且未导出时记录会丢；当前阶段不做跨设备云端同步。
  请提醒学生定期导出备份。
- `/api/records` 与 `/api/identity/*` 已禁用，返回 410。

## 环境变量（与 V0.4 相同，无新增）
- `LLM_API_KEY`：Groq Key（只放服务端，不要发聊天/截图）。
- `LLM_BASE_URL`：`https://api.groq.com/openai/v1`。
- `LLM_MODEL`：Groq 控制台实际可用的文字模型 ID。
- `TRUST_PROXY=1`；可选 `GROQ_VISION_MODEL`（确认额度/费用后再设，代码不默认启用）。
- 不需要 `DATA_DIR` / `DATABASE_URL`，不要设置。

## 部署步骤（确认后执行，本阶段未执行）
1. 把本包文件提交到 Render 连接的 Git 仓库（`data/` 已被 .gitignore 排除）。
2. Render 保持 free 计划，启动命令 `node server.js`，核对上面环境变量。
3. 等待自动部署后验收：首页、`/api/health`（`storage:"local"`、knowledge 规模）、
   文字提问（响应含 `matchedPoints`）、知识库页与推荐、答题后看薄弱分析、
   导出 JSON 再导入（应提示跳过重复）、拍照识题页。

## 本地运行与测试
Node.js 18+：
```bash
node server.js   # 默认 http://localhost:3000，不写任何数据文件
npm test         # test_mathmate.js + test_knowledge.js
```
测试使用本地模拟上游，不使用真实 Key、不产生费用；真实 Groq 调用未在本阶段实测。

## 未来迁移 PostgreSQL（预留，未启用）
数据结构已预留：records 数组元素
`{id, problemId, pointIds[], correct, tries, hintsUsed, at, source}` 与导出 JSON 的
`{app, version, exportedAt, records, progress}` 可直接作为导入格式。
`store.js` 保留 PgStore 设计（表 `mathmate_students` / `mathmate_bind_codes`）。
未来启用需：创建 PostgreSQL、`npm install pg`、设置 `DATABASE_URL`、把 store 接回
`server.js`、写历史导出 JSON 导入脚本，并做账号/身份设计。当前免费版不要做这些。

## 第二轮修复说明
- 知识库 38 个知识点均可点「学习并练习」进入练习（题库 verified 题服务端判题
  `POST /api/practice/check`，答案不下发前端）；推荐与薄弱点有明确练习按钮。
- 导入上限：文件 2MB、records 5000 条，progress 字段严格校验，失败不改本机数据；
  多设备合并去重且统计从记录重算，重复导入不重复计算。
- 部署方式与环境变量不变，无新增收费资源。

## 最后一轮修复说明
- 判题接口 `POST /api/practice/check` 不再信任客户端 `tries`：服务端按
  「匿名会话标识 + 题目」在内存中计数，答对或答错满 3 次才给解析，
  伪造 `tries:99` 无效。计数是实例内存状态，重启/休眠/重新部署后清零，
  只防参数伪造，不保证永久防绕过。
- 导入 JSON 增加白名单校验：pointIds 必须是真实知识点 ID，mastered/solved
  必须是真实课程/题目标识，无效文件整份拒绝且不改本机数据。
- 部署方式与环境变量不变，无新增收费资源。
