"use strict";
/* UI 升级检查：移动端与交互锚点（不改业务逻辑） */
const fs=require("fs"),path=require("path");
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log("✓ "+m)}else{fail++;console.log("✗ "+m)}};
const html=fs.readFileSync(path.join(__dirname,"mathmate_ai_v0_4.html"),"utf8");
ok(/name="viewport"[^>]*width=device-width/.test(html)&&html.includes("viewport-fit=cover"),"viewport 含 viewport-fit=cover");
ok(html.includes('id="homeView"')&&html.includes("继续学习")&&html.includes("今日学习目标")&&html.includes("学习进度概览")&&html.includes("最近学习"),"首页含继续学习/今日目标/进度/最近学习");
ok(html.includes('data-tab="home"')&&html.includes('tabs=["home","class","courses","photo","knowledge","mistakes","progress"]'),"导航含首页且 tabs 完整");
ok(/@media\(max-width:720px\)[\s\S]*?\.bottomnav\{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:999/.test(html),"手机端底部固定导航");
ok(html.includes('class="askbar"')&&/\.askbar\{position:sticky/.test(html),"AI 输入区 sticky 不被键盘遮挡");
ok(/\.btn\{[^}]*min-height:44px/.test(html)&&/\.nav button\{[^}]*min-height:44px/.test(html),"按钮点击区 ≥44px");
ok(/input[^{]*\{[^}]*font-size:16px/.test(html)||html.includes("font-size:16px;min-width:0"),"输入框 16px 防手机缩放");
ok(html.includes("overflow-x:hidden")&&html.includes("max-width:100%"),"防横向溢出");
["answer","submit","hint","nextP","askText","askBtn","photoFile","recognizeImage","recognizedText","askRecognized","knowledgeList","recommendList","practicePanel","mistakeBook","onlyOpen","exportBtn","importFile","resetProgress","courseGrid","chapterGrid","homeContinue"].forEach(id=>
  ok(html.includes(`id="${id}"`),"关键 id 保留: "+id));
["/api/tutor","/api/practice/check","/api/knowledge","/api/recommend","/api/health","/api/solve-image"].forEach(u=>
  ok(html.includes(u),"接口路径不变: "+u));
ok(html.includes("mathmate_ai_progress_v02")&&html.includes("mathmate_records_v1"),"localStorage 键不变");
ok(html.includes("学习并练习这个知识点")&&html.includes("startPointPractice")&&html.includes("开始学习练习"),"38 知识点练习与推荐入口保留");
ok(html.includes('<details class="chapter">'),"知识库章节折叠");
ok(html.includes('id="chapterGrid"')&&html.includes("renderChapterCards"),"课程中心 13 章卡片");
ok(!/linear-gradient\(120deg,#111b2d/.test(html),"去除旧深色廉价渐变头图");

/* 第二次 UI 重构：信息架构 */
ok(html.includes('class="sidebar"')&&/\.sidebar\{position:fixed/.test(html),"电脑端左侧固定导航栏");
["home","class","courses","knowledge","mistakes","progress","photo"].forEach(t=>
  ok((html.match(new RegExp('data-tab="'+t+'"','g'))||[]).length>=1,"侧栏导航含: "+t));
ok(html.includes('class="nav bottomnav"')&&html.includes('class="mobilebar"'),"手机端顶栏+底部导航");
ok(/\.main\{[^}]*margin-left:248px/.test(html),"右侧内容区独立于侧栏");
const home=html.slice(html.indexOf('id="homeView"'),html.indexOf('id="classView"'));
ok(home.includes("继续学习")&&home.includes("今日学习目标")&&home.includes("学习进度概览")&&home.includes("最近学习")&&home.includes("问 AI 老师"),"首页只留欢迎/继续/目标/进度/最近/AI入口");
ok(!home.includes('id="knowledgeList"')&&!home.includes('id="chapterGrid"')&&!home.includes('id="photoFile"')&&!home.includes('id="courseGrid"'),"首页不堆完整知识库/课程/拍照");
ok(html.includes('class="lessonwrap"')&&/\.lessonwrap\{max-width:760px;margin:0 auto/.test(html),"AI老师对话区居中限宽");
ok(html.includes("进入学习 →")&&html.includes("chapintro")&&html.includes("个知识点 · 已练习"),"课程卡含介绍/知识点数/进度/进入按钮");
ok(!/linear-gradient/.test(html),"无廉价渐变");
ok((html.match(/<section id="\w+View"/g)||[]).length===7,"7 个独立视图 section");
ok(html.includes('try{window.scrollTo(0,0)}catch{}'),"视图切换回顶部不纵向堆叠寻找");

/* 第三轮 UI：设计规范色板 + 深浅色 + 教学排版 */
["#F7F8FC","#FFFFFF","#F1F2F7","#20212B","#747887","#A0A4B1","#E9EAF0","#111218","#191B24","#222530","#F2F3F8","#A4A8B7"].forEach(c=>ok(html.includes(c),"规范色板含 "+c));
ok(html.includes('html[data-theme="dark"]')&&html.includes("mathmate_theme")&&html.includes("data-theme-toggle"),"深浅色分别设计+手动切换");
ok(html.includes("prefers-color-scheme: dark"),"跟随系统深色");
ok(html.includes('class="focus-card"')&&html.includes('id="homeFocusName"'),"首页今日专注卡");
ok(html.includes('class="steps"')&&html.includes("理解概念")&&html.includes("复盘错因"),"教学过程四步");
ok(html.includes("data-prompt")&&html.includes("只给第一步提示"),"AI 快捷提问");
ok(/\.msg\.a\{[^}]*background:transparent/.test(html)&&/\.msg\.u\{[^}]*border-radius:16px 16px 6px 16px/.test(html),"AI自然排版无大卡片/学生气泡不过度圆润");
ok(html.includes('id="accuracyNum"')&&html.includes('id="accuracyBar"'),"档案正确率可视化");
ok(/\.bottomnav\{left:12px;right:12px;bottom:calc\(10px \+ env\(safe-area-inset-bottom\)\)/.test(html),"手机浮动底部导航安全区");
ok((html.match(/<svg viewBox=/g)||[]).length>=12,"导航 SVG 图标");
ok(html.includes('class="practice-card"')&&html.includes('class="ghostnum"'),"练习卡+章节大数字");
console.log(`\n通过 ${pass}，失败 ${fail}`);process.exit(fail?1:0);
