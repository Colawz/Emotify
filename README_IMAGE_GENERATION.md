# AI 模型调用说明

小程序通过 `miniprogram/services/api.js` 调用 `cloudfunctions/callAI`，由云函数访问火山方舟。密钥只配置在云端环境变量或本地 `.env`，不放入前端代码。

## 对话模型

- 接口：`https://ark.cn-beijing.volces.com/api/v3/responses`
- 默认模型：`deepseek-v4-1-flash-economy-261017`
- 联网搜索：`tools: [{ "type": "web_search", "max_keyword": 3 }]`
- 使用 `input` 传入消息；用户消息使用 `input_text`，助手历史消息使用 `output_text`。
- 目前使用 `stream: false`，适配现有 `wx.cloud.callFunction` 等待完整结果的调用方式。调用示例中的 `stream: true` 需要额外实现流式传输和前端增量展示。
- 云函数从 `output` 中提取所有 `message` 的 `output_text`，跳过推理和搜索调用项，并转换成页面使用的 `choices[0].message.content`。

## 图像模型

- 接口：`https://ark.cn-beijing.volces.com/api/v3/images/generations`
- 默认模型：`doubao-seedream-5-0-260128`
- 默认参数：`size: "2K"`、`response_format: "url"`、`stream: false`、`watermark: true`、`sequential_image_generation: "disabled"`。
- 支持参考图像：传入 `options.referenceImage`，云函数将其映射为接口的 `image` 字段。
- 成功时返回 `{ success: true, imageUrl, message }`，继续适配现有角色陪聊页面。

## 配置与部署

1. 本地开发时，将 `.env.example` 复制为 `.env` 并配置 `ARK_API_KEY`；需要独立生图密钥时配置 `ARK_IMAGE_API_KEY`，未配置时复用 `ARK_API_KEY`。
2. 在微信云开发控制台为 `callAI` 配置上述环境变量。项目根目录的 `.env` 不会自动上传到云端。
3. 重新上传并部署 `callAI`，选择“云端安装依赖”。
4. 确认云端函数超时配置为 90 秒，与 `cloudfunctions/callAI/config.json` 一致；外部对话与生图请求的超时均为 60 秒。
5. 在开发者工具中验证普通对话、需要联网的问题，以及角色陪聊中的配图功能。模型可用性和联网搜索权限以方舟账号实际开通情况为准。

接口格式参考：[火山方舟快速入门](https://console.volcengine.com/ark/region%3Acn-beijing/docs/quick-start)、[联网搜索](https://docs.volcengine.com/docs/ark/web-search?lang=zh)。
