"use strict";
// 运行：node test_mathmate.js（需 Node 18+，无需任何密钥，AI 上游用本地模拟服务）
const http = require("http"), fs = require("fs"), vm = require("vm"), path = require("path"), { spawn } = require("child_process");
let pass = 0, fail = 0;
const ok = (c, name) => { c ? pass++ : fail++; console.log((c ? "✓ " : "✗ ") + name); };

/* ---------- 前端逻辑（用最小 DOM 桩在 vm 里运行真实页面脚本） ---------- */
function frontend(seed) {
  const html = fs.readFileSync(path.join(__dirname, "mathmate_ai_v0_4.html"), "utf8");
  const code = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const els = {}, store = seed || {};
  const el = id => els[id] ||= { id, value: "", textContent: "", innerHTML: "", checked: true, disabled: false, style: {}, dataset: {}, classList: { toggle(c, f) { this.hidden = c === "hidden" ? f : this.hidden; }, hidden: false }, addEventListener() {} };
  const ctx = { document: { getElementById: el, querySelectorAll: () => [] }, window: { scrollTo() {} }, confirm: () => true, fetch: async () => { throw new Error("offline"); }, console,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, AbortController, setTimeout, clearTimeout };
  vm.createContext(ctx); vm.runInContext(code, ctx);
  return { ctx, el, store, run: s => vm.runInContext(s, ctx) };
}
const F = frontend();
ok(F.run('same("1/2","0.5")&&same("０．５","1/2")&&same("f(3)=7","7")&&same("x = 2","2")'), "答案比较：分数/小数/全角/前缀等价");
ok(F.run('!same("递增","递减")&&!same("8","7")'), "答案比较：不同答案不会误判");
ok(F.run('names.length===18&&names.every(n=>lessons[n].problems.length===2&&lessons[n].problems.every(p=>p.q&&p.answers.length&&p.hints.length>=2&&p.explain))'), "18 个知识点 × 2 题，均含提示与解析");
ok(F.run('tabs.includes("photo")&&$("photoFile")&&$("recognizeImage")&&$("recognizedText")'), "拍照识题页面包含上传、识别和校对控件");
F.run('showTab("photo")');
ok(F.el("photoView").classList.hidden === false, "主导航可切换到拍照识题页面");
F.el("answer").value = "8"; F.run("grade()");
ok(F.run("state.mistakes.length===1&&state.done===1&&state.correct===0"), "答错：计入错题本，不公布答案");
ok(!F.el("feedback").innerHTML.includes("2 × 3 + 1 = 7"), "答错反馈不含标准解析");
F.el("answer").value = "７"; F.run("grade()");
ok(F.run('state.solved["函数的概念#0"]===true&&state.mistakes[0].resolved===true'), "答对：标记已解决");
F.run("pi=1;renderProblem()"); F.el("answer").value = "3"; F.run("grade()");
ok(F.run('state.mastered.includes("函数的概念")'), "两题全对 → 知识点已掌握");
F.run('showTab("courses")');
ok(F.el("classView").classList.hidden === true && F.el("coursesView").classList.hidden === false, "标签切换：仅显示目标页面（修复 V0.2 切换后页面全部消失）");
ok(JSON.parse(F.store.mathmate_ai_progress_v02).done === 3, "localStorage 沿用 V0.2 的键并持久化");
const old = { mathmate_ai_progress_v02: JSON.stringify({ done: 5, correct: 2, mastered: ["数列"], mistakes: [{ lesson: "数列", problem: "数列 3、6、9、12…… 的第 5 项是多少？", answer: "14", date: "x" }] }) };
const G = frontend(old);
ok(G.run("state.done===5&&state.mastered[0]==='数列'&&state.mistakes.length===1&&typeof state.solved==='object'"), "兼容读取 V0.2 旧记录");
G.run("mIndex(state.mistakes[0])===0&&renderMistakes()");
ok(G.el("mistakeBook").innerHTML.includes("数列 3、6、9、12"), "旧错题可在错题本显示");
G.run("state.mistakes[0].answer='<img src=x onerror=alert(1)>';renderMistakes()");
ok(!G.el("mistakeBook").innerHTML.includes("<img"), "用户输入被转义（防 XSS）");
(async () => {
  G.el("askText").value = "为什么？"; await G.run("ask()");
  ok(G.run("chat[chat.length-1].role")==="s" && G.run("chat[chat.length-1].content").includes("未连接"), "后端不可用：如实提示，不伪造 AI 回答");

  /* ---------- 后端接口（模拟上游模型） ---------- */
  let upstreamBody = null;
  const up = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => { upstreamBody = { auth: q.headers.authorization, body: JSON.parse(b) }; s.setHeader("Content-Type", "application/json"); s.end(JSON.stringify({ choices: [{ message: { content: "先想想：x = 3 代入后，第一步算什么？" } }] })); }); }).listen(4010);
  const start = env => new Promise(r => { const p = spawn("node", ["server.js"], { cwd: __dirname, env: { ...process.env, ...env } }); p.stdout.on("data", () => r(p)); });
  const post = (port, body) => fetch(`http://127.0.0.1:${port}/api/tutor`, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const postImage = (port, body) => fetch(`http://127.0.0.1:${port}/api/solve-image`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const good = { lesson: "函数的概念", problem: "f(3)?", reference: "7", lastAnswer: "6", tries: 1, hintsUsed: 0, messages: [{ role: "user", content: "我不会" }] };

  const s1 = await start({ PORT: "4011", LLM_API_KEY: "", LLM_BASE_URL: "", LLM_MODEL: "" });
  const h0 = await (await fetch("http://127.0.0.1:4011/api/health")).json();
  ok(h0.ai === false && h0.visionConfigured === false && h0.visionModel === null, "未配置密钥：health 报告 AI/视觉状态");
  ok((await post(4011, good)).status === 503, "未配置密钥：/api/tutor 返回 503，不假装回答");
  ok((await postImage(4011, { image: "data:image/jpeg;base64,/9j/2Q==" })).status === 503, "未配置密钥：拍照识题返回 503");
  ok((await (await fetch("http://127.0.0.1:4011/")).text()).includes("MathMate AI"), "同源提供前端页面");
  s1.kill();

  const sNoVision = await start({ PORT: "4013", LLM_API_KEY: "sk-test-secret", LLM_BASE_URL: "http://127.0.0.1:4010", LLM_MODEL: "m" });
  const hv = await (await fetch("http://127.0.0.1:4013/api/health")).json();
  ok(hv.ai === true && hv.visionConfigured === false && hv.visionModel === null, "未明确配置视觉模型：health 不自动启用可能计费模型");
  ok((await postImage(4013, { image: "data:image/jpeg;base64,/9j/2Q==" })).status === 503, "未明确配置视觉模型：拍照接口安全拒绝调用");
  sNoVision.kill();

  const s2 = await start({ PORT: "4012", LLM_API_KEY: "sk-test-secret", LLM_BASE_URL: "http://127.0.0.1:4010", LLM_MODEL: "m", GROQ_VISION_MODEL: "qwen/qwen3.8-27b", RATE_PER_MIN: "4" });
  const r = await post(4012, good), d = await r.json();
  ok(r.status === 200 && d.reply.includes("先想想"), "配置后：返回上游模型的真实回复");
  ok(upstreamBody.auth === "Bearer sk-test-secret" && upstreamBody.body.messages[0].role === "system" && upstreamBody.body.messages[0].content.includes("不直接公布"), "密钥仅在服务端附加；系统提示包含引导式教学规则");
  ok(!JSON.stringify(d).includes("sk-test-secret") && !(await (await fetch("http://127.0.0.1:4012/")).text()).includes("sk-test"), "响应与页面中不含密钥");
  ok((await post(4012, "不是json")).status === 400, "非法 JSON → 400");
  const imageBad = await postImage(4012, { image: "data:image/svg+xml;base64,PHN2Zz4=" });
  ok(imageBad.status === 400, "拍照识题：拒绝不支持的图片 MIME 类型");
  const spoof = await postImage(4012, { image: "data:image/jpeg;base64,SGVsbG8=" });
  ok(spoof.status === 400, "拍照识题：校验图片文件签名，拒绝伪造 MIME 类型");
  const imageOk = await postImage(4012, { image: "data:image/jpeg;base64,/9j/2Q==" });
  ok(imageOk.status === 200 && (await imageOk.json()).recognizedText.includes("先想想"), "拍照识题：图片转发视觉模型并返回识别文本");
  ok(upstreamBody.body.model === "qwen/qwen3.8-27b" && Array.isArray(upstreamBody.body.messages[0].content) && upstreamBody.body.messages[0].content[1].type === "image_url", "拍照识题：调用视觉模型并传入 base64 图片");
  ok((await post(4012, { ...good, messages: [] })).status === 400, "没有用户问题 → 400");
  ok((await post(4012, { ...good, messages: [{ role: "user", content: "x".repeat(20000) }] })).status === 413, "超大请求 → 413");
  await post(4012, good); await post(4012, good);
  ok((await post(4012, good)).status === 429, "超过每分钟限额 → 429");
  s2.kill(); up.close();
  console.log(`\n通过 ${pass}，失败 ${fail}`); process.exit(fail ? 1 : 0);
})();
