const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { PORT } = require('./config/defaults');
const QueueStore = require('./state/queueStore');
const TikFinityClient = require('./integrations/tikfinityClient');
const { handleSociaBuzzWebhook } = require('./integrations/sociabuzzHandler');
const { resolveTikTokAvatar } = require('./integrations/tiktokAvatar');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

const store = new QueueStore();
const tikfinity = new TikFinityClient(store);

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, relPath) {
  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  try {
    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(302, { Location: '/dashboard' });
      return res.end();
    }
    if (req.method === 'GET' && (pathname === '/dashboard' || pathname === '/dashboard/')) {
      return serveStatic(res, 'dashboard/index.html');
    }
    if (req.method === 'GET' && (pathname === '/overlay' || pathname === '/overlay/')) {
      return serveStatic(res, 'overlay/index.html');
    }
    if (req.method === 'GET' && pathname === '/api/state') {
      return sendJson(res, 200, { ok: true, state: store.getPublicState() });
    }

    if (req.method === 'POST' && pathname === '/webhook/sociabuzz') {
      const body = await readJsonBody(req);
      const result = handleSociaBuzzWebhook(store, req, body);
      return sendJson(res, result.status, result.body);
    }

    // Optional HTTP webhook endpoint for TikFinity Custom Webhook Action
    if (req.method === 'POST' && pathname === '/webhook/tikfinity') {
      const body = await readJsonBody(req);
      const coins = Number(body.coins || body.diamondCount || body.value || 0);
      const entry = store.addContribution({
        username: body.uniqueId || body.username || body.nickname || 'TikTokUser',
        displayName: body.nickname || body.username || body.uniqueId || 'TikTokUser',
        avatarUrl: body.profilePictureUrl || body.avatarUrl || '',
        points: coins,
        source: 'tiktok',
        note: body.giftName || `${coins} Koin`
      });
      return sendJson(res, 200, { ok: true, entry });
    }

    if (req.method === 'POST' && pathname === '/api/contribution') {
      const body = await readJsonBody(req);
      const entry = store.addContribution({
        username: body.username,
        displayName: body.displayName || body.username,
        avatarUrl: body.avatarUrl || '',
        points: body.points,
        source: body.source || 'manual',
        note: body.note || ''
      });
      if (!entry) return sendJson(res, 400, { ok: false, error: 'Poin harus lebih dari 0' });
      return sendJson(res, 200, { ok: true, entry });
    }

    if (req.method === 'POST' && pathname === '/api/mode') {
      const body = await readJsonBody(req);
      const result = body.deduct === false
        ? store.setModeLabelOnly(body.id, body.modeId)
        : store.assignModeAndDeduct(body.id, body.modeId);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/points') {
      const body = await readJsonBody(req);
      const result = store.adjustPoints(body.id, body.delta);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/finish') {
      const body = await readJsonBody(req);
      const result = store.finishCurrentMatch(body.action || 'auto');
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/move') {
      const body = await readJsonBody(req);
      const result = store.moveQueueItem(body.id, body.direction);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/promote') {
      const body = await readJsonBody(req);
      const result = store.promotePending(body.id);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/remove') {
      const body = await readJsonBody(req);
      const result = store.removeItem(body.id);
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/clear') {
      const result = store.clearAll();
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/config') {
      const body = await readJsonBody(req);
      const result = store.updateConfig(body);
      return sendJson(res, 200, result);
    }

    if (req.method === 'GET') {
      return serveStatic(res, pathname.replace(/^\/+/, ''));
    }

    sendJson(res, 404, { ok: false, error: 'Route tidak ditemukan' });
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err.message });
  }
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'state', state: store.getPublicState() }));
});

store.subscribe((event) => {
  const serialized = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(serialized);
    }
  }

  // Non-blocking fallback: fetch public TikTok avatar if contribution has username but no avatarUrl
  if (event.type === 'contribution' && event.payload && !event.payload.avatarUrl && event.payload.username) {
    const uname = event.payload.username;
    resolveTikTokAvatar(uname).then((url) => {
      if (!url) return;
      const key = store.normalizeKey(uname);
      const target =
        store.state.queue.find((i) => i.key === key) ||
        store.state.pending.find((i) => i.key === key);
      if (target && !target.avatarUrl) {
        target.avatarUrl = url;
        store.saveState();
        store.emit('state');
      }
    });
  }
});

server.listen(PORT, () => {
  console.log('');
  console.log('====================================================');
  console.log('  VIP CHESS MABAR QUEUE — READY');
  console.log(`  Dashboard Kontrol : http://localhost:${PORT}/dashboard`);
  console.log(`  Overlay TikTok    : http://localhost:${PORT}/overlay`);
  console.log(`  SociaBuzz Webhook : POST http://localhost:${PORT}/webhook/sociabuzz`);
  console.log('====================================================');
  console.log('');
  tikfinity.start();
});
