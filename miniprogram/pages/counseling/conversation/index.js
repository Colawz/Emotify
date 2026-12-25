const chatStorage = require('../../../utils/chatStorage')

Page({
  /**
   * 页面的初始数据
   */
  data: {
    // 预设的咨询师/聊天伙伴列表（原创治愈IP家族）
    counselorList: [
      {
        id: 'dora',
        name: '小芒',
        avatar: '/assets/ip/xiaomang.jpg',
        description: '我是小芒，一只充满好奇心和正能量的小狐狸旅人，愿意倾听你的任何故事。'
      },
      {
        id: 'human_psychologist',
        name: '咨询师晨晨',
        avatar: '/assets/ip/chenchen.jpg',
        description: '温柔耐心的心理咨询师晨晨，端着一杯热茶，为你提供温暖与专业的支持。'
      },
      {
        id: 'boonie_bear_xionger',
        name: '糯糯熊',
        avatar: '/assets/ip/nuonuo.jpg',
        description: '抱着云朵抱枕的糯糯熊，虽然有点呆萌，但最会温柔地安慰你啦！'
      },
      {
        id: 'lazy_goat',
        name: '小暖',
        avatar: '/assets/ip/xiaonuan.jpg',
        description: '头顶小绿芽的奶油白云朵羊小暖，听你倾诉，我总是有时间的。'
      },
      {
        id: 'boonie_bear_xiongda',
        name: '阿木',
        avatar: '/assets/ip/amu.jpg',
        description: '作为森林里最靠谱的守护熊阿木，我沉着冷静，可以帮你理清思绪。'
      },
      
    ]
  },

  onShow() {
    this.refreshSessionCounts()
  },

  refreshSessionCounts() {
    const counselorList = this.data.counselorList.map(item => {
      const sessions = chatStorage.getSessions(item.id)
      return {
        ...item,
        sessionCount: sessions.length
      }
    })
    this.setData({ counselorList })
  },

  /**
   * 当用户点击一个咨询师卡片时触发
   */
  onCounselorTap(e) {
    const { counselor } = e.currentTarget.dataset;
    const { sessionCount, ...cleanCounselor } = counselor;
    const sessions = chatStorage.getSessions(cleanCounselor.id);
    const latestChatId = sessions.length > 0 ? sessions[0].id : '';
    const chatIdQuery = latestChatId ? `&chatId=${encodeURIComponent(latestChatId)}` : '';
    // 将选择的咨询师信息转换为JSON字符串，默认续聊最近一次会话
    wx.navigateTo({
      url: `/pages/counseling/conversation/chat/index?counselor=${encodeURIComponent(JSON.stringify(cleanCounselor))}${chatIdQuery}`
    });
  },

  /**
   * 当用户点击"创建我的专属咨询师"时触发
   */
  onCreateTap() {
    // wx.showToast({
    //   title: '功能开发中...',
    //   icon: 'none'
    // });
    // 后续可以跳转到创建页面
    wx.navigateTo({
      url: '/pages/counseling/conversation/create/index'
    });
  },

  /**
   * 跳转到我的心理画像页面
   */
  onProfileTap() {
    wx.navigateTo({
      url: '/pages/counseling/profile-analysis/index'
    });
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {

  }
});