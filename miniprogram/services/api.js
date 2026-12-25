const localConfig = require('../config/local')

function isLocalDirectEnabled() {
  return Boolean(localConfig && localConfig.useLocalDirect)
}

console.log('[ApiService] 当前模式:', isLocalDirectEnabled() ? '本地直连' : '云函数')

function wxRequest(options) {
  return new Promise((resolve, reject) => {
    wx.request({
      ...options,
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
          return
        }
        const apiError = res.data && res.data.error
        const message = apiError && apiError.message
          ? `${apiError.code ? apiError.code + ': ' : ''}${apiError.message}`
          : `Request failed with status code ${res.statusCode}`
        reject(new Error(message))
      },
      fail: (err) => {
        reject(new Error((err && err.errMsg) || '网络请求失败'))
      }
    })
  })
}

class ApiService {
  constructor() {
    // 默认通过云函数调用；若 miniprogram/config/local.js 中 useLocalDirect 为 true，
    // 则在开发者工具中直连外部 API（仅限本地调试）
  }

  // 聊天API
  async chat(messages, options = {}) {
    if (isLocalDirectEnabled()) {
      return this.chatDirect(messages, options)
    }

    try {
      console.log('准备调用聊天云函数，消息:', messages)

      const result = await wx.cloud.callFunction({
        name: 'callAI',
        data: {
          action: 'chat',
          messages: messages,
          system: options.system,
          model: options.model
        }
      })

      console.log('聊天云函数响应:', result)

      if (result.result && result.result.error) {
        throw new Error(result.result.message || '云函数返回错误')
      }

      return result.result
    } catch (error) {
      console.error('聊天云函数调用失败:', error)
      throw error
    }
  }

  // 聊天API - 开发者工具直连 DeepSeek 官方接口
  async chatDirect(messages, options = {}) {
    const apiKey = localConfig.DEEPSEEK_API_KEY
    const baseUrl = localConfig.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'
    const model = options.model || localConfig.DEEPSEEK_MODEL || 'deepseek-chat'

    if (!apiKey) {
      throw new Error('miniprogram/config/local.js 中未配置 DEEPSEEK_API_KEY')
    }

    const requestMessages = []
    if (options.system) {
      requestMessages.push({ role: 'system', content: options.system })
    }
    requestMessages.push(...messages)

    const requestData = {
      model: model,
      messages: requestMessages,
      stream: false
    }

    if (model !== 'deepseek-reasoner') {
      requestData.temperature = 0.7
    }

    console.log('[本地直连] 调用 DeepSeek 对话接口，模型:', model)

    const data = await wxRequest({
      url: `${baseUrl}/chat/completions`,
      method: 'POST',
      header: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      data: requestData,
      timeout: 60000
    })

    if (!data || !data.choices || !data.choices[0]) {
      throw new Error('AI接口返回数据格式错误')
    }

    return data
  }

  // 图像生成API
  async generateImage(prompt, options = {}) {
    if (isLocalDirectEnabled()) {
      return this.generateImageDirect(prompt, options)
    }

    try {
      console.log('准备调用图像生成云函数，prompt:', prompt)

      const result = await wx.cloud.callFunction({
        name: 'callAI',
        data: {
          action: 'generateImage',
          prompt: prompt,
          options: {
            size: options.size,
            watermark: options.watermark,
            referenceImage: options.referenceImage
          }
        }
      })

      console.log('图像生成云函数响应:', result)

      if (result.result && result.result.error) {
        throw new Error(result.result.message || '云函数返回错误')
      }

      return result.result
    } catch (error) {
      console.error('图像生成云函数调用失败:', error)
      return {
        success: false,
        error: error.message || '图像生成失败'
      }
    }
  }

  // 图像生成API - 开发者工具直连火山方舟 Seedream 接口
  async generateImageDirect(prompt, options = {}) {
    try {
      const apiKey = localConfig.ARK_IMAGE_API_KEY
      const baseUrl = localConfig.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com'
      const model = options.model || localConfig.ARK_IMAGE_MODEL || 'doubao-seedream-5-5-261028'

      if (!apiKey) {
        throw new Error('miniprogram/config/local.js 中未配置 ARK_IMAGE_API_KEY')
      }

      const requestData = {
        model: model,
        prompt: prompt,
        response_format: 'url',
        size: options.size || '2K',
        stream: false,
        watermark: options.watermark !== false
      }

      if (options.referenceImage) {
        requestData.image = options.referenceImage
      }

      console.log('[本地直连] 调用火山方舟生图接口，模型:', model)

      const data = await wxRequest({
        url: `${baseUrl}/api/v3/images/generations`,
        method: 'POST',
        header: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        data: requestData,
        timeout: 60000
      })

      if (data && data.data && data.data.length > 0 && data.data[0].url) {
        return {
          success: true,
          imageUrl: data.data[0].url,
          message: '图像生成成功'
        }
      }

      throw new Error('图像生成失败，未获取到图像URL')
    } catch (error) {
      console.error('[本地直连] 图像生成失败:', error)
      return {
        success: false,
        error: error.message || '图像生成失败'
      }
    }
  }
}

// 导出单例
module.exports = new ApiService()
