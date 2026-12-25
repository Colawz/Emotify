const STORAGE_KEY = 'counselor_sessions'

function readAll() {
  try {
    const data = wx.getStorageSync(STORAGE_KEY)
    return data && typeof data === 'object' ? data : {}
  } catch (e) {
    console.error('[chatStorage] 读取本地会话失败:', e)
    return {}
  }
}

function writeAll(all) {
  try {
    wx.setStorageSync(STORAGE_KEY, all)
  } catch (e) {
    console.error('[chatStorage] 保存本地会话失败:', e)
  }
}

function createSessionId() {
  return `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
}

function getSessions(counselorId) {
  if (!counselorId) return []
  const all = readAll()
  const list = Array.isArray(all[counselorId]) ? all[counselorId] : []
  return list.slice().sort((a, b) => (b.lastUpdate || 0) - (a.lastUpdate || 0))
}

function getSession(counselorId, chatId) {
  if (!counselorId || !chatId) return null
  return getSessions(counselorId).find(item => item.id === chatId) || null
}

function saveSession(counselorId, session) {
  if (!counselorId || !session || !session.id) return []
  const all = readAll()
  const list = Array.isArray(all[counselorId]) ? all[counselorId].slice() : []
  const index = list.findIndex(item => item.id === session.id)
  const existing = index >= 0 ? list[index] : null

  const normalized = {
    ...(existing || {}),
    ...session,
    counselorId,
    createdAt: (existing && existing.createdAt) || session.createdAt || Date.now(),
    lastUpdate: session.lastUpdate || Date.now()
  }

  if (index >= 0) {
    list[index] = normalized
  } else {
    list.unshift(normalized)
  }

  list.sort((a, b) => (b.lastUpdate || 0) - (a.lastUpdate || 0))
  all[counselorId] = list
  writeAll(all)
  return list
}

function deleteSession(counselorId, chatId) {
  if (!counselorId || !chatId) return []
  const all = readAll()
  const list = Array.isArray(all[counselorId]) ? all[counselorId] : []
  const next = list.filter(item => item.id !== chatId)
  all[counselorId] = next
  writeAll(all)
  return next.sort((a, b) => (b.lastUpdate || 0) - (a.lastUpdate || 0))
}

function formatSessionTime(timestamp) {
  if (!timestamp) return ''
  const now = new Date()
  const date = new Date(timestamp)
  const diff = now.getTime() - date.getTime()

  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}分钟前`

  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')

  const isSameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate()

  if (isSameDay) return `今天 ${hh}:${mm}`

  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${month}-${day} ${hh}:${mm}`
}

function decorateSession(session) {
  const messages = Array.isArray(session.messages) ? session.messages : []
  const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null
  const preview = lastMsg && lastMsg.content
    ? String(lastMsg.content).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    : '暂无消息'
  return {
    ...session,
    messageCount: messages.length,
    preview: preview.length > 28 ? `${preview.slice(0, 28)}...` : preview,
    timeText: formatSessionTime(session.lastUpdate)
  }
}

module.exports = {
  createSessionId,
  getSessions,
  getSession,
  saveSession,
  deleteSession,
  formatSessionTime,
  decorateSession
}
