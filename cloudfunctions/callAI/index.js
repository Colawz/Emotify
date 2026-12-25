const cloud = require('wx-server-sdk')
const axios = require('axios')
const path = require('path')
const fs = require('fs')

// 尝试加载 .env（本地开发从项目根目录读，云端从云函数同级目录读）
const localEnvPath = path.resolve(__dirname, '../../.env')
const cloudEnvPath = path.resolve(__dirname, '.env')
if (fs.existsSync(localEnvPath)) {
  require('dotenv').config({ path: localEnvPath })
} else if (fs.existsSync(cloudEnvPath)) {
  require('dotenv').config({ path: cloudEnvPath })
}

// 初始化云开发环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

// 从环境变量读取配置（优先使用云开发控制台配置的环境变量，本地开发回退到 .env）
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY
const DEEPSEEK_BASE_URL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat'
const ARK_IMAGE_API_KEY = process.env.ARK_IMAGE_API_KEY || process.env.ARK_API_KEY
const ARK_BASE_URL = process.env.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com'

// 云函数入口函数
exports.main = async (event, context) => {
  console.log('云函数开始执行，参数：', event);

  const { action = 'chat' } = event;

  try {
    if (action === 'chat') {
      return await handleChat(event);
    } else if (action === 'generateImage') {
      return await handleGenerateImage(event);
    } else {
      throw new Error(`不支持的操作: ${action}`);
    }
  } catch (error) {
    console.error('云函数执行错误：', error);
    const apiError = error.response && error.response.data && error.response.data.error;
    const errorMessage = apiError && apiError.message
      ? `${apiError.code ? apiError.code + ': ' : ''}${apiError.message}`
      : error.message;
    return {
      error: true,
      message: errorMessage,
      details: error.response ? {
        status: error.response.status,
        data: error.response.data
      } : null
    };
  }
};

// 处理对话请求（DeepSeek 官方 OpenAI 兼容接口）
async function handleChat(event) {
  const { messages, system, model } = event;

  if (!messages || !Array.isArray(messages)) {
    throw new Error('messages参数无效');
  }

  if (!DEEPSEEK_API_KEY) {
    throw new Error('DEEPSEEK_API_KEY 未配置，请在云开发控制台或 .env 中设置');
  }

  const modelToUse = model || DEEPSEEK_MODEL;

  const requestMessages = [];
  if (system) {
    requestMessages.push({ role: 'system', content: system });
  }
  requestMessages.push(...messages);

  const requestData = {
    model: modelToUse,
    messages: requestMessages,
    stream: false
  };

  if (modelToUse !== 'deepseek-reasoner') {
    requestData.temperature = 0.7;
  }

  console.log('准备调用 DeepSeek 对话接口，模型：', modelToUse);

  const response = await axios({
    method: 'POST',
    url: `${DEEPSEEK_BASE_URL}/chat/completions`,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
    },
    data: requestData,
    timeout: 60000
  });

  console.log('DeepSeek 对话接口调用成功，响应：', response.data);

  if (!response.data || !response.data.choices || !response.data.choices[0]) {
    throw new Error('AI接口返回数据格式错误');
  }

  return response.data;
}

// 处理图像生成请求
async function handleGenerateImage(event) {
  const { prompt, options = {} } = event;

  if (!prompt) {
    throw new Error('prompt参数无效');
  }

  if (!ARK_IMAGE_API_KEY) {
    throw new Error('ARK_IMAGE_API_KEY 未配置，请在云开发控制台或 .env 中设置');
  }

  const requestData = {
    model: options.model || process.env.ARK_IMAGE_MODEL || 'doubao-seedream-5-5-261028',
    prompt: prompt,
    response_format: 'url',
    size: options.size || '2K',
    stream: false,
    watermark: options.watermark !== false
  };

  if (options.sequential_image_generation) {
    requestData.sequential_image_generation = options.sequential_image_generation;
  }

  if (options.output_format) {
    requestData.output_format = options.output_format;
  }

  if (options.background) {
    requestData.background = options.background;
  }

  if (options.referenceImage) {
    requestData.image = options.referenceImage;
  }

  console.log('准备调用图像生成接口...');

  const response = await axios({
    method: 'POST',
    url: `${ARK_BASE_URL}/api/v3/images/generations`,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${ARK_IMAGE_API_KEY}`
    },
    data: requestData,
    timeout: 60000
  });

  console.log('图像生成接口调用成功，响应：', response.data);

  if (response.data && response.data.data && response.data.data.length > 0 && response.data.data[0].url) {
    return {
      success: true,
      imageUrl: response.data.data[0].url,
      message: '图像生成成功'
    };
  }

  throw new Error('图像生成失败，未获取到图像URL');
}
