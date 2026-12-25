// 复制本文件为 miniprogram/config/local.js（已加入 .gitignore，不会提交到 Git）
// 仅用于微信开发者工具本地调试（需勾选“不校验合法域名”）
// 正式发布前请将 useLocalDirect 设为 false，改回云函数调用

module.exports = {
  useLocalDirect: false,
  DEEPSEEK_API_KEY: 'your_deepseek_api_key_here',
  DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
  DEEPSEEK_MODEL: 'deepseek-chat',
  ARK_IMAGE_API_KEY: 'your_image_api_key_here',
  ARK_BASE_URL: 'https://ark.cn-beijing.volces.com',
  ARK_IMAGE_MODEL: 'doubao-seedream-5-5-261028'
}
