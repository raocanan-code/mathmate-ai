# MathMate AI V0.4 交接文档

## 本次基线
由用户上传的当前部署包 `MathMate_AI_当前部署版.zip` 解压审查，基线为 V0.3。没有推倒重写。

## V0.4 改动
- 保留 `/api/health`、`/api/tutor`、`mathmate_ai_progress_v02` 和原有 6 个知识点。
- 新增 12 个高中数学知识模块，当前共 18 个模块、36 道练习题。
- 新增“拍照解题”页面，支持 JPG/PNG/WEBP，最大 5MB；图片预览、识别结果人工校对，再将题目交给 AI 老师。
- 新增 `POST /api/solve-image`，复用服务端 Groq API Key，视觉模型通过 `GROQ_VISION_MODEL` 显式配置；默认留空，避免未经用户确认自动调用可能计费的模型。
- `/api/health` 新增 `vision` 和 `visionModel` 字段。
- 修复请求体超限读取逻辑，避免超限后可能解析截断请求。
- 图片不写入 localStorage 或服务器磁盘。

## Render 环境变量
继续保留：
- `LLM_API_KEY`
- `LLM_BASE_URL`，例如 `https://api.groq.com/openai/v1`
- `LLM_MODEL`（当前文字教学模型）
新增可选：
- `GROQ_VISION_MODEL`，默认 `qwen/qwen3.8-27b`

注意：视觉模型是否对账户开放、是否有免费额度，必须以 Groq 控制台和真实 API 调用结果为准。Groq 官方文档列出 `qwen/qwen3.8-27b` 支持图片输入，但公开价目表显示其按 Token 计费。代码不会默认选择该模型；用户需先确认额度/费用再设置。

## 当前限制
- 当前课程为原创教学草稿，尚未按各省选用教材逐章对齐，也没有接入完整高考真题库。
- 图片识别结果必须人工确认；几何图形、手写公式、模糊照片仍可能识别错误。
- 目前学习记录仍仅保存在本机浏览器。
- 本次本地测试使用模拟 Groq 上游，尚未拿用户的真实 API Key 调用真实模型。
- Render 线上部署不会因本地改文件自动更新，需用户部署新版本。

## 测试
`node test_mathmate.js`：32 项通过，0 项失败。
