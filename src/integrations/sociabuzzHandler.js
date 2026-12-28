const { IDR_PER_POINT } = require('../config/defaults');

function handleSociaBuzzWebhook(store, req, body) {
  const expectedToken = (store.state.config.sociabuzzToken || '').trim();
  if (expectedToken) {
    const incomingToken = req.headers['x-callback-token'] || body.token || '';
    if (incomingToken !== expectedToken) {
      return { status: 401, body: { ok: false, error: 'Invalid SociaBuzz webhook token' } };
    }
  }

  const rawAmount = Number(
    body.amount_settled ?? body.amount_raw ?? body.amount ?? body.nominal ?? 0
  );
  const points = Math.floor(rawAmount / IDR_PER_POINT);

  if (points <= 0) {
    return {
      status: 200,
      body: { ok: true, ignored: true, reason: 'Nominal di bawah Rp1.000' }
    };
  }

  const supporter = String(
    body.supporter || body.supporter_name || body.name || 'Donatur'
  ).trim();
  const message = String(body.message || body.note || '').trim();

  const entry = store.addContribution({
    username: supporter,
    displayName: supporter,
    avatarUrl: body.avatarUrl || '',
    points,
    source: 'sociabuzz',
    note: message || `Rp${rawAmount.toLocaleString('id-ID')}`
  });

  return { status: 200, body: { ok: true, pointsAdded: points, entry } };
}

module.exports = { handleSociaBuzzWebhook };
