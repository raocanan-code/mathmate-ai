"use strict";
/* MathMate 知识库逻辑：加载 knowledge.json / problems.json、多知识点检索排序、掌握度与推荐。
   规则：status=draft 的题目永不进入教学注入、知识库接口与推荐；只有 verified 可用。 */
const fs = require("fs"), path = require("path");

const knowledge = JSON.parse(fs.readFileSync(path.join(__dirname, "knowledge.json"), "utf8"));
const problemBank = JSON.parse(fs.readFileSync(path.join(__dirname, "problems.json"), "utf8"));

const chapters = [...knowledge.chapters].sort((a, b) => a.order - b.order);
const chapterById = new Map(chapters.map(c => [c.id, c]));
const points = knowledge.points;
const pointById = new Map(points.map(p => [p.id, p]));
const allProblems = problemBank.problems;
const verifiedProblems = allProblems.filter(p => p.status === "verified");
const problemById = new Map(allProblems.map(p => [p.id, p]));

// 启动时校验引用完整性，数据写错宁可启动失败也不要悄悄注入错误内容
for (const p of points) {
  if (!chapterById.has(p.chapterId)) throw new Error(`知识点 ${p.id} 的章节不存在: ${p.chapterId}`);
  for (const ref of [...(p.prerequisites || []), ...(p.next || [])])
    if (!pointById.has(ref)) throw new Error(`知识点 ${p.id} 引用了不存在的知识点: ${ref}`);
}
for (const pr of allProblems)
  for (const pid of pr.pointIds || [])
    if (!pointById.has(pid)) throw new Error(`题目 ${pr.id} 引用了不存在的知识点: ${pid}`);

const problemsForPoint = pointId =>
  verifiedProblems.filter(p => (p.pointIds || []).includes(pointId));

/* 多知识点检索排序：
   名称/别名命中 +10（每点只计一次，取最长命中别名避免短词误伤排序时另加长度权重）
   题目 pointIds 直接关联 +15（problemId 对应 verified 题，或请求显式传 pointIds）
   章节匹配 +5（当前课程名命中该章，或文本提到章名）
   前置知识 +2（已命中知识点的 prerequisite，未直接命中时补入，帮助老师先补基础）
   取分数 >0 的前 limit 个，按分数降序，同分按章节顺序、难度升序。 */
function searchPoints({ text = "", lesson = "", problemId = "", pointIds = [], limit = 5 } = {}) {
  const hay = `${lesson} ${text}`;
  const scores = new Map(); // id -> {score, reasons[]}
  const add = (id, pts, reason) => {
    if (!pointById.has(id)) return;
    const cur = scores.get(id) || { score: 0, reasons: [] };
    cur.score += pts; cur.reasons.push(reason); scores.set(id, cur);
  };

  const direct = new Set(Array.isArray(pointIds) ? pointIds : []);
  const prob = problemId ? problemById.get(problemId) : null;
  if (prob && prob.status === "verified") (prob.pointIds || []).forEach(id => direct.add(id));
  direct.forEach(id => add(id, 15, "题目直接关联"));

  for (const p of points) {
    const names = [p.name, ...(p.aliases || [])].filter(Boolean);
    const hit = names.filter(n => hay.includes(n)).sort((a, b) => b.length - a.length)[0];
    if (hit) add(p.id, 10 + Math.min(hit.length, 6) / 10, `名称/别名命中「${hit}」`);
    const ch = chapterById.get(p.chapterId);
    if (ch && lesson && (lesson === ch.name || ch.name.includes(lesson) || lesson.includes(ch.name)))
      add(p.id, 5, "章节匹配");
  }
  // 前置补入：只对已命中的点补一层
  for (const id of [...scores.keys()])
    for (const pre of pointById.get(id).prerequisites || [])
      if (!scores.has(pre)) add(pre, 2, `「${pointById.get(id).name}」的前置知识`);

  return [...scores.entries()]
    .map(([id, s]) => ({ point: pointById.get(id), score: Math.round(s.score * 10) / 10, reasons: s.reasons }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score
      || chapterById.get(a.point.chapterId).order - chapterById.get(b.point.chapterId).order
      || a.point.difficulty - b.point.difficulty)
    .slice(0, limit);
}

/* 把检索结果拼成注入 AI 系统提示的知识上下文（只含 verified 例题，答案标注为教师参考） */
function knowledgeContext(matches) {
  if (!matches.length) return "";
  const lines = matches.map(({ point: p }) => {
    const pre = (p.prerequisites || []).map(id => pointById.get(id).name).join("、") || "无";
    const ex = problemsForPoint(p.id)[0];
    return `- 【${p.name}】${p.summary} 公式：${(p.keyFormulas || []).join("；") || "无"}。前置知识：${pre}。常见薄弱点：${(p.commonWeaknesses || []).join("；")}。`
      + (ex ? ` 参考例题（自编已核验，学生尝试不足时不要直接公布答案）：${ex.question} 答案：${ex.answer}。` : "");
  });
  return `\n【知识库匹配知识点（按相关性排序，讲解时优先围绕这些知识点，先补前置再推进）】\n${lines.join("\n")}`;
}

function computeMastery(records) {
  const mastery = {};
  for (const r of records || []) {
    for (const pid of r.pointIds || []) {
      if (!pointById.has(pid)) continue;
      const m = mastery[pid] ||= { attempts: 0, correct: 0, rate: 0, lastAt: null };
      m.attempts++; if (r.correct) m.correct++;
      if (!m.lastAt || String(r.at || "") > m.lastAt) m.lastAt = r.at || null;
    }
  }
  for (const m of Object.values(mastery)) m.rate = m.attempts ? Math.round(m.correct / m.attempts * 100) / 100 : 0;
  return mastery;
}
const isMastered = m => !!m && m.attempts >= 2 && m.rate >= 0.8;
const isWeak = m => !!m && m.attempts >= 2 && m.rate < 0.6;

/* 推荐逻辑（基于实际记录 + 知识点关联，不随机）：
   1. 薄弱点（尝试≥2 且正确率<60%，或近期错题涉及）优先；其前置未掌握时先推前置；
   2. 已掌握知识点的后续（next）中未掌握的；
   3. 无任何记录时按章节顺序推起点。
   每条推荐附 verified 练习题 id。 */
function recommend({ mastery = {}, mistakes = [], limit = 5 } = {}) {
  const out = [], seen = new Set();
  const push = (point, reason) => {
    if (!point || seen.has(point.id) || out.length >= limit) return;
    seen.add(point.id);
    out.push({ pointId: point.id, name: point.name, chapterId: point.chapterId,
      chapterName: chapterById.get(point.chapterId).name, reason,
      problems: problemsForPoint(point.id).slice(0, 2).map(p => p.id) });
  };

  const mistakePoints = new Set();
  for (const m of mistakes || []) for (const pid of m.pointIds || []) if (pointById.has(pid)) mistakePoints.add(pid);

  const weakIds = points.map(p => p.id)
    .filter(id => isWeak(mastery[id]) || (mistakePoints.has(id) && !isMastered(mastery[id])))
    .sort((a, b) => (mastery[a]?.rate ?? 0) - (mastery[b]?.rate ?? 0));

  for (const id of weakIds) {
    const p = pointById.get(id);
    for (const preId of p.prerequisites || [])
      if (!isMastered(mastery[preId]))
        push(pointById.get(preId), `「${p.name}」较薄弱，先补前置知识「${pointById.get(preId).name}」`);
    const m = mastery[id];
    push(p, m && m.attempts
      ? `「${p.name}」正确率 ${Math.round(m.rate * 100)}%（${m.correct}/${m.attempts}），需要巩固`
      : `近期错题涉及「${p.name}」，建议针对性练习`);
  }
  for (const p of points) {
    if (!isMastered(mastery[p.id])) continue;
    for (const nextId of p.next || [])
      if (!isMastered(mastery[nextId]))
        push(pointById.get(nextId), `已掌握「${p.name}」，可以进阶到「${pointById.get(nextId).name}」`);
  }
  if (!out.length) {
    const firstChapter = chapters[0];
    for (const p of points.filter(p => p.chapterId === firstChapter.id))
      push(p, "暂无学习记录，从第一章开始打基础");
  }
  return out;
}

/* 练习判题：只对 verified 题判分。规范化全角/空格/中文标点/负号，数值与分数按值比较，
   接受 problems.json 中 acceptedAnswers 的等价写法；不做模糊包含匹配，避免误判答对。 */
function normAnswer(s) {
  return String(s == null ? "" : s).toLowerCase()
    .replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[−–—]/g, "-").replace(/½/g, "1/2")
    .replace(/[\s。！!，,、；;：:]/g, "")
    .replace(/^[^=<>]{1,12}=/, ""); // 去掉 f(3)= / x= 等前缀，保留不等式
}
function numAnswer(s) {
  return /^-?\d+(\.\d+)?(\/\d+)?$/.test(s)
    ? (s.includes("/") ? s.split("/").reduce((a, b) => a / b) : parseFloat(s)) : NaN;
}
function checkAnswer(problem, answer) {
  if (!problem || problem.status !== "verified") return false;
  const got = normAnswer(answer);
  if (!got) return false;
  const accepted = [problem.answer, ...(problem.acceptedAnswers || [])];
  return accepted.some(a => {
    const want = normAnswer(a), n = numAnswer(got), m = numAnswer(want);
    return got === want || (!isNaN(n) && !isNaN(m) && Math.abs(n - m) < 1e-9);
  });
}

module.exports = { chapters, chapterById, points, pointById, allProblems, verifiedProblems,
  problemById, problemsForPoint, searchPoints, knowledgeContext, computeMastery, recommend,
  normAnswer, checkAnswer };
