# AI 网页助手 Pro（AI-Web-Assistant）

一个悬浮球，把 AI 装进任意网页。油猴脚本（UserScript），适配手机 Via 浏览器与桌面 Chrome / Edge（Tampermonkey）。

## 官网 / 安装

- 官网（一键安装）：https://hxtx-hi.github.io/AI-Web-Assistant/
- 脚本原文：https://hxtx-hi.github.io/AI-Web-Assistant/ai-assistant.user.js
- 脚本查看器：https://hxtx-hi.github.io/AI-Web-Assistant/script-viewer.html

## 功能

- **全页面生效**：`@match http/https`，任意网页右下角出现可拖拽的液态玻璃菱形悬浮球
- **液态玻璃 UI**：白色半透明毛玻璃面板，手机全屏、桌面弹窗
- **思考可视化**：思考中 / 已思考，点击展开思考链，支持低 / 中 / 高思考深度
- **流式输出**：SSE 逐字渲染，失败自动回退打字机模拟
- **Markdown + 公式**：自研轻量渲染 + KaTeX 数学公式
- **工具调用折叠**：读网页 / 模拟点击 / 跳转 / Exa 搜索，合并为一行可展开
- **多会话 · 多厂商**：类 DeepSeek 多对话；11 家厂商预设，模型可添加或自动拉取
- **免费无密钥搜索**：Exa 官方 MCP 端点，另支持 API Key / DuckDuckGo 模式
- **跨页持久化**：配置、Key、会话、悬浮球位置全部本地保存

## 安装

1. 手机：Via 浏览器打开官网，点「立即安装脚本」→ 确定。
2. 桌面：先装 Tampermonkey，再点官网「立即安装脚本」→ 安装。
3. 打开任意网页，点右下角悬浮球 → 右上齿轮设置里填 baseURL 与 API Key → 保存即可对话。

## 隐私

所有配置与会话仅保存在本地脚本存储中，不上传第三方服务器。

## License

MIT
