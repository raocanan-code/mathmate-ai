"use strict";
// 运行：node test_knowledge.js（Node 18+，无密钥；AI 上游用本地模拟）
// 完全免费版：记录只存浏览器 localStorage，后端不写文件；本测试验证导出/导入与无状态推荐。
const http = require("http"), fs = require("fs"), vm = require("vm"), os = require("os"), path = require("path");
const { spawn } = require("child_process");
let pass = 0, fail = 0;
const ok = (c, name) => { c ? pass++ : fail++; console.log((c ? "✓ " : "✗ ") + name); };
const KB = require("./knowledge");
const { mergeRecords, isStudentId } = require("./store"); // 仅验证未来 PG 设计的纯函数，免费版不启用存储

/* ---------- 数据完整性 ---------- */
ok(KB.chapters.length === 13 && KB.points.length === 38 && KB.verifiedProblems.length === 38,
  `知识库规模：${KB.chapters.length} 章 / ${KB.points.length} 知识点 / ${KB.verifiedProblems.length} verified 题`);
ok(KB.points.every(p => KB.problemsForPoint(p.id).length >= 1), "每个知识点至少 1 道 verified 题");
ok(KB.verifiedProblems.every(p => p.source === "自编" && p.answer && p.steps.length && p.commonMistakes.length),
  "verified 题均标注自编非真题且含答案/步骤/易错点");
const drafts = KB.allProblems.filter(p => p.status === "draft");
ok(drafts.length === 2 && drafts.every(p => !KB.verifiedProblems.includes(p)), "2 道 draft 示例存在且不在 verified 集合");
ok(KB.points.every(p => (p.prerequisites || []).every(id => KB.pointById.has(id))), "前置/后续引用完整");

/* ---------- 检索排序（多知识点） ---------- */
const m1 = KB.searchPoints({ text: "二次函数的顶点和单调性有什么关系？", lesson: "二次函数" });
ok(m1.length >= 2 && m1[0].point.id === "kp-quadratic" && m1.some(m => m.point.id === "kp-monotonicity"),
  "多知识点检索：二次函数排第一且包含单调性");
ok(m1.every((m, i) => i === 0 || m1[i - 1].score >= m.score), "检索结果按分数降序");
const multi = KB.verifiedProblems.find(p => p.pointIds.length >= 2);
const m2 = KB.searchPoints({ problemId: multi.id });
ok(multi.pointIds.every(id => m2.some(m => m.point.id === id && m.score >= 15)), "题目 pointIds 直接关联多知识点（+15）");
const m3 = KB.searchPoints({ text: "导数应用里极值怎么判断" });
ok(m3.some(m => m.point.id === "kp-derivative-application") && m3.some(m => m.point.id === "kp-derivative-rules"),
  "前置知识被补入检索结果");
ok(KB.searchPoints({ text: "今天天气怎么样" }).length === 0, "无关问题不注入任何知识点");
const ctx = KB.knowledgeContext(KB.searchPoints({ text: "函数的概念和定义域" }));
ok(ctx.includes("函数的概念") && !drafts.some(d => ctx.includes(d.question)), "知识注入含匹配知识点且不含 draft 题");
ok(!KB.recommend({ mastery: {} }).some(r => r.problems.some(id => drafts.map(d => d.id).includes(id))),
  "推荐不包含 draft 题");

/* ---------- 推荐逻辑 ---------- */
const weakMastery = { "kp-quadratic": { attempts: 4, correct: 1, rate: 0.25 },
  "kp-function-concept": { attempts: 4, correct: 4, rate: 1 } };
const rec1 = KB.recommend({ mastery: weakMastery });
ok(rec1.some(r => r.pointId === "kp-quadratic" && r.reason.includes("正确率")), "薄弱点被推荐并说明正确率");
const rec2 = KB.recommend({ mastery: { "kp-derivative-application": { attempts: 3, correct: 0, rate: 0 } } });
ok(rec2[0].pointId === "kp-derivative-rules" && rec2[0].reason.includes("前置"), "薄弱点前置未掌握时先推前置");
const rec3 = KB.recommend({ mastery: { "kp-function-concept": { attempts: 3, correct: 3, rate: 1 } } });
ok(rec3.some(r => r.reason.includes("进阶")), "已掌握后推荐后续知识点");
const rec4 = KB.recommend({});
ok(rec4.length > 0 && rec4[0].chapterId === KB.chapters[0].id, "无记录时从第一章起点推荐（不随机）");
const rec5 = KB.recommend({ mistakes: [{ pointIds: ["kp-log"] }] });
ok(rec5.some(r => r.pointId === "kp-log"), "近期错题涉及的知识点被推荐");

/* ---------- 未来 PG 设计纯函数（免费版不启用存储） ---------- */
const rec = (id, correct) => ({ id, problemId: "p-004", pointIds: ["kp-function-concept"], correct, tries: 1, hintsUsed: 0, at: "2026-12-23T00:00:00.000Z", source: "class" });
const mg = mergeRecords([rec("r1", true)], [rec("r1", true), rec("r2", false)]);
ok(mg.records.length === 2 && mg.added === 1, "store.mergeRecords 按 id 去重（未来迁移复用）");
ok(isStudentId("11111111-1111-4111-8111-111111111111") && !isStudentId("abc"), "store.isStudentId 校验保留");
const mastery0 = KB.computeMastery([rec("x1", true), rec("x2", false), rec("x3", true)]);
ok(mastery0["kp-function-concept"].attempts === 3 && mastery0["kp-function-concept"].correct === 2, "掌握度计算正确");
ok(!fs.readFileSync(path.join(__dirname, "server.js"), "utf8").includes('require("./store")'),
  "server.js 不引用 store.js（后端不做持久化写入）");
const yaml = fs.readFileSync(path.join(__dirname, "render.yaml"), "utf8");
ok(/plan:\s*free/.test(yaml) && !/disk/i.test(yaml.replace(/#.*$/gm, "")) && !yaml.includes("DATABASE_URL"),
  "render.yaml 为 free 且无 disk/数据库配置");

(async () => {
  /* ---------- 前端：本地记录 / 旧进度迁移 / 导出导入（模拟） ---------- */
  const html = fs.readFileSync(path.join(__dirname, "mathmate_ai_v0_4.html"), "utf8");
  const code2 = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const els = {}, calls = [];
  const storeLS = { mathmate_ai_progress_v02: JSON.stringify({ done: 5, correct: 2, mastered: ["数列"],
    solved: { "函数的概念#0": true },
    mistakes: [{ lesson: "数列", problem: "第 5 项？", answer: "14", date: "2026-12-20" }] }) };
  const el = id => els[id] ||= { id, value: "", textContent: "", innerHTML: "", checked: true, disabled: false,
    style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {}, hidden: false }, addEventListener() {} };
  const ctx2 = { document: { getElementById: el, querySelectorAll: () => [] }, window: { scrollTo() {} },
    confirm: () => true, console, AbortController, setTimeout, clearTimeout,
    localStorage: { getItem: k => storeLS[k] ?? null, setItem: (k, v) => { storeLS[k] = v; } },
    fetch: async (url, opt) => { calls.push({ url, body: opt && opt.body ? JSON.parse(opt.body) : null });
      return { ok: true, status: 200, json: async () => url.includes("/api/health") ? { ai: false } : { recommendations: [] } }; } };
  vm.createContext(ctx2); vm.runInContext(code2, ctx2);
  await new Promise(r => setTimeout(r, 50));
  const localRecs = JSON.parse(storeLS.mathmate_records_v1 || "[]");
  ok(localRecs.length === 2
    && localRecs.some(r => r.correct === true && r.pointIds.includes("kp-function-concept"))
    && localRecs.some(r => r.correct === false && r.pointIds.includes("kp-arithmetic")),
    "V0.4 旧进度迁移为本地 records（solved+mistakes）");
  ok(JSON.parse(storeLS.mathmate_ai_progress_v02).done === 5, "迁移后本地旧进度保留不丢弃");
  ok(!calls.some(c => c.url.includes("/api/records") || c.url.includes("/api/identity")),
    "前端不再调用 records/identity 接口");
  ok(!("mathmate_student_id" in storeLS), "前端不再生成匿名 studentId");

  // 导出结构
  const exp = ctx2.buildExportData();
  ok(exp.app === "MathMate AI" && exp.version === 1 && Array.isArray(exp.records) && exp.records.length === 2
    && exp.progress && exp.progress.done === 5, "导出 JSON 结构（version/records/progress）");

  // 导入：去重合并 + 不覆盖
  const cur = { records: [rec("a1", true)], progress: { done: 5, correct: 2, mastered: ["数列"],
    mistakes: [{ lesson: "数列", problem: "p", answer: "1", date: "d1" }], solved: { "函数的概念#0": true } } };
  const imp = { app: "MathMate AI", version: 1, records: [rec("a1", false), rec("a2", false)],
    progress: { done: 9, correct: 9, mastered: ["三角函数"],
      mistakes: [{ lesson: "数列", problem: "p", answer: "1", date: "d1" }, { lesson: "复数", problem: "q", answer: "2", date: "d2" }],
      solved: { "函数的概念#0": false, "复数#0": true } } };
  const res = ctx2.mergeImportData(cur, imp);
  ok(res.ok && res.added === 1 && res.skipped === 1 && res.records.length === 2, "导入按 id 去重，提示新增/跳过");
  ok(res.records.find(r => r.id === "a1").correct === true, "导入不覆盖已有记录");
  ok(res.progress.done === 9 && res.progress.correct === 9
    && res.progress.mastered.includes("数列") && res.progress.mastered.includes("三角函数")
    && res.progress.solved["函数的概念#0"] === true && res.progress.solved["复数#0"] === true
    && res.progress.mistakes.length === 2, "导入进度取并集/较大值，不覆盖");
  ok(cur.records.length === 1 && cur.progress.done === 5, "mergeImportData 不修改入参");

  // 导入校验：坏文件不破坏
  for (const [name, bad] of [
    ["version 不对", { version: 2, records: [] }],
    ["records 非数组", { version: 1, records: {} }],
    ["记录缺 id", { version: 1, records: [{ correct: true }] }],
    ["correct 非布尔", { version: 1, records: [{ id: "x", correct: "yes" }] }],
    ["pointIds 格式错", { version: 1, records: [{ id: "x", correct: true, pointIds: "kp-log" }] }],
    ["progress 格式错", { version: 1, records: [], progress: [] }],
    ["非对象", "hello"],
  ]) {
    const r2 = ctx2.mergeImportData(cur, bad);
    ok(!r2.ok && r2.added === 0 && cur.records.length === 1, `导入校验拒绝：${name}，本机数据不变`);
  }

  const again = ctx2.mergeImportData({ records: res.records, progress: res.progress }, imp);
  ok(again.ok && again.added === 0 && again.skipped === 2, "重复导入同一文件全部跳过");

  /* ---------- 第二轮修复：38 知识点入口 / 练习记录 / tutor 关联 ---------- */
  ok(html.includes("startPointPractice") && html.includes("/api/practice/check")
    && html.includes("学习并练习这个知识点") && html.includes("开始学习练习"),
    "知识库与推荐均有进入练习的明确按钮");
  ok(html.includes("problemId:lessonBankId()") && html.includes("pointIds:lessonPointIds()")
    && html.includes("problemId:activePractice.problem.id")
    && html.includes("pointIds:activePractice.problem.pointIds"),
    "课堂与练习的 tutor 请求均传递 problemId 和 pointIds");
  const kbPublic = { chapters: KB.chapters, points: KB.points,
    problems: KB.verifiedProblems.map(x => ({ id: x.id, chapterId: x.chapterId,
      pointIds: x.pointIds, question: x.question, status: x.status })) };
  ctx2.loadKnowledgeData(kbPublic);
  let entryOk = 0;
  for (const pt of KB.points) {
    await ctx2.startPointPractice(pt.id);
    if (els.practicePanel.innerHTML.includes(pt.name)
      && els.practicePanel.innerHTML.includes("提交答案")) entryOk++;
  }
  ok(entryOk === 38, `38 个知识点全部可进入学习练习（${entryOk}/38）`);

  const tutorBodies = [], checkBodies = [];
  ctx2.fetch = async (url, opt) => {
    const body = opt && opt.body ? JSON.parse(opt.body) : null;
    if (url.includes("/api/practice/check")) {
      checkBodies.push(body);
      const prob = KB.problemById.get(body.problemId);
      return { ok: true, status: 200, json: async () => ({ correct: true,
        problemId: prob.id, pointIds: prob.pointIds, explanation: "解析" }) };
    }
    if (url.includes("/api/tutor")) { tutorBodies.push(body);
      return { ok: true, status: 200, json: async () => ({ reply: "先想导数符号。" }) }; }
    return { ok: true, status: 200, json: async () => ({ recommendations: [] }) };
  };
  await ctx2.startPointPractice("kp-derivative-application");
  els.practiceAnswer.value = "x<-1或x>1";
  await ctx2.gradePractice();
  const afterPractice = JSON.parse(storeLS.mathmate_records_v1);
  const lastRec = afterPractice[afterPractice.length - 1];
  ok(lastRec.problemId === "p-033" && lastRec.source === "practice" && lastRec.correct === true
    && lastRec.pointIds.length === 3 && lastRec.pointIds.includes("kp-monotonicity"),
    "知识点练习答题记录带真实 problemId 与多 pointIds");
  ok(checkBodies.length === 1 && /^[A-Za-z0-9_-]{16,64}$/.test(checkBodies[0].sessionId || "")
    && !("tries" in checkBodies[0]),
    "前端判题请求带匿名 sessionId 且不再传 tries");
  ctx2.document.getElementById("practiceAskText").value = "第一步想什么？";
  await ctx2.askPractice();
  ok(tutorBodies.length === 1 && tutorBodies[0].problemId === "p-033"
    && tutorBodies[0].pointIds.length === 3, "练习问 AI 传递 problemId 与多 pointIds");

  /* ---------- 第二轮修复：导入强校验 ---------- */
  const curSnap = JSON.stringify(cur);
  for (const [name, bad] of [
    ["app 不对", { app: "Other", version: 1, records: [] }],
    ["progress.done 非整数", { version: 1, records: [], progress: { done: "5" } }],
    ["progress.correct 大于 done", { version: 1, records: [], progress: { done: 1, correct: 2 } }],
    ["mastered 含非字符串", { version: 1, records: [], progress: { mastered: [1] } }],
    ["mistakes.resolved 非布尔", { version: 1, records: [], progress: { mistakes: [{ lesson: "数列", resolved: "yes" }] } }],
    ["mistakes 超长字段", { version: 1, records: [], progress: { mistakes: [{ problem: "x".repeat(1001) }] } }],
    ["solved 值非布尔", { version: 1, records: [], progress: { solved: { "数列#0": "yes" } } }],
    ["pointIds 超过 5 个", { version: 1, records: [{ id: "x", correct: true, pointIds: ["a","b","c","d","e","f"] }] }],
    ["tries 非法", { version: 1, records: [{ id: "x", correct: true, tries: 0 }] }],
    ["at 非法日期", { version: 1, records: [{ id: "x", correct: true, at: "not-a-date" }] }],
    ["records 超过 5000 条", { version: 1, records: Array.from({ length: 5001 }, (_, i) => ({ id: "r" + i, correct: true })) }],
  ]) {
    const r2 = ctx2.mergeImportData(cur, bad);
    ok(!r2.ok && JSON.stringify(cur) === curSnap, `导入强校验拒绝：${name}，本机数据不变`);
  }
  ok(!ctx2.mergeImportData(cur, { version: 1, records: [] }, 3 * 1024 * 1024).ok
    && JSON.stringify(cur) === curSnap, "导入强校验拒绝：文件超过 2MB，本机数据不变");

  /* ---------- 最后一轮修复：导入标识白名单 ---------- */
  for (const [name, bad] of [
    ["pointIds 含不存在的知识点", { version: 1, records: [{ id: "x", correct: true, pointIds: ["kp-not-real"] }] }],
    ["pointIds 混入一个假 ID", { version: 1, records: [{ id: "x", correct: true, pointIds: ["kp-log", "fake"] }] }],
    ["mastered 含无效标识", { version: 1, records: [], progress: { mastered: ["不存在的课程"] } }],
    ["solved 课程不存在", { version: 1, records: [], progress: { solved: { "假课程#0": true } } }],
    ["solved 题号越界", { version: 1, records: [], progress: { solved: { "数列#99": true } } }],
    ["solved 键无题号", { version: 1, records: [], progress: { solved: { "数列": true } } }],
  ]) {
    const r2 = ctx2.mergeImportData(cur, bad);
    ok(!r2.ok && JSON.stringify(cur) === curSnap, `导入白名单拒绝：${name}，本机数据不变`);
  }
  const legitIds = ctx2.mergeImportData(cur, { version: 1,
    records: [{ id: "ok1", correct: true, pointIds: ["kp-log", "kp-exp"] }],
    progress: { mastered: ["kp-log"], solved: { "数列#1": true } } });
  ok(legitIds.ok && legitIds.added === 1, "导入白名单放行：真实 pointIds/mastered 知识点 ID/solved 课程题号");
  const frontPointIds = vm.runInContext("KNOWN_POINT_IDS", ctx2);
  ok(KB.points.every(p => frontPointIds.includes(p.id)) && frontPointIds.length === 38,
    "前端知识点白名单与 knowledge.json 38 个 ID 一致");
  ok(html.includes("file.size>IMPORT_MAX_BYTES"), "前端读文件前检查 2MB 大小上限");

  /* ---------- 第二轮修复：多设备合并一致性 ---------- */
  const devA = { records: [rec("a1", true), rec("a2", false)],
    progress: { done: 2, correct: 1, mastered: ["数列"], solved: { "数列#0": true },
      mistakes: [{ lesson: "数列", problem: "p", answer: "1", date: "d1", resolved: false }] } };
  const devB = { app: "MathMate AI", version: 1, records: [rec("b1", true), rec("b2", true), rec("b1", true)],
    progress: { done: 2, correct: 2, mastered: ["复数"], solved: { "复数#0": true },
      mistakes: [{ lesson: "数列", problem: "p", answer: "1", date: "d1", resolved: true },
        { lesson: "复数", problem: "q", answer: "2", date: "d2", resolved: false }] } };
  const mergedAB = ctx2.mergeImportData(devA, devB);
  ok(mergedAB.ok && mergedAB.added === 2 && mergedAB.skipped === 1 && mergedAB.records.length === 4,
    "多设备合并：记录去重（含文件内重复）");
  ok(mergedAB.progress.done === 4 && mergedAB.progress.correct === 3
    && mergedAB.progress.mastered.length === 2
    && mergedAB.progress.solved["数列#0"] === true && mergedAB.progress.solved["复数#0"] === true
    && mergedAB.progress.mistakes.length === 2
    && mergedAB.progress.mistakes.find(m => m.problem === "p").resolved === true,
    "多设备合并：统计从记录重算，错题/掌握/已解决取并集");
  const mergedAgain = ctx2.mergeImportData(
    { records: mergedAB.records, progress: mergedAB.progress }, devB);
  ok(mergedAgain.added === 0 && mergedAgain.progress.done === 4 && mergedAgain.progress.correct === 3
    && mergedAgain.progress.mistakes.length === 2, "重复导入不重复计算统计");

  /* ---------- 后端接口集成（模拟上游，验证不写文件） ---------- */
  let upstreamBody = null;
  const up = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d);
    q.on("end", () => { upstreamBody = JSON.parse(b); s.setHeader("Content-Type", "application/json");
      s.end(JSON.stringify({ choices: [{ message: { content: "先想想顶点公式。" } }] })); }); }).listen(4020);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "mathmate-srv-"));
  const srv = spawn("node", ["server.js"], { cwd: __dirname,
    env: { ...process.env, PORT: "4021", DATA_DIR: path.join(dataDir, "data"), LLM_API_KEY: "sk-test",
      LLM_BASE_URL: "http://127.0.0.1:4020", LLM_MODEL: "m", RATE_PER_MIN: "50" } });
  await new Promise(r => srv.stdout.on("data", r));
  const B = "http://127.0.0.1:4021";
  const post = (p, body) => fetch(B + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const health = await (await fetch(B + "/api/health")).json();
  ok(health.ai === true && health.storage === "local" && health.knowledge.chapters === 13
    && health.knowledge.points === 38 && health.knowledge.verifiedProblems === 38,
    "health 报告 storage=local 与知识库规模 13/38/38");
  const kbRes = await (await fetch(B + "/api/knowledge")).json();
  ok(kbRes.chapters.length === 13 && kbRes.problems.length === 38
    && kbRes.problems.every(p => p.status === "verified" && !("answer" in p)),
    "/api/knowledge 只下发 verified 题且不含答案");
  ok((await fetch(B + "/api/knowledge?chapter=ch-function")).status === 200
    && (await fetch(B + "/api/knowledge?chapter=nope")).status === 404, "/api/knowledge 按章过滤/未知章 404");

  ok((await fetch(B + "/api/records?studentId=x")).status === 410, "GET /api/records 已禁用 410");
  ok((await post("/api/records", { records: [rec("a1", true)] })).status === 410, "POST /api/records 已禁用 410");
  ok((await post("/api/identity/bind", {})).status === 410, "/api/identity/bind 已禁用 410");
  ok((await post("/api/identity/claim", {})).status === 410, "/api/identity/claim 已禁用 410");

  let r = await post("/api/recommend", { records: [rec("a1", false), rec("a2", false), rec("a3", true)] });
  let d = await r.json();
  ok(r.status === 200 && d.recommendations.some(x => x.pointId === "kp-function-concept")
    && d.mastery["kp-function-concept"].attempts === 3,
    "/api/recommend 无状态：按请求内本地记录推荐薄弱点");
  r = await post("/api/recommend", {});
  ok(r.status === 200 && (await r.json()).recommendations.length > 0, "/api/recommend 无记录时给起点推荐");

  // tutor 兼容 V0.4 格式 + 知识注入
  r = await post("/api/tutor", { lesson: "二次函数", problem: "顶点横坐标怎么求？", reference: "2",
    lastAnswer: "", tries: 1, hintsUsed: 0, messages: [{ role: "user", content: "二次函数顶点和单调性我分不清" }] });
  d = await r.json();
  ok(r.status === 200 && d.reply.includes("顶点") && d.matchedPoints.some(m => m.pointId === "kp-quadratic"),
    "/api/tutor 兼容旧格式并返回 matchedPoints");
  const sys = upstreamBody.messages[0].content;
  ok(sys.includes("知识库匹配知识点") && sys.includes("二次函数") && !drafts.some(x => sys.includes(x.question)),
    "tutor 系统提示注入匹配知识点且不含 draft");
  r = await post("/api/tutor", { messages: [{ role: "user", content: "你好" }] });
  ok(r.status === 200, "tutor 最小旧格式请求仍可用");

  /* ---------- 第二轮修复：判题接口与 tutor 题目关联 ---------- */
  r = await post("/api/practice/check", { problemId: "p-033", answer: "x<-1或x>1", tries: 1 });
  d = await r.json();
  ok(r.status === 200 && d.correct === true && d.pointIds.length === 3 && d.explanation,
    "/api/practice/check 答对多知识点题并给解析");
  r = await post("/api/practice/check", { problemId: "p-004", answer: "8", tries: 1 });
  d = await r.json();
  ok(r.status === 200 && d.correct === false && d.hint && !d.explanation,
    "/api/practice/check 答错只给易错提醒不公布答案");

  /* ---------- 最后一轮修复：判题尝试次数服务端计数，不信任客户端 tries ---------- */
  const S1 = "session-test-0001";
  r = await post("/api/practice/check", { problemId: "p-004", answer: "8", tries: 99, sessionId: S1 });
  d = await r.json();
  ok(r.status === 200 && d.correct === false && !d.explanation && d.serverWrongAttempts === 1
    && d.attemptsBeforeExplanation === 2,
    "伪造 tries:99 第一次错误不给解析（服务端计数=1）");
  r = await post("/api/practice/check", { problemId: "p-004", answer: "8", tries: 99, sessionId: S1 });
  d = await r.json();
  ok(!d.explanation && d.serverWrongAttempts === 2, "服务端计数第 2 次错误仍不给解析");
  r = await post("/api/practice/check", { problemId: "p-004", answer: "8", tries: 1, sessionId: S1 });
  d = await r.json();
  ok(!!d.explanation && d.serverWrongAttempts === 3 && d.explanationUnlocked === true,
    "正常流程：同一会话同题答错满 3 次后给解析（与客户端 tries 无关）");
  // 题目隔离：同一会话换一道题，计数从 1 开始
  const otherProb = KB.verifiedProblems.find(x => x.id !== "p-004");
  r = await post("/api/practice/check", { problemId: otherProb.id, answer: "肯定错的答案zzz", tries: 99, sessionId: S1 });
  d = await r.json();
  ok(d.correct === false && !d.explanation && d.serverWrongAttempts === 1,
    "不同题目尝试状态隔离，不串题");
  // 会话隔离：新会话对已解锁题重新计数
  r = await post("/api/practice/check", { problemId: "p-004", answer: "8", tries: 99, sessionId: "session-test-0002" });
  d = await r.json();
  ok(!d.explanation && d.serverWrongAttempts === 1, "不同会话尝试状态隔离");
  // 答对立即给解析并清除计数；之后再答错从 1 开始
  r = await post("/api/practice/check", { problemId: "p-004", answer: KB.problemById.get("p-004").acceptedAnswers[0], sessionId: S1 });
  d = await r.json();
  ok(d.correct === true && !!d.explanation, "答对正常显示解析");
  r = await post("/api/practice/check", { problemId: "p-004", answer: "8", tries: 99, sessionId: S1 });
  d = await r.json();
  ok(!d.explanation && d.serverWrongAttempts === 1, "答对后计数清除，再答错重新计数");
  // 非法 sessionId 退化为 IP 计数，伪造 tries 仍无效
  r = await post("/api/practice/check", { problemId: "p-005", answer: "肯定错的答案zzz", tries: 99, sessionId: "!!bad!!" });
  d = await r.json();
  ok(d.correct === false && !d.explanation && d.serverWrongAttempts === 1,
    "非法 sessionId 不绕过服务端计数");
  ok((await post("/api/practice/check", { problemId: "p-draft-001", answer: "x≥1", tries: 1 })).status === 404,
    "/api/practice/check 拒绝 draft 题");
  ok((await post("/api/practice/check", { problemId: "p-004", answer: " ", tries: 1 })).status === 400,
    "/api/practice/check 拒绝空答案");
  ok(KB.verifiedProblems.every(x => KB.checkAnswer(x, x.acceptedAnswers[0])),
    "38 道 verified 题的等价答案均可判对");
  r = await post("/api/tutor", { lesson: "导数与函数的单调性、极值", problem: KB.problemById.get("p-033").question,
    problemId: "p-033", pointIds: KB.problemById.get("p-033").pointIds,
    messages: [{ role: "user", content: "这题怎么入手？" }] });
  d = await r.json();
  ok(r.status === 200 && d.matchedPoints.some(m => m.pointId === "kp-derivative-application" && m.score >= 15)
    && d.matchedPoints.some(m => m.pointId === "kp-derivative-rules"),
    "/api/tutor 利用 problemId/pointIds 题目关联检索多知识点");

  ok(!fs.existsSync(path.join(dataDir, "data")) && fs.readdirSync(dataDir).length === 0,
    "后端全程不写任何数据文件（DATA_DIR 未被创建）");
  srv.kill(); up.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
  console.log(`\n通过 ${pass}，失败 ${fail}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
