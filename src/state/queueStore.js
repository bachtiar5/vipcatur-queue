const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_FILE, MIN_QUEUE_POINTS, MODES, DEFAULT_OVERLAY_CONFIG } = require('../config/defaults');

class QueueStore {
  constructor() {
    this.listeners = new Set();
    this.state = this.loadState();
  }

  getDefaultState() {
    return {
      queue: [],
      pending: [],
      history: [],
      config: { ...DEFAULT_OVERLAY_CONFIG },
      tikfinity: {
        connected: false,
        url: 'ws://localhost:21213/',
        lastError: null
      }
    };
  }

  loadState() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        return {
          ...this.getDefaultState(),
          ...parsed,
          config: { ...DEFAULT_OVERLAY_CONFIG, ...(parsed.config || {}) },
          tikfinity: {
            connected: false,
            url: parsed?.tikfinity?.url || 'ws://localhost:21213/',
            lastError: null
          }
        };
      }
    } catch (err) {
      console.error('[QueueStore] Failed to load state:', err.message);
    }
    return this.getDefaultState();
  }

  saveState() {
    try {
      const dir = path.dirname(DATA_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const persistable = {
        queue: this.state.queue,
        pending: this.state.pending,
        history: this.state.history.slice(0, 50),
        config: this.state.config
      };
      fs.writeFileSync(DATA_FILE, JSON.stringify(persistable, null, 2), 'utf8');
    } catch (err) {
      console.error('[QueueStore] Failed to save state:', err.message);
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(eventType = 'state', payload = null) {
    const snapshot = this.getPublicState();
    for (const fn of this.listeners) {
      fn({ type: eventType, state: snapshot, payload });
    }
  }

  getPublicState() {
    return {
      queue: this.state.queue,
      pending: this.state.pending,
      history: this.state.history.slice(0, 20),
      config: this.state.config,
      tikfinity: this.state.tikfinity,
      modes: MODES,
      minQueuePoints: MIN_QUEUE_POINTS
    };
  }

  normalizeKey(username) {
    return String(username || '').trim().toLowerCase().replace(/^@+/, '');
  }

  setTikFinityStatus(connected, lastError = null) {
    this.state.tikfinity.connected = connected;
    this.state.tikfinity.lastError = lastError;
    this.emit('state');
  }

  addContribution({ username, displayName, avatarUrl, points, source, note }) {
    const cleanPoints = Math.floor(Number(points) || 0);
    if (cleanPoints <= 0) return null;

    const cleanName = String(displayName || username || 'Viewer').trim();
    const key = this.normalizeKey(username || cleanName) || `viewer-${Date.now()}`;
    const now = Date.now();

    let entry = this.state.queue.find((item) => item.key === key);
    let promoted = false;

    if (entry) {
      entry.points += cleanPoints;
      if (avatarUrl) entry.avatarUrl = avatarUrl;
      if (cleanName) entry.displayName = cleanName;
      entry.lastSource = source || entry.lastSource;
      entry.updatedAt = now;
    } else {
      const pendingIdx = this.state.pending.findIndex((item) => item.key === key);
      if (pendingIdx !== -1) {
        entry = this.state.pending[pendingIdx];
        entry.points += cleanPoints;
        if (avatarUrl) entry.avatarUrl = avatarUrl;
        if (cleanName) entry.displayName = cleanName;
        entry.lastSource = source || entry.lastSource;
        entry.updatedAt = now;

        if (entry.points >= MIN_QUEUE_POINTS) {
          this.state.pending.splice(pendingIdx, 1);
          this.state.queue.push(entry);
          promoted = true;
        }
      } else {
        entry = {
          id: crypto.randomUUID(),
          key,
          username: username ? String(username).replace(/^@+/, '') : cleanName,
          displayName: cleanName,
          avatarUrl: avatarUrl || '',
          points: cleanPoints,
          activeMode: null,
          gamesPlayed: 0,
          lastSource: source || 'manual',
          createdAt: now,
          updatedAt: now
        };

        if (entry.points >= MIN_QUEUE_POINTS) {
          this.state.queue.push(entry);
          promoted = true;
        } else {
          this.state.pending.push(entry);
        }
      }
    }

    const alertEvent = {
      id: crypto.randomUUID(),
      username: entry.username,
      displayName: entry.displayName,
      avatarUrl: entry.avatarUrl,
      pointsAdded: cleanPoints,
      totalPoints: entry.points,
      source: source || 'manual',
      note: note || '',
      inQueue: entry.points >= MIN_QUEUE_POINTS,
      promoted,
      timestamp: now
    };

    this.state.history.unshift(alertEvent);
    this.state.history = this.state.history.slice(0, 50);
    this.saveState();
    this.emit('contribution', alertEvent);
    return entry;
  }

  assignModeAndDeduct(id, modeId) {
    const mode = MODES[modeId];
    if (!mode) return { ok: false, error: 'Mode tidak valid' };

    const idx = this.state.queue.findIndex((item) => item.id === id);
    if (idx === -1) return { ok: false, error: 'Viewer tidak ditemukan di antrean' };

    const entry = this.state.queue[idx];
    if (entry.points < mode.cost) {
      return { ok: false, error: `Poin ${entry.displayName} kurang (${entry.points} < ${mode.cost})` };
    }

    entry.points -= mode.cost;
    entry.activeMode = mode.id;
    entry.gamesPlayed = (entry.gamesPlayed || 0) + 1;
    entry.updatedAt = Date.now();

    this.saveState();
    this.emit('state');
    return { ok: true, entry };
  }

  setModeLabelOnly(id, modeId) {
    const entry = this.state.queue.find((item) => item.id === id);
    if (!entry) return { ok: false, error: 'Viewer tidak ditemukan' };
    entry.activeMode = modeId && MODES[modeId] ? modeId : null;
    entry.updatedAt = Date.now();
    this.saveState();
    this.emit('state');
    return { ok: true, entry };
  }

  adjustPoints(id, delta) {
    const numDelta = Math.trunc(Number(delta) || 0);
    if (numDelta === 0) return { ok: false, error: 'Perubahan poin 0' };

    let entry = this.state.queue.find((item) => item.id === id);
    let fromPending = false;
    if (!entry) {
      entry = this.state.pending.find((item) => item.id === id);
      fromPending = true;
    }
    if (!entry) return { ok: false, error: 'Viewer tidak ditemukan' };

    entry.points = Math.max(0, entry.points + numDelta);
    entry.updatedAt = Date.now();

    if (fromPending && entry.points >= MIN_QUEUE_POINTS) {
      this.state.pending = this.state.pending.filter((item) => item.id !== id);
      this.state.queue.push(entry);
    }

    this.saveState();
    this.emit('state');
    return { ok: true, entry };
  }

  finishCurrentMatch(action = 'auto') {
    if (this.state.queue.length === 0) return { ok: false, error: 'Antrean kosong' };

    const current = this.state.queue[0];
    current.activeMode = null;
    current.updatedAt = Date.now();

    if (action === 'remove' || (action === 'auto' && current.points < MIN_QUEUE_POINTS)) {
      this.state.queue.shift();
      // Keep leftover 1-2 points in pending so viewer doesn't lose them
      if (current.points > 0) {
        this.state.pending.push(current);
      }
    } else if (action === 'back') {
      this.state.queue.shift();
      if (current.points >= MIN_QUEUE_POINTS) {
        this.state.queue.push(current);
      } else if (current.points > 0) {
        this.state.pending.push(current);
      }
    }
    // action === 'stay' keeps viewer at #1 with cleared activeMode

    this.saveState();
    this.emit('state');
    return { ok: true };
  }

  moveQueueItem(id, direction) {
    const idx = this.state.queue.findIndex((item) => item.id === id);
    if (idx === -1) return { ok: false, error: 'Viewer tidak ditemukan' };

    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= this.state.queue.length) return { ok: false, error: 'Batas urutan' };

    const [item] = this.state.queue.splice(idx, 1);
    this.state.queue.splice(targetIdx, 0, item);
    this.saveState();
    this.emit('state');
    return { ok: true };
  }

  promotePending(id) {
    const idx = this.state.pending.findIndex((item) => item.id === id);
    if (idx === -1) return { ok: false, error: 'Viewer pending tidak ditemukan' };
    const [item] = this.state.pending.splice(idx, 1);
    this.state.queue.push(item);
    this.saveState();
    this.emit('state');
    return { ok: true };
  }

  removeItem(id) {
    this.state.queue = this.state.queue.filter((item) => item.id !== id);
    this.state.pending = this.state.pending.filter((item) => item.id !== id);
    this.saveState();
    this.emit('state');
    return { ok: true };
  }

  clearAll() {
    this.state.queue = [];
    this.state.pending = [];
    this.saveState();
    this.emit('state');
    return { ok: true };
  }

  updateConfig(partial) {
    if (!partial || typeof partial !== 'object') return { ok: false };
    const allowed = ['title', 'showNextList', 'nextListCount', 'showAlerts', 'alertDurationMs', 'sociabuzzToken'];
    for (const key of allowed) {
      if (key in partial) {
        this.state.config[key] = partial[key];
      }
    }
    this.saveState();
    this.emit('state');
    return { ok: true, config: this.state.config };
  }
}

module.exports = QueueStore;
