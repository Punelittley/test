const express = require('express');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');
const http = require('http');
const app = express();
const server = http.createServer(app);

let io;
try {
  const { Server } = require('socket.io');
  io = new Server(server, { cors: { origin: '*' } });
} catch(e) {
  console.warn('socket.io не установлен. Выполните: npm install socket.io');
}

app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// --- DATABASE ---
const db = new Database('siaodqq.db');
db.pragma('journal_mode = DELETE');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    tagline TEXT DEFAULT '',
    bio TEXT DEFAULT '',
    avatar TEXT DEFAULT '',
    banner TEXT DEFAULT '',
    is_admin INTEGER DEFAULT 0,
    token TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT DEFAULT '',
    type TEXT DEFAULT 'private',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    PRIMARY KEY (conversation_id, user_id),
    FOREIGN KEY (conversation_id) REFERENCES conversations(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    type TEXT DEFAULT 'text',
    file_url TEXT DEFAULT '',
    file_name TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id),
    FOREIGN KEY (sender_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (author_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS friend_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_user_id INTEGER NOT NULL,
    to_user_id INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (from_user_id) REFERENCES users(id),
    FOREIGN KEY (to_user_id) REFERENCES users(id),
    UNIQUE(from_user_id, to_user_id)
  );

  CREATE TABLE IF NOT EXISTS blocked_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    blocked_user_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (blocked_user_id) REFERENCES users(id),
    UNIQUE(user_id, blocked_user_id)
  );

  CREATE TABLE IF NOT EXISTS tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    genre TEXT DEFAULT '',
    cover_url TEXT DEFAULT '',
    audio_url TEXT DEFAULT '',
    duration TEXT DEFAULT '3:30',
    uploader_id INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (uploader_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    avatar TEXT DEFAULT '',
    owner_id INTEGER NOT NULL,
    is_public INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS channel_members (
    channel_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role TEXT DEFAULT 'member',
    joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (channel_id, user_id),
    FOREIGN KEY (channel_id) REFERENCES channels(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS channel_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id INTEGER NOT NULL,
    author_id INTEGER NOT NULL,
    text TEXT DEFAULT '',
    file_url TEXT DEFAULT '',
    file_type TEXT DEFAULT 'text',
    file_name TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (channel_id) REFERENCES channels(id),
    FOREIGN KEY (author_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS post_likes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(post_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS post_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// Добавляем колонки если их нет
try { db.exec('ALTER TABLE users ADD COLUMN banner TEXT DEFAULT ""'); } catch(e) {}
try { db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0'); } catch(e) {}
try { db.exec('ALTER TABLE messages ADD COLUMN type TEXT DEFAULT "text"'); } catch(e) {}
try { db.exec('ALTER TABLE messages ADD COLUMN file_url TEXT DEFAULT ""'); } catch(e) {}
try { db.exec('ALTER TABLE messages ADD COLUMN file_name TEXT DEFAULT ""'); } catch(e) {}

// Первый зарегистрированный пользователь — админ
function ensureFirstAdmin() {
  const first = db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 1').get();
  if (first) {
    db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(first.id);
  }
}
ensureFirstAdmin();

function hashPassword(pw) { return crypto.createHash('sha256').update(pw).digest('hex'); }
function generateToken() { return crypto.randomBytes(32).toString('hex'); }

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Нет токена' });
  const user = db.prepare('SELECT id, name, username, email, tagline, bio, avatar, banner, is_admin FROM users WHERE token = ?').get(token);
  if (!user) return res.status(401).json({ error: 'Невалидный токен' });
  req.user = user;
  next();
}

function adminMiddleware(req, res, next) {
  if (!req.user.is_admin) return res.status(403).json({ error: 'Нет прав администратора' });
  next();
}

function getUserByToken(token) {
  if (!token) return null;
  return db.prepare('SELECT id, name, username, email, tagline, bio, avatar, banner, is_admin FROM users WHERE token = ?').get(token);
}

// --- API ---

app.post('/api/register', (req, res) => {
  const { name, username, email, password } = req.body;
  if (!name || !username || !email || !password) return res.status(400).json({ error: 'Все поля обязательны' });
  try {
    const token = generateToken();
    const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get().cnt;
    const isAdmin = userCount === 0 ? 1 : 0;
    db.prepare('INSERT INTO users (name, username, email, password_hash, token, is_admin) VALUES (?, ?, ?, ?, ?, ?)').run(name, username, email, hashPassword(password), token, isAdmin);
    const user = db.prepare('SELECT id, name, username, email, tagline, bio, avatar, banner, is_admin FROM users WHERE token = ?').get(token);
    res.json({ token, user });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Email или username уже заняты' });
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND password_hash = ?').get(email, hashPassword(password));
  if (!user) return res.status(401).json({ error: 'Неверный email или пароль' });
  const token = generateToken();
  db.prepare('UPDATE users SET token = ? WHERE id = ?').run(token, user.id);
  res.json({ token, user: { id: user.id, name: user.name, username: user.username, email: user.email, tagline: user.tagline, bio: user.bio, avatar: user.avatar, banner: user.banner, is_admin: user.is_admin } });
});

app.get('/api/me', authMiddleware, (req, res) => { res.json({ user: req.user }); });

app.put('/api/profile', authMiddleware, (req, res) => {
  const { name, username, tagline, bio, banner, avatar } = req.body;
  const user = req.user;
  try {
    db.prepare('UPDATE users SET name = ?, username = ?, tagline = ?, bio = ?, banner = ?, avatar = ? WHERE id = ?')
      .run(name || user.name, username || user.username, tagline ?? user.tagline, bio ?? user.bio, banner ?? user.banner, avatar ?? user.avatar, user.id);
    const updated = db.prepare('SELECT id, name, username, email, tagline, bio, avatar, banner, is_admin FROM users WHERE id = ?').get(user.id);
    res.json({ user: updated });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Username уже занят' });
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/profile', authMiddleware, (req, res) => {
  try {
    db.prepare('DELETE FROM friend_requests WHERE from_user_id = ? OR to_user_id = ?').run(req.user.id, req.user.id);
    db.prepare('DELETE FROM blocked_users WHERE user_id = ? OR blocked_user_id = ?').run(req.user.id, req.user.id);
    db.prepare('DELETE FROM messages WHERE sender_id = ?').run(req.user.id);
    db.prepare('DELETE FROM conversation_members WHERE user_id = ?').run(req.user.id);
    db.prepare('DELETE FROM post_comments WHERE user_id = ?').run(req.user.id);
    db.prepare('DELETE FROM post_likes WHERE user_id = ?').run(req.user.id);
    db.prepare('DELETE FROM posts WHERE author_id = ?').run(req.user.id);
    db.prepare('DELETE FROM tracks WHERE uploader_id = ?').run(req.user.id);
    db.prepare('DELETE FROM channel_members WHERE user_id = ?').run(req.user.id);
    db.prepare('DELETE FROM channel_posts WHERE author_id = ?').run(req.user.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/logout', authMiddleware, (req, res) => {
  db.prepare('UPDATE users SET token = NULL WHERE id = ?').run(req.user.id);
  res.json({ ok: true });
});

app.get('/api/users', (req, res) => {
  const users = db.prepare('SELECT id, name, username, tagline, bio, avatar, banner, created_at FROM users').all();
  res.json({ users });
});

app.get('/api/users/:username', (req, res) => {
  const user = db.prepare('SELECT id, name, username, email, tagline, bio, avatar, banner, created_at FROM users WHERE username = ?').get(req.params.username);
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  res.json({ user });
});

// --- POSTS API ---
app.get('/api/posts', (req, res) => {
  const { userId } = req.query;
  let posts;
  if (userId) {
    posts = db.prepare('SELECT p.*, u.name as author_name, u.username as author_username, u.avatar as author_avatar FROM posts p JOIN users u ON u.id = p.author_id WHERE p.author_id = ? ORDER BY p.created_at DESC').all(parseInt(userId));
  } else {
    posts = db.prepare('SELECT p.*, u.name as author_name, u.username as author_username, u.avatar as author_avatar FROM posts p JOIN users u ON u.id = p.author_id ORDER BY p.created_at DESC LIMIT 50').all();
  }
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const me = getUserByToken(token);
  posts.forEach(p => {
    p.likes_count = db.prepare('SELECT COUNT(*) as cnt FROM post_likes WHERE post_id = ?').get(p.id).cnt;
    p.comments_count = db.prepare('SELECT COUNT(*) as cnt FROM post_comments WHERE post_id = ?').get(p.id).cnt;
    p.is_liked = me ? !!db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(p.id, me.id) : false;
    p.comments = db.prepare('SELECT pc.*, u.name as user_name, u.username as user_username, u.avatar as user_avatar FROM post_comments pc JOIN users u ON u.id = pc.user_id WHERE pc.post_id = ? ORDER BY pc.created_at ASC LIMIT 20').all(p.id);
  });
  res.json({ posts });
});

app.post('/api/posts', authMiddleware, (req, res) => {
  const { text } = req.body;
  if (!text || !text.trim()) return res.status(400).json({ error: 'Пустой пост' });
  const result = db.prepare('INSERT INTO posts (author_id, text) VALUES (?, ?)').run(req.user.id, text.trim());
  res.json({ post: { id: result.lastInsertRowid, author_id: req.user.id, author_name: req.user.name, author_username: req.user.username, author_avatar: req.user.avatar, text: text.trim(), created_at: new Date().toISOString(), likes_count: 0, comments_count: 0, is_liked: false, comments: [] } });
});

// --- LIKES API ---
app.post('/api/posts/:id/like', authMiddleware, (req, res) => {
  const postId = parseInt(req.params.id);
  const existing = db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, req.user.id);
  if (existing) {
    db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(postId, req.user.id);
    const count = db.prepare('SELECT COUNT(*) as cnt FROM post_likes WHERE post_id = ?').get(postId).cnt;
    res.json({ liked: false, likes_count: count });
  } else {
    try {
      db.prepare('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)').run(postId, req.user.id);
    } catch(e) {}
    const count = db.prepare('SELECT COUNT(*) as cnt FROM post_likes WHERE post_id = ?').get(postId).cnt;
    res.json({ liked: true, likes_count: count });
  }
});

// --- COMMENTS API ---
app.post('/api/posts/:id/comments', authMiddleware, (req, res) => {
  const postId = parseInt(req.params.id);
  const { text } = req.body;
  if (!text || !text.trim()) return res.status(400).json({ error: 'Пустой комментарий' });
  const result = db.prepare('INSERT INTO post_comments (post_id, user_id, text) VALUES (?, ?, ?)').run(postId, req.user.id, text.trim());
  res.json({ comment: { id: result.lastInsertRowid, post_id: postId, user_id: req.user.id, user_name: req.user.name, user_username: req.user.username, user_avatar: req.user.avatar, text: text.trim(), created_at: new Date().toISOString() } });
});

// --- FRIENDS API ---
app.post('/api/friends/request', authMiddleware, (req, res) => {
  const { targetId } = req.body;
  if (!targetId || targetId === req.user.id) return res.status(400).json({ error: 'Невалидный запрос' });
  const blocked = db.prepare('SELECT 1 FROM blocked_users WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)').get(req.user.id, targetId, targetId, req.user.id);
  if (blocked) return res.status(400).json({ error: 'Пользователь заблокирован' });
  const existing = db.prepare('SELECT * FROM friend_requests WHERE (from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?)').get(req.user.id, targetId, targetId, req.user.id);
  if (existing) {
    if (existing.status === 'accepted') return res.json({ status: 'already_friends' });
    if (existing.from_user_id === req.user.id) return res.json({ status: 'already_pending' });
    db.prepare('UPDATE friend_requests SET status = ? WHERE id = ?').run('accepted', existing.id);
    return res.json({ status: 'accepted' });
  }
  try {
    db.prepare('INSERT INTO friend_requests (from_user_id, to_user_id, status) VALUES (?, ?, ?)').run(req.user.id, targetId, 'pending');
    res.json({ status: 'pending' });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/friends/accept', authMiddleware, (req, res) => {
  const { userId } = req.body;
  const request = db.prepare('SELECT * FROM friend_requests WHERE from_user_id = ? AND to_user_id = ? AND status = ?').get(userId, req.user.id, 'pending');
  if (!request) return res.status(404).json({ error: 'Запрос не найден' });
  db.prepare('UPDATE friend_requests SET status = ? WHERE id = ?').run('accepted', request.id);
  res.json({ ok: true });
});

app.post('/api/friends/reject', authMiddleware, (req, res) => {
  const { userId } = req.body;
  db.prepare('DELETE FROM friend_requests WHERE from_user_id = ? AND to_user_id = ? AND status = ?').run(userId, req.user.id, 'pending');
  res.json({ ok: true });
});

app.post('/api/friends/cancel', authMiddleware, (req, res) => {
  const { userId } = req.body;
  db.prepare('DELETE FROM friend_requests WHERE from_user_id = ? AND to_user_id = ? AND status = ?').run(req.user.id, userId, 'pending');
  res.json({ ok: true });
});

app.post('/api/friends/remove', authMiddleware, (req, res) => {
  const { userId } = req.body;
  db.prepare('DELETE FROM friend_requests WHERE ((from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?)) AND status = ?').run(req.user.id, userId, userId, req.user.id, 'accepted');
  res.json({ ok: true });
});

app.post('/api/friends/block', authMiddleware, (req, res) => {
  const { userId } = req.body;
  db.prepare('DELETE FROM friend_requests WHERE (from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?)').run(req.user.id, userId, userId, req.user.id);
  try { db.prepare('INSERT OR IGNORE INTO blocked_users (user_id, blocked_user_id) VALUES (?, ?)').run(req.user.id, userId); } catch(e) {}
  res.json({ ok: true });
});

app.post('/api/friends/unblock', authMiddleware, (req, res) => {
  const { userId } = req.body;
  db.prepare('DELETE FROM blocked_users WHERE user_id = ? AND blocked_user_id = ?').run(req.user.id, userId);
  res.json({ ok: true });
});

app.get('/api/friends', authMiddleware, (req, res) => {
  const friends = db.prepare(`SELECT u.id, u.name, u.username, u.tagline, u.avatar FROM users u WHERE u.id IN (SELECT CASE WHEN from_user_id = ? THEN to_user_id ELSE from_user_id END FROM friend_requests WHERE (from_user_id = ? OR to_user_id = ?) AND status = 'accepted')`).all(req.user.id, req.user.id, req.user.id);
  res.json({ friends });
});

app.get('/api/friends/incoming', authMiddleware, (req, res) => {
  const requests = db.prepare('SELECT u.id, u.name, u.username, u.tagline, u.avatar FROM users u JOIN friend_requests fr ON fr.from_user_id = u.id WHERE fr.to_user_id = ? AND fr.status = ?').all(req.user.id, 'pending');
  res.json({ requests });
});

app.get('/api/friends/outgoing', authMiddleware, (req, res) => {
  const requests = db.prepare('SELECT u.id, u.name, u.username, u.tagline, u.avatar FROM users u JOIN friend_requests fr ON fr.to_user_id = u.id WHERE fr.from_user_id = ? AND fr.status = ?').all(req.user.id, 'pending');
  res.json({ requests });
});

app.get('/api/friends/blocked', authMiddleware, (req, res) => {
  const blocked = db.prepare('SELECT u.id, u.name, u.username, u.avatar FROM users u JOIN blocked_users bu ON bu.blocked_user_id = u.id WHERE bu.user_id = ?').all(req.user.id);
  res.json({ blocked });
});

app.get('/api/friends/statuses', authMiddleware, (req, res) => {
  const statuses = {};
  db.prepare(`SELECT CASE WHEN from_user_id = ? THEN to_user_id ELSE from_user_id END as uid FROM friend_requests WHERE (from_user_id = ? OR to_user_id = ?) AND status = 'accepted'`).all(req.user.id, req.user.id, req.user.id).forEach(r => statuses[r.uid] = 'friends');
  db.prepare('SELECT to_user_id as uid FROM friend_requests WHERE from_user_id = ? AND status = ?').all(req.user.id, 'pending').forEach(r => { if (!statuses[r.uid]) statuses[r.uid] = 'pending'; });
  res.json({ statuses });
});

// --- CONVERSATIONS API ---
app.post('/api/conversations', authMiddleware, (req, res) => {
  const { name, memberIds, type } = req.body;
  const convType = type || (memberIds && memberIds.length > 1 ? 'group' : 'private');
  if (convType === 'private' && memberIds && memberIds.length === 1) {
    const targetId = memberIds[0];
    const existing = db.prepare('SELECT c.id FROM conversations c JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ? JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ? WHERE c.type = ?').get(req.user.id, targetId, 'private');
    if (existing) return res.json({ conversation: { id: existing.id, name: '', type: 'private' } });
  }
  const result = db.prepare('INSERT INTO conversations (name, type) VALUES (?, ?)').run(name || '', convType);
  const convId = result.lastInsertRowid;
  db.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)').run(convId, req.user.id);
  if (memberIds && memberIds.length > 0) {
    const ins = db.prepare('INSERT OR IGNORE INTO conversation_members (conversation_id, user_id) VALUES (?, ?)');
    memberIds.forEach(id => ins.run(convId, id));
  }
  res.json({ conversation: { id: convId, name: name || '', type: convType } });
});

app.get('/api/conversations', authMiddleware, (req, res) => {
  const convs = db.prepare(`SELECT c.*, (SELECT text FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) as last_message, (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) as last_message_at FROM conversations c JOIN conversation_members cm ON cm.conversation_id = c.id WHERE cm.user_id = ? ORDER BY COALESCE(last_message_at, c.created_at) DESC`).all(req.user.id);
  const getMembers = db.prepare('SELECT u.id, u.name, u.username, u.avatar FROM users u JOIN conversation_members cm ON cm.user_id = u.id WHERE cm.conversation_id = ?');
  convs.forEach(c => { c.members = getMembers.all(c.id); });
  res.json({ conversations: convs });
});

app.get('/api/conversations/:id/messages', authMiddleware, (req, res) => {
  const member = db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!member) return res.status(403).json({ error: 'Нет доступа' });
  const messages = db.prepare('SELECT m.*, u.name as sender_name, u.username as sender_username, u.avatar as sender_avatar FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.conversation_id = ? ORDER BY m.created_at ASC').all(req.params.id);
  res.json({ messages });
});

app.post('/api/conversations/:id/messages', authMiddleware, (req, res) => {
  const { text, type, file_url, file_name } = req.body;
  const msgType = type || 'text';
  if (msgType === 'text' && (!text || !text.trim())) return res.status(400).json({ error: 'Пустое сообщение' });
  const member = db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!member) return res.status(403).json({ error: 'Нет доступа' });
  const msgText = text ? text.trim() : (file_name || 'Файл');
  const result = db.prepare('INSERT INTO messages (conversation_id, sender_id, text, type, file_url, file_name) VALUES (?, ?, ?, ?, ?, ?)').run(req.params.id, req.user.id, msgText, msgType, file_url || '', file_name || '');
  const message = { id: result.lastInsertRowid, conversation_id: parseInt(req.params.id), sender_id: req.user.id, sender_name: req.user.name, sender_username: req.user.username, sender_avatar: req.user.avatar, text: msgText, type: msgType, file_url: file_url || '', file_name: file_name || '', created_at: new Date().toISOString() };
  if (io) io.to('conv_' + req.params.id).emit('new_message', message);
  res.json({ message });
});

// --- TRACKS API ---
app.post('/api/tracks', authMiddleware, (req, res) => {
  const { title, artist, genre, cover_url, duration } = req.body;
  if (!title || !artist) return res.status(400).json({ error: 'Название и артист обязательны' });
  try {
    const result = db.prepare('INSERT INTO tracks (title, artist, genre, cover_url, duration, uploader_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)').run(title, artist, genre || '', cover_url || '', duration || '3:30', req.user.id, 'pending');
    res.json({ track: { id: result.lastInsertRowid, title, artist, genre, status: 'pending' } });
  } catch(e) {
    console.error('Ошибка создания трека:', e.message);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/tracks', (req, res) => {
  const { status } = req.query;
  let tracks;
  if (status) {
    tracks = db.prepare('SELECT t.*, u.name as uploader_name FROM tracks t JOIN users u ON u.id = t.uploader_id WHERE t.status = ? ORDER BY t.created_at DESC').all(status);
  } else {
    tracks = db.prepare('SELECT t.*, u.name as uploader_name FROM tracks t JOIN users u ON u.id = t.uploader_id WHERE t.status = ? ORDER BY t.created_at DESC').all('approved');
  }
  res.json({ tracks });
});

// --- CHANNELS API ---
app.post('/api/channels', authMiddleware, (req, res) => {
  const { name, description, avatar, is_public } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Название канала обязательно' });
  try {
    const result = db.prepare('INSERT INTO channels (name, description, avatar, owner_id, is_public) VALUES (?, ?, ?, ?, ?)').run(name.trim(), description || '', avatar || '', req.user.id, is_public !== undefined ? (is_public ? 1 : 0) : 1);
    const channelId = result.lastInsertRowid;
    db.prepare('INSERT INTO channel_members (channel_id, user_id, role) VALUES (?, ?, ?)').run(channelId, req.user.id, 'owner');
    res.json({ channel: { id: channelId, name: name.trim(), description: description || '', owner_id: req.user.id } });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/channels', (req, res) => {
  const channels = db.prepare('SELECT c.*, u.name as owner_name, u.username as owner_username, (SELECT COUNT(*) FROM channel_members WHERE channel_id = c.id) as member_count, (SELECT COUNT(*) FROM channel_posts WHERE channel_id = c.id) as post_count FROM channels c JOIN users u ON u.id = c.owner_id ORDER BY c.created_at DESC').all();
  res.json({ channels });
});

app.get('/api/channels/:id', (req, res) => {
  const channel = db.prepare('SELECT c.*, u.name as owner_name, u.username as owner_username, (SELECT COUNT(*) FROM channel_members WHERE channel_id = c.id) as member_count FROM channels c JOIN users u ON u.id = c.owner_id WHERE c.id = ?').get(req.params.id);
  if (!channel) return res.status(404).json({ error: 'Канал не найден' });
  const members = db.prepare('SELECT u.id, u.name, u.username, u.avatar, cm.role FROM users u JOIN channel_members cm ON cm.user_id = u.id WHERE cm.channel_id = ?').all(req.params.id);
  channel.members = members;
  res.json({ channel });
});

app.post('/api/channels/:id/join', authMiddleware, (req, res) => {
  const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(req.params.id);
  if (!channel) return res.status(404).json({ error: 'Канал не найден' });
  try {
    db.prepare('INSERT OR IGNORE INTO channel_members (channel_id, user_id, role) VALUES (?, ?, ?)').run(req.params.id, req.user.id, 'member');
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/channels/:id/leave', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM channel_members WHERE channel_id = ? AND user_id = ? AND role != ?').run(req.params.id, req.user.id, 'owner');
  res.json({ ok: true });
});

app.get('/api/channels/:id/posts', (req, res) => {
  const posts = db.prepare('SELECT cp.*, u.name as author_name, u.username as author_username, u.avatar as author_avatar FROM channel_posts cp JOIN users u ON u.id = cp.author_id WHERE cp.channel_id = ? ORDER BY cp.created_at DESC LIMIT 100').all(req.params.id);
  res.json({ posts });
});

app.post('/api/channels/:id/posts', authMiddleware, (req, res) => {
  const { text, file_url, file_type, file_name } = req.body;
  const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(req.params.id);
  if (!channel) return res.status(404).json({ error: 'Канал не найден' });
  if (channel.owner_id !== req.user.id) return res.status(403).json({ error: 'Только владелец канала может публиковать' });
  if (!text && !file_url) return res.status(400).json({ error: 'Пустая публикация' });
  const result = db.prepare('INSERT INTO channel_posts (channel_id, author_id, text, file_url, file_type, file_name) VALUES (?, ?, ?, ?, ?, ?)').run(req.params.id, req.user.id, text || '', file_url || '', file_type || 'text', file_name || '');
  res.json({ post: { id: result.lastInsertRowid, channel_id: parseInt(req.params.id), author_id: req.user.id, text: text || '', created_at: new Date().toISOString() } });
});

app.delete('/api/channels/:id', authMiddleware, (req, res) => {
  const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(req.params.id);
  if (!channel) return res.status(404).json({ error: 'Канал не найден' });
  if (channel.owner_id !== req.user.id && !req.user.is_admin) return res.status(403).json({ error: 'Нет прав' });
  db.prepare('DELETE FROM channel_posts WHERE channel_id = ?').run(req.params.id);
  db.prepare('DELETE FROM channel_members WHERE channel_id = ?').run(req.params.id);
  db.prepare('DELETE FROM channels WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/channels/my/list', authMiddleware, (req, res) => {
  const channels = db.prepare('SELECT c.*, (SELECT COUNT(*) FROM channel_members WHERE channel_id = c.id) as member_count FROM channels c JOIN channel_members cm ON cm.channel_id = c.id WHERE cm.user_id = ? ORDER BY c.created_at DESC').all(req.user.id);
  res.json({ channels });
});

// --- ADMIN API ---
app.get('/api/admin/stats', authMiddleware, adminMiddleware, (req, res) => {
  const users = db.prepare('SELECT COUNT(*) as cnt FROM users').get().cnt;
  const posts = db.prepare('SELECT COUNT(*) as cnt FROM posts').get().cnt;
  const conversations = db.prepare('SELECT COUNT(*) as cnt FROM conversations').get().cnt;
  const messages = db.prepare('SELECT COUNT(*) as cnt FROM messages').get().cnt;
  const tracks_pending = db.prepare("SELECT COUNT(*) as cnt FROM tracks WHERE status = 'pending'").get().cnt;
  const tracks_approved = db.prepare("SELECT COUNT(*) as cnt FROM tracks WHERE status = 'approved'").get().cnt;
  const tracks_rejected = db.prepare("SELECT COUNT(*) as cnt FROM tracks WHERE status = 'rejected'").get().cnt;
  const friends = db.prepare("SELECT COUNT(*) as cnt FROM friend_requests WHERE status = 'accepted'").get().cnt;
  const channels_count = db.prepare('SELECT COUNT(*) as cnt FROM channels').get().cnt;
  res.json({ users, posts, conversations, messages, tracks_pending, tracks_approved, tracks_rejected, friends, channels: channels_count });
});

app.get('/api/admin/users', authMiddleware, adminMiddleware, (req, res) => {
  const users = db.prepare('SELECT id, name, username, email, tagline, bio, avatar, banner, is_admin, created_at FROM users ORDER BY id ASC').all();
  res.json({ users });
});

app.get('/api/admin/posts', authMiddleware, adminMiddleware, (req, res) => {
  const posts = db.prepare('SELECT p.*, u.name as author_name, u.username as author_username FROM posts p JOIN users u ON u.id = p.author_id ORDER BY p.created_at DESC').all();
  res.json({ posts });
});

app.get('/api/admin/tracks', authMiddleware, adminMiddleware, (req, res) => {
  const tracks = db.prepare('SELECT t.*, u.name as uploader_name FROM tracks t JOIN users u ON u.id = t.uploader_id ORDER BY t.created_at DESC').all();
  res.json({ tracks });
});

app.post('/api/admin/tracks/:id/moderate', authMiddleware, adminMiddleware, (req, res) => {
  const { status } = req.body;
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Невалидный статус' });
  db.prepare('UPDATE tracks SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/admin/tracks/:id', authMiddleware, adminMiddleware, (req, res) => {
  db.prepare('DELETE FROM tracks WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.delete('/api/admin/users/:id', authMiddleware, adminMiddleware, (req, res) => {
  const userId = parseInt(req.params.id);
  if (userId === req.user.id) return res.status(400).json({ error: 'Нельзя удалить себя' });
  db.prepare('DELETE FROM friend_requests WHERE from_user_id = ? OR to_user_id = ?').run(userId, userId);
  db.prepare('DELETE FROM blocked_users WHERE user_id = ? OR blocked_user_id = ?').run(userId, userId);
  db.prepare('DELETE FROM messages WHERE sender_id = ?').run(userId);
  db.prepare('DELETE FROM conversation_members WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM post_comments WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM post_likes WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM posts WHERE author_id = ?').run(userId);
  db.prepare('DELETE FROM tracks WHERE uploader_id = ?').run(userId);
  db.prepare('DELETE FROM channel_members WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM channel_posts WHERE author_id = ?').run(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  res.json({ ok: true });
});

app.delete('/api/admin/posts/:id', authMiddleware, adminMiddleware, (req, res) => {
  db.prepare('DELETE FROM posts WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/admin/users/:id/make-admin', authMiddleware, adminMiddleware, (req, res) => {
  db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(parseInt(req.params.id));
  res.json({ ok: true });
});

// --- HTML маршруты ---
const htmlPages = ['auth', 'profile', 'users', 'message', 'edit_info', 'music', 'profile_user', 'friends', 'upload', 'admin', 'channels', 'create_channel', 'group_info'];
htmlPages.forEach(page => {
  app.get('/' + page, (req, res) => { res.sendFile(path.join(__dirname, 'public', page + '.html')); });
});

app.get('/', (req, res) => { res.sendFile(path.join(__dirname, 'public', 'index.html')); });
app.get('/feed', (req, res) => { res.sendFile(path.join(__dirname, 'public', 'feed.html')); });
app.get('*', (req, res) => { if (!req.path.startsWith('/api')) res.sendFile(path.join(__dirname, 'public', 'index.html')); });

// --- SOCKET.IO ---
if (io) {
  const userSockets = new Map();
  io.on('connection', (socket) => {
    let currentUserId = null;
    socket.on('auth', (token) => {
      const user = getUserByToken(token);
      if (user) {
        currentUserId = user.id;
        if (!userSockets.has(user.id)) userSockets.set(user.id, new Set());
        userSockets.get(user.id).add(socket.id);
        socket.emit('auth_ok', user);
        const convs = db.prepare('SELECT conversation_id FROM conversation_members WHERE user_id = ?').all(user.id);
        convs.forEach(c => socket.join('conv_' + c.conversation_id));
      }
    });
    socket.on('join_conversation', (convId) => { socket.join('conv_' + convId); });

    // === CALLS ===
    socket.on('call_user', (data) => {
      const ts = userSockets.get(data.targetUserId);
      if (ts) {
        if (data.renegotiate) {
          // Renegotiation (e.g. audio→video upgrade) — NOT a new call
          ts.forEach(sid => io.to(sid).emit('renegotiate_offer', { callerId: currentUserId, offer: data.offer, callType: data.callType }));
        } else {
          ts.forEach(sid => io.to(sid).emit('incoming_call', { callerId: currentUserId, callerName: data.callerName, callType: data.callType, offer: data.offer }));
        }
      }
    });
    socket.on('call_answer', (data) => { const ts = userSockets.get(data.targetUserId); if (ts) ts.forEach(sid => io.to(sid).emit('call_answered', { answer: data.answer, answererId: currentUserId })); });
    socket.on('ice_candidate', (data) => { const ts = userSockets.get(data.targetUserId); if (ts) ts.forEach(sid => io.to(sid).emit('ice_candidate', { candidate: data.candidate, fromUserId: currentUserId })); });
    socket.on('end_call', (data) => { const ts = userSockets.get(data.targetUserId); if (ts) ts.forEach(sid => io.to(sid).emit('call_ended', { fromUserId: currentUserId })); });

    socket.on('disconnect', () => {
      if (currentUserId && userSockets.has(currentUserId)) {
        userSockets.get(currentUserId).delete(socket.id);
        if (userSockets.get(currentUserId).size === 0) userSockets.delete(currentUserId);
      }
    });
  });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`SIAODQQ сервер запущен на порту ${PORT}`));
