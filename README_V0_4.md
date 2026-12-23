# MathMate AI V0.4 部署说明

## 包含文件
- `server.js`：Node.js 后端，包含文字辅导与拍照识题接口。
- `mathmate_ai_v0_4.html`：V0.4 前端页面。
- `test_mathmate.js`：自动化测试。
- `package.json`、`render.yaml`：运行与 Render 配置。
- `MATHMATE_AI_HANDOFF_V0_4.md`：版本交接文档。
- `mathmate_ai_v0_3.html`、`MATHMATE_AI_HANDOFF_V0_3.md`：旧版回滚参考。

## Render 环境变量
继续保留并核对：
- `LLM_API_KEY`：你刚刚重新生成的 Groq Key。
- `LLM_BASE_URL`：必须是 `https://api.groq.com/openai/v1`，不要把 Key 拼在 URL 后面。
- `LLM_MODEL`：你 Groq 控制台中实际可用的文字模型 ID。
- `TRUST_PROXY=1`：保留。

拍照识题另有可选变量：
- `GROQ_VISION_MODEL`：视觉模型 ID。

**注意：代码不会默认启用视觉模型，避免未经确认产生费用。** Groq 官方文档目前列出 `qwen/qwen3.8-27b` 支持图片输入，但其公开价目表是按 Token 计费。只有确认账户可用额度、免费层限制和价格后，才在 Render 中设置该变量。

## 部署步骤
1. 将 ZIP 解压到项目仓库。
2. 用本包中的 `server.js`、`mathmate_ai_v0_4.html`、`test_mathmate.js`、`package.json`、`render.yaml` 替换旧文件。
3. 确保 Render 启动命令仍为 `node server.js`。
4. 确保 Render 环境变量填写正确，尤其是 `LLM_BASE_URL` 和 `LLM_MODEL`。
5. 提交并推送到 Render 连接的 Git 仓库，等待自动部署；或按你当前 Render 部署方式手动触发部署。
6. 部署后打开网站，检查首页、`/api/health`、文字提问和拍照识题页面。

## 本地测试
Node.js 18 或更高版本：
```bash
npm test
# 或
node test_mathmate.js
```

本次本地自动化测试：32 项通过，0 项失败。测试中的 Groq 上游为本地模拟服务，并未使用你的真实 API Key，也未产生 Groq 调用费用。

## 当前尚未完成
- 尚未导入完整、经核验的全国各版本教材章节资料。
- 尚未导入近年全国各省市高考真题原文及逐题解析。
- 当前 18 个知识模块、36 道练习是课程原型内容，不应宣称覆盖全部教材或全部考点。
- 拍照识题的 UI 和后端接口已实现，但真实 Groq 视觉模型尚未调用验证；需配置 `GROQ_VISION_MODEL` 后再做真实图片测试。
- 尚未完成真实手机浏览器人工验收。
