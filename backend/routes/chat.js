/**
 * AgriConnect Chat API
 * REST-based polling chat between farmers, workers, consumers & producers
 * Endpoints:
 *   GET  /api/chat/users           - Searchable user directory for starting chats
 *   GET  /api/chat/conversations   - List all chats for logged-in user
 *   GET  /api/chat/messages/:uid   - Thread with a specific user
 *   POST /api/chat/send            - Send a message
 *   GET  /api/chat/unread          - Unread count badge
 */

const express = require('express');
const router = express.Router();
const { verifyToken: protect } = require('../middleware/auth');
const { readData, writeData } = require('../database/store');

// ── helpers ──────────────────────────────────────────────────────────────────
function getMessages() {
  const data = readData();
  return data.messages || [];
}
function saveMessage(msg) {
  const data = readData();
  if (!data.messages) data.messages = [];
  data.messages.push(msg);
  writeData(data);
}
function markRead(meId, fromId) {
  const data = readData();
  if (!data.messages) return;
  let changed = false;
  data.messages = data.messages.map(m => {
    if (m.to === meId && m.from === fromId && !m.read) {
      changed = true;
      return { ...m, read: true };
    }
    return m;
  });
  if (changed) writeData(data);
}
function safeUser(u) {
  return {
    id: u._id || u.id,
    name: u.name,
    role: u.role,
    city: u?.address?.city || u?.location?.city || 'India',
  };
}

// ── GET /api/chat/users  ─ user directory ────────────────────────────────────
router.get('/users', protect, (req, res) => {
  try {
    const meId = req.user.id || req.user._id;
    const { q = '', role = 'all' } = req.query;
    const data = readData();
    let users = (data.users || [])
      .filter(u => (u._id || u.id) !== meId && u.isActive !== false)
      .map(safeUser);
    if (role !== 'all') users = users.filter(u => u.role === role);
    if (q) users = users.filter(u => u.name.toLowerCase().includes(q.toLowerCase()));
    res.json({ success: true, data: { users } });
  } catch (e) {
    res.status(500).json({ success: false, message: 'Error fetching users' });
  }
});

// ── GET /api/chat/conversations ──────────────────────────────────────────────
router.get('/conversations', protect, (req, res) => {
  try {
    const meId = req.user.id || req.user._id;
    const messages = getMessages();
    const data = readData();
    const users = data.users || [];

    const convMap = {};
    messages.forEach(m => {
      const partner = m.from === meId ? m.to : m.to === meId ? m.from : null;
      if (!partner) return;
      if (!convMap[partner] || new Date(m.createdAt) > new Date(convMap[partner].lastMsgAt)) {
        convMap[partner] = {
          userId: partner,
          lastMessage: m.text,
          lastMsgAt: m.createdAt,
          unread: convMap[partner]?.unread || 0,
        };
      }
      if (m.to === meId && !m.read) {
        convMap[partner] = { ...convMap[partner], unread: (convMap[partner]?.unread || 0) + 1 };
      }
    });

    const conversations = Object.values(convMap).map(c => {
      const u = users.find(u => (u._id || u.id) === c.userId);
      return {
        ...c,
        name: u ? u.name : 'Unknown',
        role: u ? u.role : 'user',
        city: u ? (u.address?.city || u.location?.city || '') : '',
      };
    }).sort((a, b) => new Date(b.lastMsgAt) - new Date(a.lastMsgAt));

    res.json({ success: true, data: { conversations, total: conversations.length } });
  } catch (e) {
    res.status(500).json({ success: false, message: 'Error fetching conversations' });
  }
});

// ── GET /api/chat/messages/:userId ──────────────────────────────────────────
router.get('/messages/:userId', protect, (req, res) => {
  try {
    const meId = req.user.id || req.user._id;
    const other = req.params.userId;

    // Mark messages from 'other' as read
    markRead(meId, other);

    const messages = getMessages();
    const thread = messages.filter(m =>
      (m.from === meId && m.to === other) || (m.from === other && m.to === meId)
    ).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    const data = readData();
    const otherUser = (data.users || []).find(u => (u._id || u.id) === other);

    res.json({
      success: true,
      data: {
        messages: thread,
        otherUser: otherUser ? safeUser(otherUser) : { id: other, name: 'User', role: 'user' },
      }
    });
  } catch (e) {
    res.status(500).json({ success: false, message: 'Error fetching messages' });
  }
});

// ── POST /api/chat/send ──────────────────────────────────────────────────────
router.post('/send', protect, (req, res) => {
  try {
    const meId = req.user.id || req.user._id;
    const { toUserId, text } = req.body;
    if (!toUserId || !text || !text.trim()) {
      return res.status(400).json({ success: false, message: 'toUserId and text are required' });
    }

    const data = readData();
    const recipient = (data.users || []).find(u => (u._id || u.id) === toUserId);
    if (!recipient) return res.status(404).json({ success: false, message: 'Recipient not found' });

    const msg = {
      _id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      from: meId,
      to: toUserId,
      text: text.trim(),
      read: false,
      createdAt: new Date().toISOString(),
    };

    saveMessage(msg);
    res.json({ success: true, data: { message: msg } });
  } catch (e) {
    res.status(500).json({ success: false, message: 'Error sending message' });
  }
});

// ── GET /api/chat/unread ─────────────────────────────────────────────────────
router.get('/unread', protect, (req, res) => {
  try {
    const meId = req.user.id || req.user._id;
    const count = getMessages().filter(m => m.to === meId && !m.read).length;
    res.json({ success: true, data: { count } });
  } catch (e) {
    res.status(500).json({ success: false, message: 'Error counting unread' });
  }
});

module.exports = router;
