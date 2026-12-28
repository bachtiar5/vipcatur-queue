const WebSocket = require('ws');
const { TIKFINITY_WS_URL } = require('../config/defaults');

class TikFinityClient {
  constructor(store, url = TIKFINITY_WS_URL) {
    this.store = store;
    this.url = url;
    this.ws = null;
    this.reconnectTimer = null;
    this.stopped = false;
  }

  start() {
    this.stopped = false;
    this.connect();
  }

  stop() {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ws) this.ws.close();
  }

  connect() {
    if (this.stopped) return;
    try {
      this.ws = new WebSocket(this.url);

      this.ws.on('open', () => {
        console.log(`[TikFinity] Connected to ${this.url}`);
        this.store.setTikFinityStatus(true, null);
      });

      this.ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          this.handleMessage(msg);
        } catch (err) {
          console.error('[TikFinity] Invalid JSON:', err.message);
        }
      });

      this.ws.on('close', () => {
        this.store.setTikFinityStatus(false, 'Menunggu TikFinity aktif di localhost:21213');
        this.scheduleReconnect();
      });

      this.ws.on('error', (err) => {
        this.store.setTikFinityStatus(false, err.code === 'ECONNREFUSED'
          ? 'TikFinity belum terbuka (ws://localhost:21213)'
          : err.message);
      });
    } catch (err) {
      this.store.setTikFinityStatus(false, err.message);
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (this.stopped) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect(), 5000);
  }

  handleMessage(msg) {
    if (!msg || msg.event !== 'gift' || !msg.data) return;
    const data = msg.data;

    // Wait for streak completion on streakable gifts to prevent double-counting
    if (data.giftType === 1 && data.repeatEnd === false) return;

    const diamondCount = Number(data.diamondCount || data.coins || 0);
    const repeatCount = Number(data.repeatCount || 1);
    const totalCoins = diamondCount * repeatCount;
    if (totalCoins <= 0) return;

    const username = data.uniqueId || data.nickname || 'TikTokUser';
    const displayName = data.nickname || data.uniqueId || 'TikTokUser';
    const avatarUrl = data.profilePictureUrl || '';
    const giftName = data.giftName ? `${repeatCount}x ${data.giftName}` : `${totalCoins} Koin`;

    this.store.addContribution({
      username,
      displayName,
      avatarUrl,
      points: totalCoins,
      source: 'tiktok',
      note: giftName
    });
  }
}

module.exports = TikFinityClient;
