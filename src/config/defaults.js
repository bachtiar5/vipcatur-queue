const path = require('path');

module.exports = {
  PORT: Number(process.env.PORT) || 3456,
  TIKFINITY_WS_URL: process.env.TIKFINITY_WS_URL || 'ws://localhost:21213/',
  DATA_FILE: path.join(__dirname, '..', '..', 'data', 'state.json'),
  MIN_QUEUE_POINTS: 3,
  IDR_PER_POINT: 1000,
  MODES: {
    bullet: { id: 'bullet', label: 'Bullet', shortLabel: 'BULLET', cost: 3 },
    blitz: { id: 'blitz', label: 'Blitz 5m', shortLabel: 'BLITZ 5M', cost: 5 },
    rapid: { id: 'rapid', label: 'Rapid 10m', shortLabel: 'RAPID 10M', cost: 10 }
  },
  DEFAULT_OVERLAY_CONFIG: {
    title: 'VIP MABAR',
    showNextList: true,
    nextListCount: 3,
    showAlerts: true,
    alertDurationMs: 4500,
    sociabuzzToken: ''
  }
};
