const els = {
  hudTitle: document.getElementById('hudTitle'),
  liveDot: document.getElementById('liveDot'),
  rankText: document.getElementById('rankText'),
  avatarFrame: document.getElementById('avatarFrame'),
  avatarRankTag: document.getElementById('avatarRankTag'),
  playerAvatar: document.getElementById('playerAvatar'),
  playerInitials: document.getElementById('playerInitials'),
  playerName: document.getElementById('playerName'),
  modeIcon: document.getElementById('modeIcon'),
  playerMode: document.getElementById('playerMode'),
  metaDivider: document.getElementById('metaDivider'),
  playerPoints: document.getElementById('playerPoints'),
  queueCountSlot: document.getElementById('queueCountSlot'),
  queueSub: document.getElementById('queueSub'),
  nextRow: document.getElementById('nextRow'),
  nextList: document.getElementById('nextList'),
  alertToast: document.getElementById('alertToast'),
  alertProgress: document.getElementById('alertProgress'),
  alertAvatar: document.getElementById('alertAvatar'),
  alertInitials: document.getElementById('alertInitials'),
  alertName: document.getElementById('alertName'),
  alertPoints: document.getElementById('alertPoints'),
  alertMeta: document.getElementById('alertMeta')
};

const MODE_ICONS = {
  bullet: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/></svg>',
  blitz: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>',
  rapid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12M6 22h12M7 2v4a5 5 0 0 0 10 0V2M7 22v-4a5 5 0 0 1 10 0v4"/></svg>'
};

const countSlot = new SlotCounter(els.queueCountSlot, 44);
countSlot.setValue(0, true);

let alertTimer = null;
let firstRender = true;

function getInitials(name) {
  const parts = String(name || '?').replace(/^@+/, '').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] || '?').slice(0, 2).toUpperCase();
}

function formatAmount(value, source) {
  const num = Number(value) || 0;
  if (source === 'sociabuzz') return `${num}k`;
  return `${num} koin`;
}

function setAvatar(imgEl, fallbackEl, url, name) {
  fallbackEl.textContent = getInitials(name);
  if (url) {
    imgEl.src = url;
    imgEl.hidden = false;
    fallbackEl.hidden = true;
    imgEl.onerror = () => {
      imgEl.removeAttribute('src');
      imgEl.hidden = true;
      fallbackEl.hidden = false;
    };
  } else {
    imgEl.removeAttribute('src');
    imgEl.hidden = true;
    fallbackEl.hidden = false;
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderState(state) {
  const { queue = [], config = {}, modes = {} } = state;

  els.hudTitle.textContent = (config.title || 'vip mabar').toLowerCase();
  countSlot.setValue(queue.length, firstRender);
  firstRender = false;
  els.queueCountSlot.classList.toggle('has-queue', queue.length > 0);

  if (queue.length === 0) {
    els.liveDot.classList.add('idle');
    els.rankText.textContent = 'Standby';
    els.rankText.classList.remove('active');
    els.avatarFrame.classList.add('idle');
    els.avatarRankTag.hidden = true;
    setAvatar(els.playerAvatar, els.playerInitials, '', 'VP');
    els.playerName.textContent = 'Slot VIP Kosong';
    els.modeIcon.hidden = true;
    els.playerMode.textContent = 'Min 3 koin / Rp3.000';
    els.playerMode.classList.remove('active');
    els.metaDivider.hidden = true;
    els.playerPoints.hidden = true;
    els.queueSub.textContent = 'kosong';
    els.nextRow.hidden = true;
    return;
  }

  const first = queue[0];
  els.liveDot.classList.remove('idle');
  els.rankText.textContent = 'Sedang Main';
  els.rankText.classList.add('active');
  els.avatarFrame.classList.remove('idle');
  els.avatarRankTag.hidden = false;

  const labelName = first.username ? `@${first.username}` : first.displayName;
  setAvatar(els.playerAvatar, els.playerInitials, first.avatarUrl, first.displayName);
  els.playerName.textContent = labelName;

  const modeObj = first.activeMode ? modes[first.activeMode] : null;
  if (modeObj) {
    els.modeIcon.innerHTML = MODE_ICONS[modeObj.id] || '';
    els.modeIcon.hidden = !MODE_ICONS[modeObj.id];
    els.playerMode.textContent = modeObj.label;
    els.playerMode.classList.add('active');
  } else {
    els.modeIcon.hidden = true;
    els.playerMode.textContent = 'Pilih mode';
    els.playerMode.classList.remove('active');
  }

  els.metaDivider.hidden = false;
  els.playerPoints.hidden = false;
  els.playerPoints.textContent = formatAmount(first.points, first.lastSource);

  const waitingOthers = Math.max(0, queue.length - 1);
  els.queueSub.textContent = waitingOthers === 0 ? 'giliran #1' : `+${waitingOthers} tunggu`;

  if (config.showNextList && waitingOthers > 0) {
    const limit = Math.max(1, Math.min(4, Number(config.nextListCount) || 3));
    const upcoming = queue.slice(1, 1 + limit);
    els.nextList.innerHTML = upcoming
      .map((item, i) => {
        const name = item.username ? `@${item.username}` : item.displayName;
        return `<span class="next-item"><span class="next-rank">#${i + 2}</span><span class="next-name">${escapeHtml(name)}</span></span>`;
      })
      .join('');
    els.nextRow.hidden = false;
  } else {
    els.nextRow.hidden = true;
  }
}

function showContributionAlert(payload, config) {
  if (!config || config.showAlerts === false || !payload) return;

  const duration = Number(config.alertDurationMs) || 4500;
  const sourceLabel = payload.source === 'tiktok'
    ? 'TikTok Gift'
    : payload.source === 'sociabuzz'
      ? 'SociaBuzz'
      : 'VIP Manual';

  const displayName = payload.username ? `@${payload.username}` : payload.displayName;
  setAvatar(els.alertAvatar, els.alertInitials, payload.avatarUrl, payload.displayName);
  els.alertName.textContent = displayName;
  els.alertPoints.textContent = `+${formatAmount(payload.pointsAdded, payload.source)}`;

  const totalFmt = formatAmount(payload.totalPoints, payload.source);
  const statusText = payload.inQueue
    ? `Total ${totalFmt} · ${sourceLabel}`
    : `Saldo ${totalFmt} / min 3 · ${sourceLabel}`;
  els.alertMeta.textContent = payload.note ? `${payload.note} · ${statusText}` : statusText;

  els.alertToast.classList.add('visible');

  // Reset and run draining progress bar
  els.alertProgress.style.transition = 'none';
  els.alertProgress.style.transform = 'scaleX(1)';
  void els.alertProgress.offsetWidth;
  els.alertProgress.style.transition = `transform ${duration}ms linear`;
  els.alertProgress.style.transform = 'scaleX(0)';

  if (alertTimer) clearTimeout(alertTimer);
  alertTimer = setTimeout(() => {
    els.alertToast.classList.remove('visible');
  }, duration);
}

function connectWs() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${protocol}//${location.host}/ws`);

  ws.onmessage = (evt) => {
    try {
      const msg = JSON.parse(evt.data);
      if (msg.state) renderState(msg.state);
      if (msg.type === 'contribution') {
        showContributionAlert(msg.payload, msg.state?.config);
      }
    } catch (err) {
      console.error('WS parse error:', err);
    }
  };

  ws.onclose = () => {
    setTimeout(connectWs, 2000);
  };
}

connectWs();
