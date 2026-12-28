const els = {
  tikfinityStatus: document.getElementById('tikfinityStatus'),
  tikfinityDot: document.getElementById('tikfinityDot'),
  tikfinityText: document.getElementById('tikfinityText'),
  copyOverlayBtn: document.getElementById('copyOverlayBtn'),
  overlayUrlCode: document.getElementById('overlayUrlCode'),
  statQueue: document.getElementById('statQueue'),
  statPoints: document.getElementById('statPoints'),
  statPending: document.getElementById('statPending'),
  activeSourceMeta: document.getElementById('activeSourceMeta'),
  nowPlayingContainer: document.getElementById('nowPlayingContainer'),
  queueList: document.getElementById('queueList'),
  pendingList: document.getElementById('pendingList'),
  clearAllBtn: document.getElementById('clearAllBtn'),
  manualForm: document.getElementById('manualForm'),
  manualUsername: document.getElementById('manualUsername'),
  manualPoints: document.getElementById('manualPoints'),
  manualSource: document.getElementById('manualSource'),
  manualAvatar: document.getElementById('manualAvatar'),
  configForm: document.getElementById('configForm'),
  cfgTitle: document.getElementById('cfgTitle'),
  cfgShowNext: document.getElementById('cfgShowNext'),
  cfgShowAlerts: document.getElementById('cfgShowAlerts'),
  cfgToken: document.getElementById('cfgToken'),
  tabIndicator: document.getElementById('tabIndicator'),
  dashToast: document.getElementById('dashToast')
};

const overlayUrl = `${location.origin}/overlay`;
els.overlayUrlCode.textContent = overlayUrl;

// Pixel-locked rolling SlotCounters for editorial telemetry strip
const queueSlot = new SlotCounter(els.statQueue, 32);
const pointsSlot = new SlotCounter(els.statPoints, 32);
const pendingSlot = new SlotCounter(els.statPending, 32);
queueSlot.setValue(0, true);
pointsSlot.setValue(0, true);
pendingSlot.setValue(0, true);

let toastTimer = null;
let configLoadedOnce = false;
let firstRender = true;

function showToast(msg) {
  els.dashToast.textContent = msg;
  els.dashToast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.dashToast.classList.remove('show'), 2600);
}

// Atmospheric Chess Baseplate pointer parallax (throttled rAF)
(function initParallax() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (reduced || coarse) return;

  let rafId = null;
  let targetX = 0;
  let targetY = 0;
  let spotX = '50%';
  let spotY = '28%';

  window.addEventListener('pointermove', (e) => {
    if (document.hidden) return;
    const nx = (e.clientX / window.innerWidth - 0.5) * 2;
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    targetX = (-nx * 12).toFixed(2);
    targetY = (-ny * 12).toFixed(2);
    spotX = `${e.clientX}px`;
    spotY = `${e.clientY}px`;

    if (!rafId) {
      rafId = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--grid-x', `${targetX}px`);
        document.documentElement.style.setProperty('--grid-y', `${targetY}px`);
        document.documentElement.style.setProperty('--spot-x', spotX);
        document.documentElement.style.setProperty('--spot-y', spotY);
        rafId = null;
      });
    }
  }, { passive: true });
})();

// Radial ink-fill pointer tracking for .cta-pill buttons
document.addEventListener('pointermove', (e) => {
  const pill = e.target.closest('.cta-pill');
  if (!pill) return;
  const rect = pill.getBoundingClientRect();
  pill.style.setProperty('--cx', `${e.clientX - rect.left}px`);
  pill.style.setProperty('--cy', `${e.clientY - rect.top}px`);
}, { passive: true });

// Borderless Underline Tab Navigation
const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
const tabPanes = Array.from(document.querySelectorAll('.tab-pane'));

function syncTabIndicator(activeBtn) {
  if (!activeBtn || !els.tabIndicator) return;
  els.tabIndicator.style.width = `${activeBtn.offsetWidth}px`;
  els.tabIndicator.style.transform = `translate3d(${activeBtn.offsetLeft}px, 0, 0)`;
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    tabButtons.forEach((b) => {
      const isAct = b === btn;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', String(isAct));
    });
    tabPanes.forEach((p) => p.classList.toggle('active', p.dataset.pane === target));
    syncTabIndicator(btn);
  });
});

window.addEventListener('resize', () => {
  const activeBtn = tabButtons.find((b) => b.classList.contains('active'));
  syncTabIndicator(activeBtn);
});
requestAnimationFrame(() => syncTabIndicator(tabButtons[0]));

async function apiPost(path, body = {}) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) {
    showToast(data.error || 'Terjadi kesalahan');
    return null;
  }
  return data;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAmount(value, source) {
  const num = Number(value) || 0;
  if (source === 'sociabuzz') return `${num}k`;
  return `${num} koin`;
}

function initialsOf(name) {
  const parts = String(name || '?').replace(/^@+/, '').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] || '?').slice(0, 2).toUpperCase();
}

function avatarHtml(item, sm = false) {
  const cls = sm ? 'avatar-circle sm' : 'avatar-circle';
  if (item.avatarUrl) {
    return `<div class="${cls}"><img src="${escapeHtml(item.avatarUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" /></div>`;
  }
  return `<div class="${cls}"><span class="avatar-init">${escapeHtml(initialsOf(item.displayName))}</span></div>`;
}

function renderState(state) {
  const { queue = [], pending = [], tikfinity = {}, config = {}, modes = {} } = state;

  els.tikfinityDot.classList.toggle('online', Boolean(tikfinity.connected));
  els.tikfinityText.textContent = tikfinity.connected ? 'TikFinity terhubung' : 'Menunggu TikFinity';
  els.tikfinityStatus.title = tikfinity.lastError || 'WebSocket ws://localhost:21213/';

  queueSlot.setValue(queue.length, firstRender);
  pointsSlot.setValue(queue[0] ? queue[0].points : 0, firstRender);
  pendingSlot.setValue(pending.length, firstRender);
  firstRender = false;

  if (!configLoadedOnce) {
    els.cfgTitle.value = config.title || 'vip mabar';
    els.cfgShowNext.checked = config.showNextList !== false;
    els.cfgShowAlerts.checked = config.showAlerts !== false;
    els.cfgToken.value = config.sociabuzzToken || '';
    configLoadedOnce = true;
  }

  renderNowPlaying(queue[0], modes);
  renderQueueList(queue.slice(1));
  renderPendingList(pending);
}

function renderNowPlaying(first, modes) {
  if (!first) {
    els.activeSourceMeta.textContent = 'Standby';
    els.nowPlayingContainer.innerHTML = `<div class="empty-line">Belum ada viewer di antrian. Gift masuk dari TikFinity atau SociaBuzz otomatis muncul di sini.</div>`;
    return;
  }

  const label = first.username ? `@${first.username}` : first.displayName;
  const activeModeObj = first.activeMode ? modes[first.activeMode] : null;
  const sourceLabel = first.lastSource === 'tiktok' ? 'TikTok Gift' : first.lastSource === 'sociabuzz' ? 'SociaBuzz' : 'Manual';
  els.activeSourceMeta.textContent = `${sourceLabel} · Game ke-${first.gamesPlayed || 0}`;

  const modeCells = ['bullet', 'blitz', 'rapid']
    .map((key) => {
      const m = modes[key];
      const disabled = first.points < m.cost ? 'disabled' : '';
      const activeCls = first.activeMode === m.id ? 'active' : '';
      return `
        <button class="mode-cell ${activeCls}" data-action="deduct-mode" data-id="${first.id}" data-mode="${m.id}" ${disabled} type="button">
          <strong>${escapeHtml(m.label)}</strong>
          <span>-${formatAmount(m.cost, first.lastSource)}</span>
        </button>
      `;
    })
    .join('');

  els.nowPlayingContainer.innerHTML = `
    <div class="now-playing-block">
      <div class="active-row">
        <div class="player-ident">
          ${avatarHtml(first)}
          <div>
            <div class="player-name-lg">${escapeHtml(label)}</div>
            <div class="player-sub">
              ${activeModeObj ? `Mode aktif: <strong>${escapeHtml(activeModeObj.label)}</strong>` : 'Tanyakan mode di live lalu klik di bawah'}
            </div>
          </div>
        </div>
        <div class="points-readout">${formatAmount(first.points, first.lastSource)}</div>
      </div>

      <div class="mode-strip">${modeCells}</div>

      <div class="control-actions">
        <button class="cta-pill" data-action="finish-auto" type="button"><span>Selesai Game</span></button>
        <button class="ghost-btn" data-action="finish-back" type="button">Pindah Belakang</button>
        <button class="ghost-btn" data-action="points" data-id="${first.id}" data-delta="1" type="button">+1</button>
        <button class="ghost-btn" data-action="points" data-id="${first.id}" data-delta="-1" type="button">-1</button>
        <button class="ghost-btn danger" data-action="finish-remove" type="button">Keluarkan</button>
      </div>
    </div>
  `;
}

function renderQueueList(items) {
  if (items.length === 0) {
    els.queueList.innerHTML = `<div class="empty-line">Tidak ada antrian di belakang #1.</div>`;
    return;
  }

  els.queueList.innerHTML = items
    .map((item, idx) => {
      const rank = idx + 2;
      const label = item.username ? `@${item.username}` : item.displayName;
      return `
        <div class="hairline-row">
          <div class="player-ident">
            <span class="rank-col">#${rank}</span>
            ${avatarHtml(item, true)}
            <div>
              <div class="row-name">${escapeHtml(label)}</div>
              <div class="row-pts">${formatAmount(item.points, item.lastSource)}</div>
            </div>
          </div>
          <div class="row-controls">
            <button class="subtle-action" data-action="move" data-id="${item.id}" data-dir="up" type="button">Naik</button>
            <button class="subtle-action" data-action="move" data-id="${item.id}" data-dir="down" type="button">Turun</button>
            <button class="subtle-action" data-action="points" data-id="${item.id}" data-delta="1" type="button">+1</button>
            <button class="subtle-action danger" data-action="remove" data-id="${item.id}" type="button">Hapus</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderPendingList(items) {
  if (items.length === 0) {
    els.pendingList.innerHTML = `<div class="empty-line">Tidak ada saldo gantung di bawah 3 poin.</div>`;
    return;
  }

  els.pendingList.innerHTML = items
    .map((item) => {
      const label = item.username ? `@${item.username}` : item.displayName;
      return `
        <div class="hairline-row">
          <div class="player-ident">
            ${avatarHtml(item, true)}
            <div>
              <div class="row-name">${escapeHtml(label)}</div>
              <div class="row-pts">${formatAmount(item.points, item.lastSource)} / min 3</div>
            </div>
          </div>
          <div class="row-controls">
            <button class="subtle-action" data-action="points" data-id="${item.id}" data-delta="1" type="button">+1</button>
            <button class="subtle-action accent" data-action="promote" data-id="${item.id}" type="button">Masukkan</button>
            <button class="subtle-action danger" data-action="remove" data-id="${item.id}" type="button">Hapus</button>
          </div>
        </div>
      `;
    })
    .join('');
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const action = btn.dataset.action;
  const id = btn.dataset.id;

  if (action === 'deduct-mode') {
    const res = await apiPost('/api/mode', { id, modeId: btn.dataset.mode, deduct: true });
    if (res) showToast(`Mode ${btn.dataset.mode} aktif · poin terpotong`);
  } else if (action === 'finish-auto') {
    await apiPost('/api/finish', { action: 'auto' });
    showToast('Game selesai · antrian diperbarui');
  } else if (action === 'finish-back') {
    await apiPost('/api/finish', { action: 'back' });
    showToast('Viewer dipindah ke belakang');
  } else if (action === 'finish-remove') {
    await apiPost('/api/finish', { action: 'remove' });
    showToast('Viewer dikeluarkan dari #1');
  } else if (action === 'points') {
    await apiPost('/api/points', { id, delta: Number(btn.dataset.delta) });
  } else if (action === 'move') {
    await apiPost('/api/move', { id, direction: btn.dataset.dir });
  } else if (action === 'promote') {
    await apiPost('/api/promote', { id });
    showToast('Viewer dinaikkan ke antrian VIP');
  } else if (action === 'remove') {
    await apiPost('/api/remove', { id });
  }
});

document.querySelectorAll('[data-sim]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const samples = {
      'tiktok-2': { username: 'fajar_2koin', points: 2, source: 'tiktok', note: '2x Rose' },
      'tiktok-3': { username: 'budi_bullet', points: 3, source: 'tiktok', note: '3x Rose' },
      'tiktok-5': { username: 'rizky_blitz', points: 5, source: 'tiktok', note: '5x Finger Heart' },
      'sociabuzz-10': { username: 'sultan_rapid', points: 10, source: 'sociabuzz', note: 'Rp10.000 · Blitz 2x bang!' }
    };
    const payload = samples[btn.dataset.sim];
    if (!payload) return;
    await apiPost('/api/contribution', payload);
    showToast(`Simulasi @${payload.username} (+${formatAmount(payload.points, payload.source)})`);
  });
});

els.manualForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = els.manualUsername.value.trim();
  const points = Number(els.manualPoints.value);
  if (!username || points <= 0) return;

  const res = await apiPost('/api/contribution', {
    username,
    displayName: username,
    points,
    source: els.manualSource.value,
    avatarUrl: els.manualAvatar.value.trim()
  });
  if (res) {
    els.manualUsername.value = '';
    els.manualAvatar.value = '';
    showToast(`@${username} (+${formatAmount(points, els.manualSource.value)}) ditambahkan`);
  }
});

els.configForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await apiPost('/api/config', {
    title: els.cfgTitle.value.trim() || 'vip mabar',
    showNextList: els.cfgShowNext.checked,
    showAlerts: els.cfgShowAlerts.checked,
    sociabuzzToken: els.cfgToken.value.trim()
  });
  if (res) showToast('Pengaturan overlay tersimpan');
});

els.clearAllBtn.addEventListener('click', async () => {
  if (!confirm('Hapus semua daftar antrian dan saldo pending?')) return;
  await apiPost('/api/clear');
  showToast('Semua antrian di-reset');
});

els.copyOverlayBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(overlayUrl);
    showToast('Link Overlay disalin · paste di TikTok Live Studio');
  } catch {
    showToast('Salin manual: ' + overlayUrl);
  }
});

function connectWs() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${protocol}//${location.host}/ws`);

  ws.onmessage = (evt) => {
    try {
      const msg = JSON.parse(evt.data);
      if (msg.state) renderState(msg.state);
    } catch (err) {
      console.error('WS parse error:', err);
    }
  };

  ws.onclose = () => {
    setTimeout(connectWs, 2000);
  };
}

connectWs();
