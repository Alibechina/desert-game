// Сервер игры. Обычно трогать его не нужно: все настройки лежат в public/config.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

// ---------- читаем config.js (тот же файл, что видит браузер) ----------
function loadConfig() {
  const code = fs.readFileSync(path.join(PUBLIC, 'config.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window.GAME_CONFIG;
}
let CFG = loadConfig();

// ---------- раздача файлов ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.json': 'application/json', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };

const server = http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/' ) url = '/index.html';
  if (url === '/host') url = '/host.html';
  if (url === '/health') { res.writeHead(200); return res.end('ok'); }
  const file = path.normalize(path.join(PUBLIC, url));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- минимальный WebSocket (без сторонних библиотек) ----------
server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const conn = { socket, alive: true, id: null, role: null, buf: Buffer.alloc(0) };
  conn.send = (obj) => { if (conn.alive) try { socket.write(frame(JSON.stringify(obj))); } catch (e) {} };
  socket.on('data', (chunk) => {
    conn.buf = Buffer.concat([conn.buf, chunk]);
    while (true) {
      const r = parseFrame(conn.buf);
      if (!r) break;
      conn.buf = conn.buf.slice(r.length);
      if (r.opcode === 8) { socket.end(); return; }
      if (r.opcode === 9) { socket.write(frame(r.payload, 10)); continue; }
      if (r.opcode === 1) { let m; try { m = JSON.parse(r.payload.toString('utf8')); } catch (e) { continue; } onMessage(conn, m); }
    }
  });
  const close = () => { if (!conn.alive) return; conn.alive = false; onClose(conn); };
  socket.on('close', close); socket.on('error', close);
});

function frame(data, opcode = 1) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const len = payload.length;
  let header;
  if (len < 126) { header = Buffer.from([0x80 | opcode, len]); }
  else if (len < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([header, payload]);
}
function parseFrame(buf) {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 0x0f; const masked = buf[1] & 0x80; let len = buf[1] & 0x7f; let off = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); off = 4; }
  else if (len === 127) { if (buf.length < 10) return null; len = Number(buf.readBigUInt64BE(2)); off = 10; }
  const maskOff = off; if (masked) off += 4;
  if (buf.length < off + len) return null;
  const payload = Buffer.from(buf.slice(off, off + len));
  if (masked) for (let i = 0; i < len; i++) payload[i] ^= buf[maskOff + (i % 4)];
  return { opcode, payload, length: off + len };
}

// ---------- логика игры ----------
let host = null;
const players = new Map(); // id -> player
let state = 'lobby';       // lobby | countdown | playing | results
let countdownTimer = null;
let endsAt = 0;
let nextId = 1;

function rand(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function newTask(p) {
  const items = CFG.items;
  // «колода»: каждый игрок сначала получает все категории по одному разу в своём случайном порядке
  if (!p.deck || !p.deck.length) {
    p.deck = shuffle(items.map(i => i.id));
    if (p.deck.length > 1 && p.task && p.deck[p.deck.length - 1] === p.task.item) p.deck.unshift(p.deck.pop());
  }
  const id = p.deck.pop();
  const item = items.find(i => i.id === id) || items[0];
  const [lo, hi] = item.amount || CFG.amount || [1, 4];
  p.task = { item: item.id, need: rand(lo, hi), done: 0 };
  p.taskStarted = Date.now();
  p.carry = null; p.carryCount = 0;
}
function publicPlayer(p) {
  return { id: p.id, name: p.name, look: p.look, x: p.x, z: p.z, ry: p.ry, moving: p.moving, carry: p.carry, carryCount: p.carryCount, score: p.score, stunned: Date.now() < (p.stunnedUntil || 0) };
}
function lobbyInfo() {
  return { t: 'lobby', state, players: [...players.values()].map(p => ({ id: p.id, name: p.name, look: p.look })), max: CFG.maxPlayers };
}
function broadcast(obj) {
  if (host) host.send(obj);
  for (const p of players.values()) p.conn.send(obj);
}
function ranking() {
  return [...players.values()].sort((a, b) => b.score - a.score).map(p => ({ id: p.id, name: p.name, score: p.score, look: p.look, tasks: p.tasksDone }));
}
function itemPos(itemIndex) {
  // та же формула, что и в клиенте (game.js) — где лежит куча предметов
  const n = CFG.items.length; const ang = (itemIndex / n) * Math.PI * 2;
  const r = CFG.map.leafLength + CFG.map.centerRadius;
  return { x: Math.cos(ang) * r, z: Math.sin(ang) * r };
}

function onMessage(conn, m) {
  if (m.t === 'host') {
    CFG = loadConfig();
    if (host && host !== conn) host.send({ t: 'kicked' });
    host = conn; conn.role = 'host';
    conn.send({ t: 'hello', role: 'host' });
    conn.send(lobbyInfo());
    return;
  }
  if (m.t === 'join') {
    if (players.size >= CFG.maxPlayers) return conn.send({ t: 'full' });
    const id = nextId++;
    const name = String(m.name || 'طالب').slice(0, 14);
    const p = { id, conn, name, look: m.look || {}, x: (Math.random() - 0.5) * 6, z: CFG.map.centerRadius * 0.7, ry: 0, moving: false, score: 0, tasksDone: 0, task: null, carry: null, carryCount: 0, lastPick: 0, stunnedUntil: 0, lastThrow: 0, deck: [] };
    conn.id = id; conn.role = 'player';
    players.set(id, p);
    conn.send({ t: 'hello', role: 'player', id, state });
    if (state === 'playing') { newTask(p); conn.send({ t: 'task', task: p.task, score: p.score }); conn.send({ t: 'start', endsAt, now: Date.now() }); }
    broadcast(lobbyInfo());
    return;
  }
  if (m.t === 'look' && conn.role === 'player') {
    const p = players.get(conn.id); if (p) { p.look = m.look || p.look; broadcast(lobbyInfo()); }
    return;
  }
  if (conn.role === 'host') {
    if (m.t === 'intro' && state === 'lobby') { CFG = loadConfig(); state = 'intro'; broadcast({ t: 'intro' }); }
    if (m.t === 'start' && (state === 'lobby' || state === 'intro')) {
      // отсчёт ٣ ٢ ١ يلّا! на всех экранах, потом старт
      state = 'countdown';
      const ms = (CFG.countdownMs || 3600);
      broadcast({ t: 'countdown', ms });
      clearTimeout(countdownTimer);
      countdownTimer = setTimeout(() => { if (state === 'countdown') startGame(m.seconds); }, ms);
    }
    if (m.t === 'stop' && state === 'playing') endGame();
    if (m.t === 'reset') { clearTimeout(countdownTimer); state = 'lobby'; for (const p of players.values()) { p.score = 0; p.tasksDone = 0; p.task = null; p.carry = null; p.carryCount = 0; } broadcast({ t: 'reset' }); broadcast(lobbyInfo()); }
    if (m.t === 'kick') { const p = players.get(m.id); if (p) { p.conn.send({ t: 'kicked' }); players.delete(m.id); broadcast(lobbyInfo()); } }
    return;
  }
  if (m.t === 'throw' && conn.role === 'player') { const p = players.get(conn.id); if (p) onThrow(p); return; }
  if (m.t === 'pos' && conn.role === 'player') {
    const p = players.get(conn.id); if (!p) return;
    const lim = CFG.map.centerRadius + CFG.map.leafLength + 6;
    if (Date.now() < p.stunnedUntil) return; // оглушённый стоит на месте
    p.x = Math.max(-lim, Math.min(lim, +m.x || 0)); p.z = Math.max(-lim, Math.min(lim, +m.z || 0));
    p.ry = +m.ry || 0; p.moving = !!m.moving;
    if (state === 'playing') checkPickupDeliver(p);
  }
}

// ---------- бросок предмета ----------
const projectiles = [];
let nextProj = 1;
function onThrow(p) {
  const T = CFG.throwing; const now = Date.now();
  if (state !== 'playing' || !p.carry || p.carryCount <= 0) return;
  if (now < p.stunnedUntil || now - p.lastThrow < T.cooldownMs) return;
  p.lastThrow = now;
  const item = p.carry;
  p.carryCount--; if (p.carryCount <= 0) { p.carry = null; p.carryCount = 0; }
  p.conn.send({ t: 'carry', carry: p.carry, carryCount: p.carryCount });
  const dx = Math.sin(p.ry), dz = Math.cos(p.ry);
  const pr = { id: nextProj++, from: p.id, item, x: p.x + dx * 0.8, z: p.z + dz * 0.8, dx, dz, dist: 0 };
  projectiles.push(pr);
  broadcast({ t: 'throw', id: pr.id, from: p.id, item, x: pr.x, z: pr.z, dx, dz });
}
function stepProjectiles(dt) {
  const T = CFG.throwing; const now = Date.now();
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i]; let done = false;
    const sub = 3, step = (T.speed * dt) / sub;
    for (let s = 0; s < sub && !done; s++) {
      pr.x += pr.dx * step; pr.z += pr.dz * step; pr.dist += step;
      for (const q of players.values()) {
        if (q.id === pr.from || now < q.stunnedUntil) continue;
        if (Math.hypot(q.x - pr.x, q.z - pr.z) < T.hitRadius) {
          q.stunnedUntil = now + T.stunSeconds * 1000;
          if (q.carry) { q.carry = null; q.carryCount = 0; q.conn.send({ t: 'carry', carry: null, carryCount: 0 }); }
          q.conn.send({ t: 'stun', ms: T.stunSeconds * 1000 });
          broadcast({ t: 'hit', id: pr.id, target: q.id });
          done = true; break;
        }
      }
      if (pr.dist >= T.range) { broadcast({ t: 'hit', id: pr.id, target: null }); done = true; }
    }
    if (done) projectiles.splice(i, 1);
  }
}

function checkPickupDeliver(p) {
  if (Date.now() < p.stunnedUntil) return;
  if (!p.task) return;
  const now = Date.now();
  // подбор: стоим рядом с кучей
  CFG.items.forEach((item, i) => {
    const ip = itemPos(i);
    if (Math.hypot(p.x - ip.x, p.z - ip.z) < CFG.map.pileRadius + 1.2) {
      if (p.carry && p.carry !== item.id) return; // руки заняты другим
      const remaining = p.task.need - p.task.done;
      const cap = p.carry === p.task.item || !p.carry ? Math.max(remaining, 1) : 1;
      if (p.carryCount < Math.max(1, remaining) && now - p.lastPick > CFG.pickupDelayMs) {
        p.carry = item.id; p.carryCount++; p.lastPick = now;
        p.conn.send({ t: 'carry', carry: p.carry, carryCount: p.carryCount });
      }
    }
  });
  // сдача в рюкзак (центр)
  if (p.carry && Math.hypot(p.x, p.z) < CFG.map.backpackRadius) {
    if (p.carry === p.task.item) {
      p.task.done += p.carryCount;
      p.carry = null; p.carryCount = 0;
      if (p.task.done >= p.task.need) {
        const secs = (now - p.taskStarted) / 1000;
        const bonus = Math.max(0, Math.round(CFG.points.speedBonusMax * (1 - secs / CFG.points.speedBonusSeconds)));
        const gained = CFG.points.perTask + CFG.points.perItem * p.task.need + bonus;
        p.score += gained; p.tasksDone++;
        p.conn.send({ t: 'good', gained, score: p.score });
        newTask(p);
        p.conn.send({ t: 'task', task: p.task, score: p.score });
      } else {
        p.conn.send({ t: 'progress', task: p.task });
      }
    } else {
      p.score = Math.max(0, p.score - CFG.points.wrongPenalty);
      p.conn.send({ t: 'wrong', item: p.carry, score: p.score });
      p.carry = null; p.carryCount = 0;
    }
    p.conn.send({ t: 'carry', carry: null, carryCount: 0 });
  }
}

function startGame(seconds) {
  CFG = loadConfig();
  state = 'playing';
  const secs = Math.max(30, Math.min(1800, +seconds || CFG.gameSeconds));
  endsAt = Date.now() + secs * 1000;
  projectiles.length = 0;
  for (const p of players.values()) {
    p.deck = []; p.task = null; p.stunnedUntil = 0; p.carry = null; p.carryCount = 0;
    p.score = 0; p.tasksDone = 0; p.x = (Math.random() - 0.5) * 4; p.z = CFG.map.centerRadius * 0.7;
    newTask(p);
  }
  broadcast({ t: 'start', endsAt, now: Date.now() });
  for (const p of players.values()) p.conn.send({ t: 'task', task: p.task, score: p.score });
}
function endGame() {
  state = 'results';
  broadcast({ t: 'results', ranking: ranking() });
}

function onClose(conn) {
  if (conn.role === 'host' && host === conn) host = null;
  if (conn.role === 'player') { players.delete(conn.id); broadcast(lobbyInfo()); }
}

// рассылка позиций 15 раз в секунду
setInterval(() => {
  if (state === 'playing') stepProjectiles(0.066);
  if (state === 'playing' && Date.now() >= endsAt) endGame();
  if (state !== 'playing' && state !== 'lobby') return;
  const list = [...players.values()].map(publicPlayer);
  const msg = { t: 'state', players: list, now: Date.now(), endsAt };
  broadcast(msg);
}, 66);

// пинг, чтобы соединения не рвались
setInterval(() => {
  const ping = frame(Buffer.alloc(0), 9);
  if (host && host.alive) try { host.socket.write(ping); } catch (e) {}
  for (const p of players.values()) if (p.conn.alive) try { p.conn.socket.write(ping); } catch (e) {}
}, 20000);

server.listen(PORT, () => console.log('Игра запущена: http://localhost:' + PORT + '   (хост: /host)'));
