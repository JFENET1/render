// server.js - Backend DaChama para Render
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 10000;

// Middleware
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '50mb' }));
app.use(express.static('public'));

// ================================================================
// BANCO DE DADOS EM ARQUIVO (persistente no Render)
// ================================================================
const DB_FILE = path.join(__dirname, 'db.json');

function loadDB() {
    if (fs.existsSync(DB_FILE)) {
        return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    }
    const initialData = {
        users: [
            { id: 'user_1', username: 'admin', displayName: 'Administrador', password: '123456', dailyHeats: 5, lenhaCoins: 10, avatar: 'A', bio: 'Fundador da DaChama', followers: 0, following: 0, createdAt: Date.now(), banned: false, realBalance: 50 }
        ],
        posts: [
            { id: 'post_1', content: '🔥 Bem-vindo à DaChama no Render!', circle: 'FOGUEIRA', authorId: 'user_1', authorName: 'Administrador', authorAvatar: 'A', heatCount: 3, archived: false, createdAt: Date.now() - 3600000, expiresAt: Date.now() + 604800000, comments: [], media: [], location: '', views: 0 }
        ],
        ads: [],
        heats: [],
        follows: [],
        notifications: [],
        messages: [],
        reports: [],
        transactions: []
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initialData, null, 2));
    return initialData;
}

function saveDB(db) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

let db = loadDB();

// ================================================================
// FUNÇÕES AUXILIARES
// ================================================================
function genId() {
    return 'id_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
}

function ts() {
    return Date.now();
}

// ================================================================
// ROTAS DA API
// ================================================================

// Health
app.get('/api/health', (req, res) => {
    res.json({ status: '🔥 DaChama rodando no Render!', timestamp: new Date().toISOString() });
});

// ===== USERS =====
app.get('/api/users', (req, res) => {
    const users = db.users.map(({ password, ...u }) => u);
    res.json(users);
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    const user = db.users.find(u => u.username === username && u.password === password);
    if (!user) return res.status(401).json({ error: 'Credenciais inválidas' });
    if (user.banned) return res.status(403).json({ error: 'Conta banida' });
    const { password: _, ...u } = user;
    res.json({ success: true, user: u });
});

app.post('/api/register', (req, res) => {
    const { username, displayName, password } = req.body;
    if (db.users.find(u => u.username === username)) {
        return res.status(400).json({ error: 'Usuário já existe' });
    }
    const newUser = {
        id: genId(),
        username,
        displayName,
        password,
        dailyHeats: 5,
        lenhaCoins: 10,
        avatar: displayName.charAt(0).toUpperCase(),
        bio: '',
        followers: 0,
        following: 0,
        createdAt: ts(),
        banned: false,
        realBalance: 0
    };
    db.users.push(newUser);
    saveDB(db);
    const { password: _, ...u } = newUser;
    res.json({ success: true, user: u });
});

app.patch('/api/users/:id', (req, res) => {
    const user = db.users.find(u => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });
    Object.assign(user, req.body);
    saveDB(db);
    const { password: _, ...u } = user;
    res.json(u);
});

// ===== POSTS =====
app.get('/api/posts', (req, res) => {
    const { circle, userId, limit = 20, offset = 0 } = req.query;
    let posts = db.posts.filter(p => !p.archived && p.expiresAt > ts());
    if (circle) posts = posts.filter(p => p.circle === circle);
    if (userId) posts = posts.filter(p => p.authorId === userId);
    posts.sort((a, b) => b.createdAt - a.createdAt);
    const paginated = posts.slice(parseInt(offset), parseInt(offset) + parseInt(limit));
    res.json({ posts: paginated, total: posts.length, hasMore: (parseInt(offset) + parseInt(limit)) < posts.length });
});

app.get('/api/posts/:id', (req, res) => {
    const post = db.posts.find(p => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post não encontrado' });
    post.views = (post.views || 0) + 1;
    saveDB(db);
    res.json(post);
});

app.post('/api/posts', (req, res) => {
    const { content, circle, authorId, authorName, authorAvatar, media, expiryHours } = req.body;
    const now = ts();
    const duration = { 24: 86400000, 72: 259200000, 168: 604800000 } [expiryHours] || 604800000;
    const newPost = {
        id: genId(),
        content: content || '📷 Nova publicação',
        circle: circle || 'FOGUEIRA',
        authorId,
        authorName: authorName || 'Anônimo',
        authorAvatar: authorAvatar || '?',
        heatCount: 0,
        archived: false,
        createdAt: now,
        expiresAt: now + duration,
        comments: [],
        media: media || [],
        location: '',
        views: 0
    };
    db.posts.push(newPost);
    saveDB(db);
    res.json(newPost);
});

app.patch('/api/posts/:id/heat', (req, res) => {
    const { id } = req.params;
    const { userId } = req.body;
    const post = db.posts.find(p => p.id === id);
    if (!post) return res.status(404).json({ error: 'Post não encontrado' });
    if (db.heats.find(h => h.postId === id && h.userId === userId)) {
        return res.status(400).json({ error: 'Já aqueceu' });
    }
    const user = db.users.find(u => u.id === userId);
    if (!user || user.dailyHeats <= 0) {
        return res.status(400).json({ error: 'Sem aquecimentos' });
    }
    post.heatCount += 1;
    user.dailyHeats -= 1;
    db.heats.push({ postId: id, userId, createdAt: ts() });
    saveDB(db);
    res.json({ heatCount: post.heatCount, dailyHeats: user.dailyHeats });
});

app.get('/api/heats/:userId', (req, res) => {
    res.json(db.heats.filter(h => h.userId === req.params.userId));
});

// ===== COMENTÁRIOS =====
app.post('/api/posts/:id/comment', (req, res) => {
    const { id } = req.params;
    const { text, authorId, authorName, authorAvatar } = req.body;
    const post = db.posts.find(p => p.id === id);
    if (!post) return res.status(404).json({ error: 'Post não encontrado' });
    post.comments.push({
        id: genId(),
        text,
        authorId,
        authorName: authorName || 'Anônimo',
        authorAvatar: authorAvatar || '?',
        likes: 0,
        createdAt: ts(),
        replies: []
    });
    saveDB(db);
    res.json(post);
});

app.patch('/api/posts/:postId/comments/:commentId/like', (req, res) => {
    const { postId, commentId } = req.params;
    const post = db.posts.find(p => p.id === postId);
    if (!post) return res.status(404).json({ error: 'Post não encontrado' });
    const comment = post.comments.find(c => c.id === commentId);
    if (!comment) return res.status(404).json({ error: 'Comentário não encontrado' });
    comment.likes = (comment.likes || 0) + 1;
    saveDB(db);
    res.json({ success: true });
});

// ===== FOLLOW =====
app.post('/api/follow', (req, res) => {
    const { userId, targetId } = req.body;
    if (userId === targetId) return res.status(400).json({ error: 'Não pode seguir a si mesmo' });
    if (db.follows.find(f => f.userId === userId && f.targetId === targetId)) {
        return res.status(400).json({ error: 'Já segue' });
    }
    db.follows.push({ userId, targetId, createdAt: ts() });
    const user = db.users.find(u => u.id === userId);
    const target = db.users.find(u => u.id === targetId);
    if (user) user.following = (user.following || 0) + 1;
    if (target) target.followers = (target.followers || 0) + 1;
    saveDB(db);
    res.json({ success: true });
});

app.post('/api/unfollow', (req, res) => {
    const { userId, targetId } = req.body;
    const idx = db.follows.findIndex(f => f.userId === userId && f.targetId === targetId);
    if (idx === -1) return res.status(400).json({ error: 'Não está seguindo' });
    db.follows.splice(idx, 1);
    const user = db.users.find(u => u.id === userId);
    const target = db.users.find(u => u.id === targetId);
    if (user) user.following = Math.max(0, (user.following || 0) - 1);
    if (target) target.followers = Math.max(0, (target.followers || 0) - 1);
    saveDB(db);
    res.json({ success: true });
});

app.get('/api/following/:userId', (req, res) => {
    res.json(db.follows.filter(f => f.userId === req.params.userId));
});

app.get('/api/followers/:userId', (req, res) => {
    res.json(db.follows.filter(f => f.targetId === req.params.userId));
});

// ===== NOTIFICAÇÕES =====
app.get('/api/notifications/:userId', (req, res) => {
    res.json(db.notifications.filter(n => n.userId === req.params.userId));
});

app.post('/api/notifications', (req, res) => {
    db.notifications.push(req.body);
    saveDB(db);
    res.json({ success: true });
});

app.delete('/api/notifications/:userId', (req, res) => {
    db.notifications = db.notifications.filter(n => n.userId !== req.params.userId);
    saveDB(db);
    res.json({ success: true });
});

// ===== REPORTS =====
app.post('/api/reports', (req, res) => {
    const { postId, userId, reportedUserId, reason } = req.body;
    db.reports.push({
        id: genId(),
        postId: postId || null,
        userId,
        reportedUserId,
        reason: reason || 'Conteúdo inapropriado',
        createdAt: ts()
    });
    saveDB(db);
    res.json({ success: true });
});

app.get('/api/reports/:userId', (req, res) => {
    res.json(db.reports.filter(r => r.reportedUserId === req.params.userId));
});

// ===== ADS =====
app.post('/api/ads', (req, res) => {
    const { userId, image, name, link, scope, duration } = req.body;
    const user = db.users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });
    const price = { global: 2.00, country: 1.00, local: 0.90 } [scope] || 0;
    const durationInfo = { '30dias': { days: 30, price: 3.00 }, '7dias': { days: 7, price: 2.00 }, '9anos': { days: 3285, price: 18.00 } } [duration];
    if (!durationInfo) return res.status(400).json({ error: 'Duração inválida' });
    const totalPrice = price + durationInfo.price;
    if (user.realBalance < totalPrice) {
        return res.status(400).json({ error: 'Saldo insuficiente', balance: user.realBalance });
    }
    user.realBalance -= totalPrice;
    const ad = {
        id: genId(),
        userId,
        image,
        name: name || 'Anúncio',
        link: link || '#',
        scope,
        duration,
        active: true,
        createdAt: ts(),
        expiresAt: ts() + (durationInfo.days * 86400000),
        views: 0,
        clicks: 0
    };
    db.ads.push(ad);
    saveDB(db);
    res.json({ success: true, ad, newBalance: user.realBalance });
});

app.get('/api/ads', (req, res) => {
    const now = ts();
    res.json(db.ads.filter(a => a.active && a.expiresAt > now));
});

// ===== BALANCE =====
app.get('/api/users/:id/balance', (req, res) => {
    const user = db.users.find(u => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });
    res.json({ balance: user.realBalance || 0 });
});

app.post('/api/users/:id/add-balance', (req, res) => {
    const { id } = req.params;
    const { amount } = req.body;
    const user = db.users.find(u => u.id === id);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });
    user.realBalance = (user.realBalance || 0) + amount;
    saveDB(db);
    res.json({ success: true, newBalance: user.realBalance });
});

// ===== RESET HEATS =====
app.post('/api/reset-heats', (req, res) => {
    db.users.forEach(u => u.dailyHeats = 5);
    saveDB(db);
    res.json({ success: true });
});

// ================================================================
// INICIAR SERVIDOR
// ================================================================
app.listen(PORT, '0.0.0.0', () => {
    console.log(`🔥 DaChama rodando no Render!`);
    console.log(`📡 http://localhost:${PORT}/api/health`);
    console.log(`📁 Banco: ${DB_FILE}`);
});