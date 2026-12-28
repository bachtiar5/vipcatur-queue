const cache = new Map();

async function resolveTikTokAvatar(username) {
  const clean = String(username || '').trim().replace(/^@+/, '');
  if (!clean || /\s/.test(clean)) return '';

  const key = clean.toLowerCase();
  if (cache.has(key)) return cache.get(key);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(`https://www.tiktok.com/@${encodeURIComponent(clean)}`, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!res.ok) {
      cache.set(key, '');
      return '';
    }
    const html = await res.text();
    const match =
      html.match(/"avatarMedium":"([^"]+)"/) ||
      html.match(/"avatarThumb":"([^"]+)"/) ||
      html.match(/property="og:image"\s+content="([^"]+)"/);

    let url = match ? match[1] : '';
    if (url) {
      url = url.replace(/\\u002F/g, '/').replace(/&amp;/g, '&');
    }
    cache.set(key, url);
    return url;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { resolveTikTokAvatar };
