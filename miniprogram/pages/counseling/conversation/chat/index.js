const app = getApp()
const apiService = require('../../../../services/api')
const chatStorage = require('../../../../utils/chatStorage')

Page({
  data: {
    userInfo: null,
    messages: [],
    inputValue: '',
    isLoading: false,
    scrollToMessage: '',
    currentChatId: '', // 当前对话ID
    currentChatTitle: '', // 当前对话标题
    counselor: {
      id: '1',
      name: 'AI咨询师',
      avatar: '/images/ai-avatar.png' // 默认头像
    },
    // 本地多会话相关
    sessions: [],
    showSessionDrawer: false,
    // 图像生成相关
    imageGenerationEnabled: false, // 图像生成开关
    isGeneratingImage: false, // 图像生成中状态
    latestImageUrl: '', // 最新生成的图片URL
    isSendDisabled: true, // 发送按钮禁用状态
  },

  onLoad(options) {
    this.getUserInfo()

    let counselor = this.data.counselor
    if (options.counselor) {
      try {
        counselor = JSON.parse(decodeURIComponent(options.counselor))
      } catch (e) {
        counselor = JSON.parse(options.counselor)
      }
      this.setData({ counselor })
    }

    const sessions = this.refreshSessions(counselor.id)

    // 优先加载指定的 chatId；否则自动续聊该角色最近一次会话
    const targetChatId = options.chatId
      ? decodeURIComponent(options.chatId)
      : (sessions.length > 0 ? sessions[0].id : '')

    if (targetChatId) {
      this.loadChat(targetChatId)
    } else {
      this.initMessages()
    }
  },

  onShow() {
    if (this.data.counselor && this.data.counselor.id) {
      this.refreshSessions(this.data.counselor.id)
    }
  },

  onNavigateBack() {
    wx.navigateBack();
  },

  // 获取用户信息
  getUserInfo() {
    const userInfo = wx.getStorageSync('userInfo')
    if (userInfo) {
      this.setData({ userInfo })
    }
  },

  // 刷新当前角色的本地会话列表
  refreshSessions(counselorId) {
    const id = counselorId || (this.data.counselor && this.data.counselor.id)
    const rawSessions = chatStorage.getSessions(id)
    const sessions = rawSessions.map(chatStorage.decorateSession)
    this.setData({ sessions })
    return sessions
  },

  // 初始化新对话
  initMessages() {
    this.setData({
      messages: [],
      currentChatId: '',
      currentChatTitle: '',
      latestImageUrl: '',
      scrollToMessage: ''
    })
  },

  // 从本地存储加载指定历史对话
  loadChat(chatId) {
    if (!chatId) {
      this.initMessages()
      return
    }

    const counselorId = this.data.counselor && this.data.counselor.id
    let chat = chatStorage.getSession(counselorId, chatId)

    // 兼容旧版 chats 存储
    if (!chat) {
      const legacyChats = wx.getStorageSync('chats') || {}
      chat = legacyChats[chatId] || null
    }

    if (chat && Array.isArray(chat.messages) && chat.messages.length > 0) {
      const messages = chat.messages.map(msg => ({
        ...msg,
        type: msg.type === 'assistant' ? 'counselor' : msg.type
      }))
      const lastMsg = messages[messages.length - 1]

      this.setData({
        messages,
        currentChatId: chatId,
        currentChatTitle: chat.title || '',
        latestImageUrl: chat.latestImageUrl || '',
        scrollToMessage: lastMsg ? `msg-${lastMsg.id}` : ''
      })
      return
    }

    this.initMessages()
  },

  // 立即同步保存当前对话到本地存储（不依赖云数据库）
  saveChat(options = {}) {
    const { messages, counselor, latestImageUrl } = this.data
    const counselorId = counselor && counselor.id
    if (!counselorId || !Array.isArray(messages) || messages.length === 0) {
      return ''
    }

    const chatId = this.data.currentChatId || chatStorage.createSessionId()
    const existing = chatStorage.getSession(counselorId, chatId)
    const firstUserMessage = messages.find(msg => msg.type === 'user')
    const fallbackTitle = firstUserMessage
      ? firstUserMessage.content.slice(0, 15) + (firstUserMessage.content.length > 15 ? '...' : '')
      : '新对话'
    const title = (existing && existing.title) || this.data.currentChatTitle || fallbackTitle
    const hasAiTitle = Boolean((existing && existing.hasAiTitle) || options.hasAiTitle)

    chatStorage.saveSession(counselorId, {
      id: chatId,
      counselorId,
      title,
      hasAiTitle,
      messages,
      latestImageUrl: latestImageUrl || (existing && existing.latestImageUrl) || '',
      lastUpdate: Date.now()
    })

    this.setData({
      currentChatId: chatId,
      currentChatTitle: title
    })
    this.refreshSessions(counselorId)

    // 新会话达到2条消息后，在后台异步生成一次简洁标题，不阻塞本地保存
    if (!hasAiTitle && messages.length >= 2 && options.generateTitle !== false) {
      this.updateChatTitleAsync(counselorId, chatId, messages)
    }

    return chatId
  },

  // 异步更新会话标题
  async updateChatTitleAsync(counselorId, chatId, messages) {
    try {
      const aiTitle = await this.generateChatTitle(messages)
      if (!aiTitle) return
      const existing = chatStorage.getSession(counselorId, chatId)
      if (!existing) return
      chatStorage.saveSession(counselorId, {
        ...existing,
        title: aiTitle,
        hasAiTitle: true,
        lastUpdate: existing.lastUpdate
      })
      if (this.data.currentChatId === chatId) {
        this.setData({ currentChatTitle: aiTitle })
      }
      this.refreshSessions(counselorId)
    } catch (e) {
      console.warn('异步更新会话标题失败:', e)
    }
  },

  // 打开/关闭会话列表抽屉
  onOpenSessions() {
    this.refreshSessions(this.data.counselor && this.data.counselor.id)
    this.setData({ showSessionDrawer: true })
  },

  onCloseSessions() {
    this.setData({ showSessionDrawer: false })
  },

  // 阻止抽屉内部点击冒泡关闭
  noop() {},

  // 切换会话
  onSelectSession(e) {
    const { id } = e.currentTarget.dataset
    if (!id) return
    if (id === this.data.currentChatId) {
      this.setData({ showSessionDrawer: false })
      return
    }
    this.setData({ showSessionDrawer: false })
    this.loadChat(id)
  },

  // 新建会话（保留当前旧会话在列表中）
  onNewSession() {
    if (this.data.messages.length > 0) {
      this.saveChat({ generateTitle: false })
    }
    this.initMessages()
    this.setData({ showSessionDrawer: false })
    wx.showToast({
      title: '已新建会话',
      icon: 'success',
      duration: 1200
    })
  },

  // 删除会话
  onDeleteSession(e) {
    const { id } = e.currentTarget.dataset
    const counselorId = this.data.counselor && this.data.counselor.id
    if (!id || !counselorId) return

    wx.showModal({
      title: '删除会话',
      content: '确定删除这条聊天会话吗？删除后无法恢复。',
      confirmColor: '#e53935',
      success: (res) => {
        if (!res.confirm) return
        const remaining = chatStorage.deleteSession(counselorId, id)
        this.refreshSessions(counselorId)
        if (this.data.currentChatId === id) {
          if (remaining.length > 0) {
            this.loadChat(remaining[0].id)
          } else {
            this.initMessages()
          }
        }
        wx.showToast({
          title: '已删除',
          icon: 'success',
          duration: 1200
        })
      }
    })
  },

  // 生成对话标题
  async generateChatTitle(messages) {
    try {
      // 如果消息少于2条，使用简单规则
      if (messages.length < 2) {
        const firstUserMessage = messages.find(msg => msg.type === 'user')
        if (firstUserMessage) {
          return firstUserMessage.content.slice(0, 20) + (firstUserMessage.content.length > 20 ? '...' : '')
        }
        return '新对话'
      }
      
      // 使用AI生成标题
      const conversationSummary = messages.slice(0, 4).map(msg => 
        `${msg.type === 'user' ? '用户' : 'AI'}: ${msg.content.slice(0, 100)}`
      ).join('\n')
      
      const titlePrompt = `请为以下对话生成一个简洁的标题（不超过15个字）：\n\n${conversationSummary}\n\n要求：\n1. 标题要概括对话的主要内容\n2. 不超过15个字\n3. 不要包含标点符号\n4. 直接返回标题，不要其他内容`
      
      const result = await apiService.chat([{
        role: 'user',
        content: titlePrompt
      }])
      
      if (result && result.choices && result.choices[0] && result.choices[0].message) {
        const aiTitle = result.choices[0].message.content.trim()
        return aiTitle.slice(0, 15)
      }
    } catch (error) {
      console.error('AI生成标题失败:', error)
    }
    
    const firstUserMessage = messages.find(msg => msg.type === 'user')
    if (firstUserMessage) {
      return firstUserMessage.content.slice(0, 15) + (firstUserMessage.content.length > 15 ? '...' : '')
    }
    return '新对话'
  },

  // 新建对话（底部按钮）
  onNewChat() {
    this.onNewSession()
  },

  // 切换图像生成开关
  onToggleImageGeneration() {
    const enabled = !this.data.imageGenerationEnabled
    this.setData({
      imageGenerationEnabled: enabled
    })
    
    wx.showToast({
      title: enabled ? '图像生成已开启' : '图像生成已关闭',
      icon: 'success',
      duration: 1500
    })
  },

  // 开启新会话（原「重聊」按钮，保留旧会话记录）
  onRestartTap() {
    this.onNewSession()
  },

  // 生成与对话相关的图像
  async generateContextualImage(userMessage, aiResponse) {
    if (!this.data.imageGenerationEnabled) {
      return
    }
    
    try {
      this.setData({ isGeneratingImage: true })
      
      // 构建图像生成提示词
      const imagePrompt = await this.buildImagePrompt(userMessage, aiResponse)
      console.log('图像生成提示词:', imagePrompt)
      
      // 根据当前咨询师ID读取对应的本地原创IP参考图并转为 Base64（无需云存储或CDN）
      const counselorStyle = this.getCounselorImageStyle(this.data.counselor.id)
      const referenceImageData = this.getLocalReferenceImageData(counselorStyle.referenceImage)
      const generateResult = await apiService.generateImage(imagePrompt, {
        size: '2K',
        watermark: true,
        referenceImage: referenceImageData
      })
      
      if (generateResult.success && generateResult.imageUrl) {
        console.log('图像生成完成:', generateResult.imageUrl)
        this.setData({ 
          latestImageUrl: generateResult.imageUrl,
          isGeneratingImage: false 
        })
        this.saveChat({ generateTitle: false })
        wx.showToast({
          title: '图像生成成功',
          icon: 'success'
        })
      } else {
        console.error('图像生成失败:', generateResult.error)
        this.setData({ isGeneratingImage: false })
        wx.showToast({
          title: generateResult.error || '图像生成失败',
          icon: 'none'
        })
      }
    } catch (error) {
      console.error('图像生成失败:', error)
      this.setData({ isGeneratingImage: false })
      
      wx.showToast({
        title: '图像生成失败',
        icon: 'error',
        duration: 2000
      })
    }
  },

  // 读取小程序包内本地图片并转为 Base64 Data URL（用于参考图直传）
  getLocalReferenceImageData(imagePath) {
    try {
      const fs = wx.getFileSystemManager()
      const cleanPath = imagePath.replace(/^\//, '')
      let base64 = ''
      try {
        base64 = fs.readFileSync(imagePath, 'base64')
      } catch (e) {
        base64 = fs.readFileSync(cleanPath, 'base64')
      }
      if (!base64) return null
      const ext = cleanPath.toLowerCase().endsWith('.png') ? 'png' : 'jpeg'
      console.log('已加载本地原创IP参考图:', cleanPath, '长度:', base64.length)
      return `data:image/${ext};base64,${base64}`
    } catch (e) {
      console.warn('读取本地参考图失败，将不传入参考图:', e)
      return null
    }
  },

  // 简单的URL清洗，去除尾部逗号/空白
  sanitizeUrl(url) {
    return (url || '').trim().replace(/[，,]\s*$/, '')
  },

  // 云开发初始化与临时URL获取封装
  async ensureCloudInit() {
    if (!wx.cloud) return
    try {
      await wx.cloud.init({
        env: 'cloud1-1gjz5ckoe28a6c4a',
        traceUser: true
      })
    } catch (e) {
      // 可能已初始化，忽略即可
    }
  },

  async getTempFileUrl(fileId) {
    try {
      const res = await wx.cloud.getTempFileURL({ fileList: [fileId] })
      const item = res && res.fileList && res.fileList[0]
      return item && item.tempFileURL ? item.tempFileURL : null
    } catch (e) {
      console.warn('wx.cloud.getTempFileURL 调用失败:', e)
      return null
    }
  },

  // 获取咨询师专属原创治愈系IP风格与本地参考图配置
  getCounselorImageStyle(counselorId) {
    const styleConfigs = {
      'dora': {
        characterName: '小芒',
        referenceImage: '/assets/ip/xiaomang.jpg',
        characterDescription: '原创角色「小芒」，暖橙色毛茸茸小狐狸旅人，戴湖绿色带小绿叶的探险帽，系米白小围巾，背带小铜指南针挂件的明黄色斜挎包，圆圆黑豆眼，微笑挥手',
        baseStyle: '充满活力的自然旅行绘本风格',
        colorPalette: '明亮的橙色、暖黄色、湖绿色、翠绿色',
        atmosphere: '阳光明媚、积极向上、充满好奇',
        scene: '绿意盎然的林间小径、开阔山谷、自然风光',
        emotion: '友善、好奇、积极、充满正能量',
        artStyle: '明亮欢快的原创水彩绘本插画风格'
      },
      'lazy_goat': {
        characterName: '小暖',
        referenceImage: '/assets/ip/xiaonuan.jpg',
        characterDescription: '原创角色「小暖」，奶油白毛茸茸圆滚滚的小云朵羊精灵，头顶嫩绿小芽，系淡紫色针织围巾，背暖黄色小斜挎包，温柔微笑',
        baseStyle: '温馨慵懒的田园绘本风格',
        colorPalette: '柔和的淡紫色、淡绿色、米白色、暖黄色',
        atmosphere: '宁静舒适、温馨惬意、放松自在',
        scene: '阳光草原、木屋窗台、午后微风与花朵',
        emotion: '温和、放松、治愈、安心',
        artStyle: '温馨治愈的水彩绘本风格'
      },
      'human_psychologist': {
        characterName: '晨晨',
        referenceImage: '/assets/ip/chenchen.jpg',
        characterDescription: '原创角色「晨晨」，温柔亲切的年轻心理咨询师，暖棕色微卷短发，戴圆框细边眼镜，穿柔和鼠尾草绿针织开衫和米白高领毛衣，双手捧着浅黄色热茶杯，微笑治愈',
        baseStyle: '温暖专业的治愈插画风格',
        colorPalette: '柔和的鼠尾草绿、米白色、暖黄色、浅棕色',
        atmosphere: '宁静可靠、治愈、被理解',
        scene: '洒满阳光的木质书房、绿植窗边、一杯热茶',
        emotion: '共情、支持、安慰、理性',
        artStyle: '温柔克制的轻水彩插画风格'
      },
      'boonie_bear_xiongda': {
        characterName: '阿木',
        referenceImage: '/assets/ip/amu.jpg',
        characterDescription: '原创角色「阿木」，沉稳可靠的可可棕色大熊，米白色口鼻和掌心，系墨绿色与米白色格纹针织围巾，围巾上别着木质树叶徽章，温柔踏实的眼神和微笑',
        baseStyle: '憨厚可爱的森林绘本风格',
        colorPalette: '可可棕色、墨绿色、米白色、暖黄色',
        atmosphere: '沉着冷静、可靠稳重、自然和谐',
        scene: '温馨森林木屋、秋日林地、温暖壁炉边',
        emotion: '沉稳、可靠、守护、温暖',
        artStyle: '温柔的森林系水彩绘本风格'
      },
      'boonie_bear_xionger': {
        characterName: '糯糯熊',
        referenceImage: '/assets/ip/nuonuo.jpg',
        characterDescription: '原创角色「糯糯熊」，圆滚滚软乎乎的蜂蜜米色小熊，毛茸茸圆耳朵，米白肚皮，系珊瑚粉色针织小领结，怀抱浅黄色云朵形状小抱枕，憨厚甜美微笑',
        baseStyle: '温暖可爱的田园绘本风格',
        colorPalette: '蜂蜜米色、珊瑚粉色、浅黄色、暖白色',
        atmosphere: '温暖可爱、朴实治愈、充满善意',
        scene: '阳光花园、温馨木屋门口、开满小花的草地',
        emotion: '憨厚、可爱、温暖、安慰',
        artStyle: '温暖可爱的原创水彩绘本风格'
      }
    }
    
    return styleConfigs[counselorId] || styleConfigs['lazy_goat']
  },

  // 构建图像生成提示词
  async buildImagePrompt(userMessage, aiResponse) {
    try {
      // 获取当前咨询师的原创风格配置
      const counselorStyle = this.getCounselorImageStyle(this.data.counselor.id)
      
      // 使用AI来生成更好的原创图像提示词
      const promptGenerationMessage = `请根据以下对话内容和原创IP「${counselorStyle.characterName}」的风格特色，生成一个适合用于AI图像生成的提示词。

原创IP与风格信息：
- 主体形象：${counselorStyle.characterDescription}
- 基础风格：${counselorStyle.baseStyle}
- 色彩搭配：${counselorStyle.colorPalette}
- 氛围营造：${counselorStyle.atmosphere}
- 场景设定：${counselorStyle.scene}
- 情感表达：${counselorStyle.emotion}
- 艺术风格：${counselorStyle.artStyle}

对话内容：
用户消息：${userMessage}
AI回复：${aiResponse}

要求：
1. 提示词开头必须是"参考提供的人物形象，"
2. 主角是上述原创角色「${counselorStyle.characterName}」，保持其外观特征
3. 严禁出现任何现有动画片、漫画、电影或知名IP角色名称
4. 结合对话内容的情感主题与上述色彩、氛围和场景特色，设计「${counselorStyle.characterName}」的动作和表情
5. 提示词长度控制在120字以内
6. 直接返回提示词，不要其他解释

请生成图像提示词：`

      const response = await apiService.chat([
        {
          role: 'user',
          content: promptGenerationMessage
        }
      ])

      if (response && response.choices && response.choices[0]) {
        const generatedPrompt = response.choices[0].message.content.trim()
        return generatedPrompt.startsWith('参考提供的人物形象')
          ? generatedPrompt
          : `参考提供的人物形象，${generatedPrompt}`
      } else {
        return `参考提供的人物形象，${counselorStyle.characterDescription}，${counselorStyle.artStyle}，${counselorStyle.scene}，${counselorStyle.colorPalette}，${counselorStyle.atmosphere}，体现${userMessage.substring(0, 20)}的主题`
      }
    } catch (error) {
      console.error('构建图像提示词失败:', error)
      const counselorStyle = this.getCounselorImageStyle(this.data.counselor.id)
      return `参考提供的人物形象，${counselorStyle.characterDescription}，${counselorStyle.artStyle}，${counselorStyle.atmosphere}，体现情感支持的主题`
    }
  },

  // 图片预览
  previewImage(e) {
    const src = this.data.latestImageUrl || e.currentTarget.dataset.src
    if (src) {
      wx.previewImage({
        urls: [src],
        current: src
      })
    }
  },



  // 输入框内容变化
  onInput(e) {
    const v = e.detail.value || ''
    this.setData({
      inputValue: v,
      isSendDisabled: !v.trim()
    })
  },

  // 发送消息
  async onSend() {
    const { inputValue, messages } = this.data
    if (!inputValue.trim()) return

    console.log('开始处理用户消息:', inputValue)

    // 添加用户消息
    const userMessage = {
      id: Date.now().toString(),
      type: 'user',
      content: inputValue,
      avatar: '/images/user-avatar.png'
    }
    this.setData({
      messages: [...messages, userMessage],
      inputValue: '',
      isSendDisabled: true,
      scrollToMessage: `msg-${userMessage.id}`
    })
    // 用户消息先落盘，防止中途退出丢失
    this.saveChat({ generateTitle: false })

    // 显示加载状态
    this.setData({ isLoading: true })

    try {
      // 调用AI接口
      const response = await this.callAI(inputValue)
      
      // 处理AI回复
      await this.handleAIResponse(response, inputValue)
      
      // 立即保存AI回复到本地
      this.saveChat()
    } catch (error) {
      console.error('API调用失败：', error)
      wx.showToast({
        title: '抱歉，我遇到了一些问题',
        icon: 'error'
      })
    } finally {
      this.setData({ isLoading: false })
    }
  },

  // 调用AI接口
  async callAI(input) {
    const { messages, counselor } = this.data;
    const systemPrompt = `你现在扮演的角色是 “${counselor.name}”。\n你的角色设定是：“${counselor.description}”。\n请你严格按照这个角色设定进行对话，以相应的语气和风格回复用户。你的核心任务是倾听并为用户提供心理上的支持。`;
    const apiMessages = [
      {
        role: 'system',
        content: systemPrompt
      },
      ...messages.map(msg => ({
        role: msg.type === 'user' ? 'user' : 'assistant',
        content: msg.content
      }))
    ]

    try {
      console.log('开始调用API...')
      
      // 使用API服务调用聊天接口
      const result = await apiService.chat(apiMessages)
      
      console.log('API调用结果:', result)

      if (result.error) {
        throw new Error(`API错误: ${result.error.message || result.error}`)
      }

      if (!result.choices || !result.choices[0] || !result.choices[0].message) {
        throw new Error('API返回数据格式错误')
      }

      const aiResponse = result.choices[0].message.content
      
      // 处理markdown格式
      const formattedResponse = this.formatMarkdown(aiResponse)
      
      return {
        content: formattedResponse,
        recommendations: []
      }
    } catch (error) {
      console.error('API调用错误详情:', error)
      throw new Error(`API调用失败: ${error.message || '未知错误'}`)
    }
  },

  // 格式化markdown文本
  formatMarkdown(text) {
    if (!text) return ''

    // 处理加粗
    text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    
    // 处理列表
    text = text.replace(/^- (.*?)$/gm, '• $1')
    
    // 处理引用
    text = text.replace(/^> (.*?)$/gm, '📌 $1')
    
    // 处理换行
    text = text.replace(/\n/g, '<br>')
    
    return text
  },

  // 滚动到顶部
  onScrollToUpper() {
    // TODO: 加载历史消息
    console.log('加载历史消息')
  },

  // 处理AI回复
  async handleAIResponse(response, input) {
    // 添加AI回复到消息列表
    const aiMessage = {
      id: (Date.now() + 1).toString(),
      type: 'counselor',
      content: response.content,
      avatar: this.data.counselor.avatar || '/images/ai-avatar.png'
    }

    this.setData({
      messages: [...this.data.messages, aiMessage],
      scrollToMessage: `msg-${aiMessage.id}`
    })
    
    // 如果启用了图像生成，生成相关图像
    if (this.data.imageGenerationEnabled) {
      this.generateContextualImage(input, response.content)
    }
  }
})