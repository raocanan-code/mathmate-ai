# MathMate AI V0.5 交接文档（知识库阶段 · 完全免费版）

## 基线与原则
在 V0.4 基础上扩展，未推倒重写：页面结构、18 个课堂模块、拍照识题、
`/api/health`、`/api/tutor`、`/api/solve-image`、Groq 环境变量
（`LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` / `GROQ_VISION_MODEL`）、
localStorage 键 `mathmate_ai_progress_v02` 全部兼容。**本阶段未部署、未推 GitHub。**

## 免费方案决策（重要）
- 完全免费：Render free 实例，**不用 PostgreSQL、不买付费实例、不挂 Persistent Disk、
  不创建任何收费资源**，`render.yaml` 为 `plan: free` 且无 disk 配置。
- 学习记录**只存浏览器 localStorage**，后端不写 records 文件、不连数据库。
  `server.js` 不引用 `store.js`；`store.js` 仅保留未来 PG 迁移设计，默认不启用。
- `/api/records` 与 `/api/identity/*` 已禁用，统一返回 410 并说明改用导出/导入。
- `/api/health` 返回 `storage:"local"` 与说明文案。
- 知识库/题库是随代码部署的静态 JSON，后端重启/休眠/重新部署不丢失。
- 当前阶段不追求跨设备云端同步；换设备靠导出/导入 JSON。

## 新增文件
- `knowledge.json`：13 章 / 38 知识点。章节含教材版本对应（人教A版/北师大版，仅作参考，
  不含教材页码）；知识点含别名、概要、关键公式、前置、后续、常见薄弱点、难度。
- `problems.json`：40 题 = 38 道 verified + 2 道 draft 示例。每知识点至少 1 道 verified；
  全部为自编练习并标注「非真题」，含答案、步骤、易错点、核验状态。
  **draft 题永不进入教学注入、`/api/knowledge` 与推荐。**
- `knowledge.js`：知识库加载与引用校验、多知识点检索排序、掌握度计算、推荐逻辑。
- `store.js`：未来 PostgreSQL 迁移设计（接口与 PgStore 草案），**默认不启用**。
- `test_knowledge.js`：知识库阶段测试。`.gitignore`：忽略 `data/` 与 `node_modules/`。

## 检索排序（/api/tutor 注入）
问题文本 + 当前课程 + 当前题 → 多知识点打分：题目 `pointIds` 直接关联 +15，
名称/别名命中 +10（长别名略加权），章节匹配 +5，已命中知识点的前置补入 +2；
取前 5 注入系统提示（概要、公式、前置、薄弱点、verified 例题及教师参考答案，
并要求学生尝试不足时不直接公布）。响应新增可选字段 `matchedPoints`，旧前端可忽略。
一道题可关联多个知识点（`problems.json` 中多道题已示范）。

## API
- `GET /api/knowledge[?chapter=ch-function]`：章节、知识点、verified 题（不下发答案/步骤）。
- `POST /api/recommend` `{records?, mastery?, mistakes?}`：**无状态计算**。前端把本地
  记录随请求发来，后端算完即弃、不保存。薄弱点（尝试≥2 且正确率<60% 或近期错题）
  优先，前置未掌握先推前置，已掌握推后续，无记录从第一章起点；不随机。
  每条附理由与 verified 题 id，响应另含 `mastery`。
- `GET/POST /api/records`、`POST /api/identity/*`：已禁用，410。
- `/api/health` 含 `storage:"local"`、`storageNote`、`knowledge` 规模字段。
- `/api/tutor`、`/api/solve-image` 与 V0.4 兼容，Groq 环境变量不变。

## 本地学习记录与导出/导入
- 记录键 `mathmate_records_v1`：数组元素
  `{id, problemId, pointIds[], correct, tries, hintsUsed, at, source}`，上限 5000 条。
  每次答题追加一条；首次打开把 V0.4 旧进度 solved/mistakes 转成确定性 id 的
  legacy 记录合并进本地（去重，旧进度保留不删）。
- 薄弱分析前端本地计算（`computeLocalMastery`），学习档案页展示正确率<60% 的知识点。
- 导出：下载 `mathmate-records-YYYY-MM-DD.json`，格式
  `{app:"MathMate AI", version:1, exportedAt, records, progress}`。
- 导入：先完整校验（version=1、records 为数组、每条 id/correct/pointIds/problemId/at
  字段类型、progress 为对象），校验失败报错且**不改动本机数据**；通过后记录按 id
  去重合并、进度取并集/较大值，**不覆盖已有记录**，提示新增/跳过条数。
- 限制：清浏览器数据或换浏览器未导出会丢记录；无账号、无云同步。提醒学生定期导出。

## 前端改动
新增「知识库」页签：推荐展示 + 章节/知识点浏览（前置、易错点、已核验练习数）；
学习档案页新增薄弱知识点、导出/导入 JSON，文案明确记录只存本机。原页面结构保留。

## 未来迁移 PostgreSQL（预留，未启用）
records 与导出 JSON 结构可直接作导入格式；`store.js` 保留 PgStore 设计
（表 `mathmate_students` / `mathmate_bind_codes`）。启用需另行决策并完成：
创建 PostgreSQL、`npm install pg`、设置 `DATABASE_URL`、把 store 接回 server.js、
账号/身份设计、历史导出 JSON 导入脚本。免费版阶段不要做。

## 测试
- `node test_mathmate.js`：V0.4 旧功能回归。
- `node test_knowledge.js`：数据完整性（13/38/38）、检索排序多知识点、draft 过滤、
  推荐逻辑、导出结构、导入校验/去重/不覆盖/坏文件不破坏、本地记录与旧进度迁移模拟、
  后端不写文件、records/identity 禁用 410、health storage=local、
  recommend 无状态、tutor 旧格式兼容与知识注入。
- 上游模型为本地模拟，未用真实 Groq Key。

## 已知限制 / 下一步
- 知识点概要为自编概括，未逐章对齐各省教材原文；题库为自编练习，无高考真题。
- 检索为规则打分（别名+章节+前置+题目关联），非向量语义检索；拍照识题文本尚未接入检索。
- 无账号、无跨设备云同步，靠导出/导入；正式版再评估账号 + PostgreSQL。

## 第二轮修复（2026-12-23）
1. **38 知识点全入口**：知识库页每个知识点有「学习并练习这个知识点」按钮，进入练习面板
   （概要/公式/前置/薄弱点 + 题库 verified 题 + 提交判题 + 换一道/下一步 + 问 AI）。
   答题记录带真实 `problemId` 与多 `pointIds`（source=`practice`），全部 38 点可积累掌握度。
   课堂 18 课每道题也映射多知识点（`LESSON_PROBLEM_POINTS`）与对应题库题 id
   （`LESSON_BANK_ID`，无对应题为 null），课堂记录同样带多 pointIds。
2. **tutor 题目关联接通**：课堂与练习的 `/api/tutor` 请求均传 `problemId` + `pointIds`，
   后端检索按题目直接关联 +15 打分（draft 题不参与）。
3. **推荐可操作**：推荐卡片与薄弱知识点均有「开始学习练习/开始针对性练习」按钮，
   有对应课堂的另有「去对应课堂」，不再只显示文字。
4. **判题接口** `POST /api/practice/check` `{problemId, answer, sessionId}`（tries 已废弃，见最后一轮修复）：只判 verified 题，
   答案不下发前端；`problems.json` 每道 verified 题新增 `acceptedAnswers` 等价写法，
   规范化全角/空格/标点/负号，数值分数按值比较。答错先给易错提醒，答对或尝试≥3 次给步骤解析。
5. **导入强校验**：文件 ≤2MB（读文件前检查）、records ≤5000 条、pointIds ≤5、
   progress 内部字段严格类型（done/correct 非负整数且 correct≤done、mastered/mistakes/solved
   结构与长度上限、mistakes 字段长度、resolved 布尔）。先全校验后合并，失败不改本机数据。
6. **多设备合并一致性**：记录按 id 去重（文件内重复也去重），错题按内容去重且 resolved 取或，
   solved 取或，mastered 取并集；done/correct 从合并后记录重算并保留旧计数器下限，
   重复导入不重复计算。合并后超 5000 条拒绝导入。
7. 免费架构不变：无数据库、无付费资源、后端不写文件；V0.4 页面/AI/拍照/历史记录兼容。

第二轮测试：test_mathmate.js 32 通过、test_knowledge.js 80 通过（原 52 + 新增 28），合计 112 项全过。

## 最后一轮修复（判题尝试可信度 + 导入白名单）

1. **判题不信任客户端 tries**：`POST /api/practice/check` 完全忽略请求中的 `tries`，
   解析解锁只由服务端计数决定——答对立即给解析；同一「匿名会话标识 + 题目」
   答错满 3 次才给解析，答错先给易错提醒。伪造 `tries:99` 第一次错误不给答案。
   前端生成随机匿名 `sessionId`（存 localStorage `mathmate_session_id`，不是账号、
   不含个人信息）随判题请求发送，服务端校验格式（16–64 位字母数字/下划线/连字符）；
   无效或缺失时退化为按 IP 计数（兼容旧客户端）。不同题目、不同会话计数隔离；
   答对后清除该题计数。响应新增 `serverWrongAttempts` / `explanationUnlocked` /
   `attemptsBeforeExplanation`，前端据此提示还差几次可看解析。
2. **内存状态的明确限制**：尝试计数存在 Render 免费实例的进程内存中（条目 2 小时
   过期、上限 10000 条防膨胀），**实例重启、休眠唤醒或重新部署后计数清零，
   更换会话标识也可重新计数**。它只防「伪造 tries 参数直接拿解析」，
   不宣称永久防绕过；免费架构下不引入数据库或持久化存储。
3. **导入白名单**：`pointIds` 必须是 knowledge.json 中真实存在的 38 个知识点 ID
   （前端内置白名单与知识库加载结果取并集）；`progress.mastered` 必须是真实课程名
   或知识点 ID；`progress.solved` 键必须是「真实课程名#题号」且题号在该课程
   题量范围内。任一无效标识整文件拒绝导入，本机数据不变。
4. 免费架构、V0.4 页面/AI 答题/拍照识题/历史记录兼容不变，未部署。

最后一轮测试：test_mathmate.js 32 通过、test_knowledge.js 96 通过
（原 80 + 新增 16：伪造 tries:99、正常 3 次流程、题目/会话隔离、答对清计数、
非法 sessionId、前端传 sessionId 不传 tries、导入无效 pointIds/mastered/solved 拒绝、
白名单与 knowledge.json 一致），合计 128 项全过。

## UI/UX 视觉升级（本地，未部署）
- 只改 mathmate_ai_v0_4.html 样式与布局，增量 JS 仅 renderHome/renderChapterCards；业务逻辑、接口、localStorage 键、38 知识点入口、推荐/记录/导出导入/拍照全部保留，视觉模型未启用。
- 浅色背景、蓝紫强调、卡片布局；新增首页（继续学习/今日目标/进度/最近学习/快捷入口，真实本地数据）；课程中心 13 章卡片；知识库章节折叠+掌握状态；AI 粘性输入栏；手机底部导航；按钮 ≥44px。
- 新增 test_ui.js 40 项，npm test 三套合计 168 项。
- 截图：本机无可用无头浏览器（系统 Chrome 被 WebGL 策略拦截启动），未生成，需有浏览器环境补截。

## 第二次 UI 重构（信息架构，本地，未部署）
- 参考：nicelydone 式左侧导航+大留白工作台、TutorAI 式居中对话底部输入、
  dribbble 式左侧菜单+课程卡片网格带进度、手机 Welcome 大标题+统计小卡+底部导航。
- 电脑端：左侧固定导航（首页/AI老师/课程中心/知识库/错题本/学习档案，拍照在
  「工具」次级），右侧独立视图切换（切页回顶部），不再纵向堆叠长页。
- 首页只留品牌欢迎、继续学习（深色主卡）、今日目标/进度/最近学习统计卡、
  AI 老师快捷入口与少量文字链接；不展示完整知识库/课程列表/拍照区。
- AI 老师：课程目录侧列 + 居中限宽 760px 对话区，简洁气泡，底部 sticky 输入栏。
- 课程中心：13 章目录卡片（章序、章名、知识点名组成的介绍、知识点数、
  已练习进度条、进入学习按钮），下方课堂课程卡。
- 设计：浅色 #fafafa、克制靛蓝 #4f46e5、大量留白、细边框代替重阴影、
  无渐变、模块形态分化（深色主卡/统计卡/列表行/折叠行）。
- 手机端：简洁顶栏 + 底部导航（6 项，拍照经首页/AI页入口），独立切换、
  无横向溢出、输入框 sticky 在底栏上方、触控 ≥44px、输入 16px 防缩放。
- 保护：接口、38 知识点、判题、记录、导出导入、localStorage 键、关键 id
  全部保留；JS 仅改 showTab 回顶部与章节卡模板，未改业务逻辑。
- 测试：原 168 项全过 + test_ui 新增 17 项布局测试，合计 185 项全过。
- 截图：本机 Chrome 仍被 WebGL 策略拦截，未能生成，需真实浏览器环境补截。

## 第三轮 UI 视觉重设计（本地，未部署，未推 GitHub）
- 规范色板：浅 bg #F7F8FC / surface #FFFFFF / surface2 #F1F2F7 / ink #20212B /
  ink2 #747887 / muted #A0A4B1 / line #E9EAF0；深 bg #111218 / surface #191B24 /
  surface2 #222530 / ink #F2F3F8 / ink2 #A4A8B7。辅助色只表状态不装饰。
- 深浅色分别设计：跟随系统 + 侧栏/手机顶栏手动切换，存 localStorage
  独立键 mathmate_theme，不动学习记录键。
- 首页：品牌欢迎 + 今日专注卡（真实当前课程/进度）+ 继续学习 + 统计 + AI 入口。
- AI 老师：教学四步（理解概念/看清公式/动手练习/复盘错因）、练习卡、
  快捷提问、学生气泡清晰不过度圆润、AI 消息自然教学排版无大卡片、
  重点公式单独展示、结论柔和强调、底部 sticky 输入。
- 课程：13 章卡片大数字+进度；知识库章节卡片化；错题空状态；
  档案正确率可视化+薄弱点进度条（均真实本地数据）。
- 手机：浮动胶囊底部导航 fixed + 安全区，内容底部留白，输入栏在其上方。
- 保护：API、13 章 38 点题库、localStorage、导入导出、环境变量不变；无收费。
- 测试：32+96+79=207 项全过（test_ui 新增 22 项第三轮检查）。
