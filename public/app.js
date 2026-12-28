'use strict';
/* CAReM front-end. It only DISPLAYS state and sends user actions; all balances, limits,
   timers, rewards and wheel results are decided by the server. */
(() => {
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  const qs = new URLSearchParams(location.search);
  const devId = qs.get('dev'); // only works when the server runs with DEV_MODE=1
  const $ = (id) => document.getElementById(id);
  const LANGS = ['en', 'fa', 'ar', 'ru'];

  if (tg) { try { tg.ready(); tg.expand(); } catch { /* ignore */ } }

  // ───────── device identity (anti multi-account) ─────────
  // The id is mirrored in 4 independent stores and restored from whichever survives, so clearing
  // one of them (e.g. site data) does not reset it. Plus a hardware fingerprint the server also checks.
  let deviceId = '', fingerprint = '';
  const withTimeout = (p, ms = 1500) => Promise.race([p, new Promise((r) => setTimeout(() => r(''), ms))]);
  const tgStores = () => {
    const out = [];
    try { if (tg && tg.isVersionAtLeast && tg.isVersionAtLeast('9.0')) { if (tg.DeviceStorage) out.push(tg.DeviceStorage); if (tg.SecureStorage) out.push(tg.SecureStorage); } } catch { /* ignore */ }
    return out;
  };
  const idbOpen = () => new Promise((res, rej) => { const r = indexedDB.open('karem', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const idbGet = async () => { try { const d = await idbOpen(); return await new Promise((res) => { const q = d.transaction('kv').objectStore('kv').get('device'); q.onsuccess = () => res(q.result || ''); q.onerror = () => res(''); }); } catch { return ''; } };
  const idbSet = async (v) => { try { const d = await idbOpen(); d.transaction('kv', 'readwrite').objectStore('kv').put(v, 'device'); } catch { /* ignore */ } };
  const cookieGet = () => { const m = document.cookie.match(/(?:^|; )karem_device=([^;]+)/); return m ? decodeURIComponent(m[1]) : ''; };
  const cookieSet = (v) => { try { document.cookie = `karem_device=${encodeURIComponent(v)};max-age=63072000;path=/;SameSite=None;Secure`; } catch { /* ignore */ } };
  const tgGet = (st) => new Promise((res) => { try { st.getItem('karem_device', (e, v) => res(e ? '' : v || '')); } catch { res(''); } });

  async function loadDeviceId() {
    const found = [];
    try { found.push(localStorage.getItem('karem_device') || ''); } catch { /* ignore */ }
    found.push(cookieGet(), await withTimeout(idbGet()));
    for (const st of tgStores()) found.push(await withTimeout(tgGet(st)));
    let id = found.find((x) => x && /^[\w-]{8,100}$/.test(x)) || '';
    if (!id) id = crypto.randomUUID ? crypto.randomUUID() : (String(Math.random()).slice(2) + Date.now());
    try { localStorage.setItem('karem_device', id); } catch { /* ignore */ }
    cookieSet(id); idbSet(id);
    for (const st of tgStores()) { try { st.setItem('karem_device', id, () => {}); } catch { /* ignore */ } }
    return id;
  }
  async function computeFingerprint() {
    const parts = [navigator.platform, navigator.hardwareConcurrency, navigator.deviceMemory, navigator.maxTouchPoints, (navigator.languages || []).join(','),
      screen.width + 'x' + screen.height + 'x' + (window.devicePixelRatio || 1), screen.colorDepth, Intl.DateTimeFormat().resolvedOptions().timeZone];
    try {
      const c = document.createElement('canvas'); c.width = 200; c.height = 40; const x = c.getContext('2d');
      x.textBaseline = 'top'; x.font = '16px Arial'; x.fillStyle = '#f60'; x.fillRect(10, 5, 80, 20); x.fillStyle = '#069'; x.fillText('KAReM \u2605 fp 1.0', 4, 8);
      parts.push(c.toDataURL().slice(-120));
      const gl = document.createElement('canvas').getContext('webgl'); const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) parts.push(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL), gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    } catch { /* ignore */ }
    const str = parts.join('|');
    try { const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)); return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
    catch { return str.slice(0, 190); }
  }

  let S = null;                // last server state
  let offset = 0;              // serverNow - clientNow
  let lang = 'en';
  const ui = {};               // transient per-task UI: {sessionId, readyAt, msg, cls}
  const cards = {};            // task key -> element refs
  let pendingClaim = null;
  let wheelRot = 0, spinning = false, wheelDrawn = false, wheelSig = '';
  const srvNow = () => Date.now() + offset;

  // ───────── i18n ─────────
  const tr = (key, p) => {
    let s = (window.I18N[lang] && window.I18N[lang][key]) || window.I18N.en[key] || key;
    if (p) for (const k in p) s = s.split('{' + k + '}').join(String(p[k]));
    return s;
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  // floor (not round) to 2 decimals so the shown balance is always withdrawable
  const fmt = (m) => (Math.floor(m / 10) / 100).toFixed(2).replace(/\.?0+$/, '') || '0';
  const hms = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); const p = (n) => String(n).padStart(2, '0'); return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`; };

  function applyLang(l) {
    lang = LANGS.includes(l) ? l : 'en';
    try { localStorage.setItem('karem_lang', lang); } catch { /* ignore */ }
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' || lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach((e) => { e.textContent = tr(e.dataset.i18n); });
    document.querySelectorAll('[data-i18n-aria]').forEach((e) => e.setAttribute('aria-label', tr(e.dataset.i18nAria)));
    $('langSelect').value = lang;
    renderAll();
  }
  function detectLang() {
    try { const s = localStorage.getItem('karem_lang'); if (LANGS.includes(s)) return s; } catch { /* ignore */ }
    const c = ((tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.language_code) || navigator.language || 'en').slice(0, 2);
    return LANGS.includes(c) ? c : 'en';
  }

  // ───────── API ─────────
  function authHeader() {
    if (tg && tg.initData) return 'tma ' + tg.initData;
    if (devId) return 'dev ' + devId;
    return '';
  }
  async function api(path, body) {
    let res;
    try {
      res = await fetch(path, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', Authorization: authHeader(), 'X-Device': deviceId, 'X-FP': fingerprint },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch { const e = new Error('NETWORK'); e.code = 'NETWORK'; throw e; }
    let data = {};
    try { data = await res.json(); } catch { /* ignore */ }
    if (!res.ok) { const e = new Error(data.error || 'UNKNOWN'); e.code = data.error || 'UNKNOWN'; e.data = data; throw e; }
    return data;
  }
  const errText = (e) => tr('e_' + (e && e.code ? e.code : 'UNKNOWN'));
  const haptic = (t) => { try { tg && tg.HapticFeedback && tg.HapticFeedback.notificationOccurred(t); } catch { /* ignore */ } };

  function openUrl(url) {
    if (!url) return;
    const sameOrigin = url.startsWith(location.origin + '/');
    if (!/^https:\/\//i.test(url) && !sameOrigin) return;
    if (sameOrigin && url.includes('/ad.html')) url += '&l=' + lang;
    if (tg && /^https:\/\/t\.me\//i.test(url) && tg.openTelegramLink) tg.openTelegramLink(url);
    else if (tg && tg.openLink) tg.openLink(url);
    else window.open(url, '_blank', 'noopener');
  }

  // ───────── state ─────────
  function applyState(s) {
    S = s; offset = s.now - Date.now();
    syncCards(); setupTads(); renderAdsg(); renderGiga();
    const wsig = JSON.stringify(s.config.wheel); if (wsig !== wheelSig) { wheelSig = wsig; drawWheel(); wheelDrawn = true; }
    renderAll();
  }
  function renderAll() {
    if (!S) return;
    $('userBalance').textContent = fmt(S.balance);
    $('userCoins').textContent = String(S.coins || 0);
    if (!$('coinBadgeIco').firstChild && window.LotteryArt) { $('coinBadgeIco').append(LotteryArt.coin(18)); $('lotCoinIco').append(LotteryArt.coin(20)); }
    $('walletBalance').textContent = fmt(S.balance) + ' ⭐';
    $('dailyRewardBadge').textContent = '⭐ ' + fmt(S.daily.reward + (S.daily.bonus || 0));
    renderStreak(); renderAnn(); { const o = S.config.order; $('orderBtn').classList.toggle('hidden', !o); if (o && !ordChecked) { ordChecked = true; checkOrderDot(); } }
    renderPartners();
    { const d = S.daily; $('streakLine').textContent = d.streakOn === false ? '' : d.streak ? tr('streakLine', { n: d.streak, b: fmt(d.bonus || 0) }) : tr('streakStart');
      $('notifRow').classList.toggle('hidden', !S.config.notifAvail); $('notifChk').checked = !S.notifOff; }
    $('refDesc').innerHTML = rich(tr('refDesc', { n: S.config.refAdsNeeded, b: fmt(S.config.refBonus), p: S.config.refPct }));
    $('refCountText').innerHTML = rich(tr('refCount', { n: S.refs.count, a: S.refs.active }));
    $('refLinkInput').value = S.refs.link || tr('refNoLink');
    $('minWithdraw').innerHTML = rich(tr('minWithdraw', { n: fmt(S.config.minWithdraw) }));
    $('withdrawAmount').min = fmt(S.config.minWithdraw);
    { const sp = S.config.support || {}; $('payEta').textContent = sp.etaH ? tr('payEta', { h: sp.etaH }) : ''; }
    $('userRank').textContent = S.league.rank ? '#' + S.league.rank : '—';
    $('userScore').textContent = fmt(S.league.score);
    $('capRewardText').textContent = tr('capRewardHint', { n: fmt(S.config.captchaReward) });
    renderLeagueTimer();
    renderWheelState();
    renderLottery();
    renderWithdrawals(); syncPayoutOptions();
    tick();
    $('authSection').classList.toggle('show', !!S.captchaRequired && !!pendingClaim);
  }

  // ───────── task cards ─────────
  const stayTxt = (h) => (h % 24 === 0 ? (h === 24 ? tr('stayD1') : tr('stayD', { n: h / 24 })) : (h === 1 ? tr('stayH1') : tr('stayH', { n: h })));
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function syncCards() {
    for (const k of Object.keys(cards)) if (!S.tasks[k]) { cards[k].wrap.remove(); delete cards[k]; delete ui[k]; } // task removed / disabled by the admin
    for (const key of Object.keys(S.tasks)) {
      if (cards[key]) continue;
      const t = S.tasks[key];
      const wrap = el('div', 'task-wrap');
      const limit = el('div', 'task-limit-info'); limit.setAttribute('role', 'status');
      const card = el('div', 'card');
      const head = el('div', 'channel-info');
      const name = el('span', 'channel-name');
      const badge = el('span', 'reward-badge');
      head.append(name, badge);
      const play = el('button', 'play-box'); play.type = 'button';
      const claim = el('button'); claim.type = 'button'; claim.classList.add('hidden');
      const guide = el('div', 'task-guide');
      const msg = el('div', 'channel-status-msg'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
      const pic = el('img', 'task-img hidden'); pic.alt = ''; pic.decoding = 'async'; pic.loading = 'lazy'; pic.addEventListener('error', () => pic.classList.add('hidden'));
      const openB = el('button', 'open-ch hidden'); openB.type = 'button';
      pic.addEventListener('click', () => { if (pic.src) showPic(pic.src); });
      card.append(pic, head, play, openB, claim, guide, msg);
      wrap.append(limit, card);
      if (t.type === 'ad') $('home-sec-ads').insertBefore(wrap, $('adsgBox')); else $('home-sec-sub').append(wrap); // the Adsgram / sponsored boxes stay at the end of the Ads section
      play.addEventListener('click', () => startTask(key));
      openB.addEventListener('click', () => { const u2 = S && S.tasks[key] && S.tasks[key].url; if (u2) openUrl(u2); }); // after completion: just open the channel, no reward
      claim.addEventListener('click', () => claimTask(key));
      cards[key] = { wrap, limit, name, badge, card, pic, openB, play, claim, guide, msg, type: t.type, n: Number(key.replace(/\D/g, '')) };
    }
  }
  // time spent OUTSIDE this app after tapping a partner card (persisted: Telegram may close the mini app meanwhile)
  const PA_KEY = 'carem_pa';
  const paGet = () => { try { return JSON.parse(localStorage.getItem(PA_KEY) || 'null'); } catch { return null; } };
  const paSet = (p) => { try { if (p) localStorage.setItem(PA_KEY, JSON.stringify(p)); else localStorage.removeItem(PA_KEY); } catch { /* ignore */ } };
  function paHide() { const p = paGet(); if (p && !p.hiddenAt) { p.hiddenAt = Date.now(); paSet(p); } }
  function paShow() { const p = paGet(); if (p && p.hiddenAt) { p.away = (p.away || 0) + Math.max(0, Date.now() - p.hiddenAt); p.hiddenAt = 0; p.beat = Date.now(); paSet(p); } }
  { // app was closed/killed while away → count the gap since the last heartbeat / hide
    const p = paGet(); if (p) { const from = p.hiddenAt || p.beat || p.t0; p.away = (p.away || 0) + Math.max(0, Date.now() - from); p.hiddenAt = 0; p.beat = Date.now(); paSet(p); }
    document.addEventListener('visibilitychange', () => (document.hidden ? paHide() : paShow()));
    window.addEventListener('pagehide', paHide);
    if (tg && tg.onEvent) { try { tg.onEvent('deactivated', paHide); tg.onEvent('activated', paShow); } catch { /* ignore */ } }
    setInterval(() => { if (document.hidden) return; const q2 = paGet(); if (q2 && !q2.hiddenAt) { q2.beat = Date.now(); paSet(q2); } }, 3000);
  }
  function renderPartners() {
    const all = (S.config && S.config.partners) || []; const list = all.filter((p) => !p.hidden); const box = $('partnersBox'); if (!box) return;
    const tb = $('partnersTab'); if (tb) { tb.classList.toggle('hidden', !all.length); if (!all.length && tb.classList.contains('active')) document.querySelector('.section-toggle-btn[data-sec="ads"]').click(); }
    const sig = JSON.stringify(list) + all.length; if (box.dataset.sig === sig) return; box.dataset.sig = sig;
    const host = $('partnersList'); host.replaceChildren();
    if (!list.length && all.length) host.append(el('div', 'hint small sub-empty', tr('noNewTasks')));
    for (const p of list) {
      const b = el('button', 'partner-card'); b.type = 'button';
      if (p.img) { const im = el('img', 'partner-ico'); im.alt = ''; im.src = '/img/app-' + p.id + '?v=' + p.img; im.addEventListener('error', () => im.remove()); b.append(im); }
      else b.append(el('span', 'partner-ico ph', '🎮'));
      const tx = el('span', 'partner-txt'); tx.append(el('b', '', p.name)); if (p.desc) tx.append(el('small', '', p.desc));
      b.append(tx);
      if (p.reward > 0 && p.st !== 2) { const bd = el('span', 'reward-badge' + (p.rewardType === 'coins' ? ' coin' : '')); bd.textContent = (p.rewardType === 'coins' ? '🪙 ' + p.reward : '⭐ ' + fmt(p.reward)); b.append(bd); }
      else if (p.st === 2) b.append(el('span', 'partner-done', '✅'));
      b.append(el('span', 'ob-go', '›'));
      b.addEventListener('click', () => { const cur = paGet(); if (p.st !== 2 && !(cur && cur.id === p.id)) paSet({ id: p.id, t0: Date.now(), beat: Date.now(), away: 0, hiddenAt: 0 }); openUrl(p.url); /* open straight away, inside the tap (Telegram can ignore links opened after an await) */ api('/api/partner/' + p.id + '/click', {}).then((r) => { if (r.state) applyState(r.state); }).catch(() => { /* ignore */ }); });
      const wrapP = el('div', 'partner-wrap'); wrapP.append(b);
      if (p.reward > 0 && p.st !== 2) wrapP.append(el('div', 'hint small partner-hint', tr('partnerHint', { n: p.minSec })));
      if (p.reward > 0 && p.st === 1) {
        const cb = el('button', 'btn-green partner-claim', tr('partnerClaim')); cb.type = 'button';
        cb.addEventListener('click', async () => { cb.disabled = true; try { const cur = paGet(); const r = await api('/api/partner/' + p.id + '/claim', { awayMs: cur && cur.id === p.id ? Math.round((cur.away || 0) + (cur.hiddenAt ? Date.now() - cur.hiddenAt : 0)) : 0 }); paSet(null); applyState(r.state); toast(tr('partnerGot')); } catch (e) { toast(['TOO_EARLY', 'NOT_AWAY', 'NOT_VISITED'].includes(e && e.code) ? tr('partnerNeed', { n: p.minSec }) : errText(e)); cb.disabled = false; } });
        wrapP.append(cb);
      }
      host.append(wrapP);
    }
  }
  function updateSubEmpty() {
    const sec = $('home-sec-sub'); if (!sec) return; let m = $('subEmpty');
    const subs = Object.values(cards).filter((c) => c.type === 'sub'); const shown = subs.some((c) => !c.wrap.classList.contains('hidden'));
    if (!m) { m = el('div', 'hint small sub-empty'); m.id = 'subEmpty'; sec.append(m); }
    m.textContent = tr('noNewTasks'); m.classList.toggle('hidden', shown || !subs.length);
  }
  function showPic(src) { // tap a channel image → full-size overlay
    const ov = el('div', 'pic-overlay'); const im = el('img'); im.src = src; im.alt = ''; ov.append(im);
    ov.addEventListener('click', () => ov.remove()); document.body.append(ov);
  }
  function setMsg(key, cls, text) { ui[key] = ui[key] || {}; ui[key].cls = cls; ui[key].msg = text; }

  function refreshCard(key) {
    const c = cards[key]; if (!c || !S) return;
    const t = S.tasks[key]; const u = ui[key] || {}; const now = srvNow();
    c.name.textContent = c.type === 'sub' && t.title ? t.title : tr(c.type === 'ad' ? 'adName' : 'subName', { n: c.n });
    if (c.imgV !== (t.img || 0)) { c.imgV = t.img || 0; if (c.imgV) { c.pic.src = '/img/task-' + key + '?v=' + c.imgV; c.pic.classList.remove('hidden'); } else { c.pic.removeAttribute('src'); c.pic.classList.add('hidden'); } }
    const coins = t.rewardType === 'coins'; const sig = (coins ? 'c' : 's') + t.reward;
    if (c.badgeSig !== sig) { // reward badge: ⭐ for star tasks, coin icon + teal frame for coin tasks
      c.badgeSig = sig; c.badge.replaceChildren(); c.badge.classList.toggle('coin', coins); c.card.classList.toggle('coin-card', coins);
      if (coins && window.LotteryArt) { c.badge.append(LotteryArt.coin(16), document.createTextNode(String(t.reward))); } else c.badge.textContent = '⭐ ' + fmt(t.reward);
    }
    c.guide.textContent = (c.type === 'sub' && t.desc ? t.desc + '\n' : '') + tr(c.type === 'ad' ? (t.click ? 'guideAdClick' : 'guideAd') : 'guideSub') + (c.type === 'sub' && t.stay > 0 ? ' ' + tr('guideStay', { t: stayTxt(t.stay) }) : '');
    const limited = c.type === 'ad' && t.resetAt > now;
    c.wrap.classList.toggle('hidden', !!t.hidden); // completed long enough ago → out of the list (server keeps tracking membership)
    c.openB.classList.toggle('hidden', !(c.type === 'sub' && t.done && t.url)); c.openB.textContent = tr('openChannel');
    updateSubEmpty();
    // limit label
    if (c.type === 'ad') {
      c.limit.textContent = limited ? tr('timeLeft', { t: hms(t.resetAt - now) }) : tr('remaining', { n: Math.max(0, t.max - t.count), m: t.max });
      c.limit.classList.remove('hidden');
    } else c.limit.classList.add('hidden');
    // play button
    const idle = tr(c.type === 'ad' ? 'play' : 'join');
    let label = idle, disabled = false;
    if (!t.available) { label = tr('soon'); disabled = true; }
    else if (t.done) { label = tr('completed'); disabled = true; }
    else if (limited) { label = idle; disabled = true; }
    else if (u.cooldownUntil > Date.now()) { label = tr('wait', { s: Math.ceil((u.cooldownUntil - Date.now()) / 1000) }); disabled = true; }
    else if (u.sessionId) { label = tr('opened'); disabled = true; }
    c.play.textContent = label; c.play.classList.toggle('disabled', disabled); c.play.disabled = disabled;
    // claim button
    if (u.sessionId && !t.done) {
      c.claim.classList.remove('hidden');
      const left = Math.ceil((u.readyAt - Date.now()) / 1000);
      if (left > 0) { c.claim.disabled = true; c.claim.textContent = tr('wait', { s: left }); }
      else {
        c.claim.disabled = !!u.busy; c.claim.textContent = tr(c.type === 'ad' ? 'claimAd' : 'claimSub');
        if (!u.readyShown) { u.readyShown = true; setMsg(key, 'ok', tr('ready')); }
      }
    } else c.claim.classList.add('hidden');
    c.msg.className = 'channel-status-msg' + (u.cls ? ' ' + u.cls : '');
    c.msg.textContent = u.msg || '';
  }

  async function startTask(key) {
    const u = ui[key] = { };
    try {
      const r = await api('/api/task/start', { task: key });
      applyState(r.state);
      Object.assign(u, { sessionId: r.sessionId, readyAt: Date.now() + r.waitSec * 1000 + 400 });
      setMsg(key, 'warn', tr('opened'));
      openUrl(r.url);
    } catch (e) { setMsg(key, 'err', errText(e)); if (e.code === 'LIMIT' && S) refreshState(); }
    refreshCard(key);
  }
  async function claimTask(key) {
    const u = ui[key]; if (!u || !u.sessionId || u.busy) return;
    u.busy = true; refreshCard(key);
    try {
      const r = await api('/api/task/claim', { sessionId: u.sessionId });
      ui[key] = { cooldownUntil: Date.now() + S.config.waitSec * 1000 + 300 }; setMsg(key, r.halved ? 'warn' : 'ok', tr(r.coins ? (r.halved ? 'claimedHalfCoins' : 'claimedCoins') : (r.halved ? 'claimedHalf' : 'claimed'), { n: r.coins ? r.reward : fmt(r.reward) })); haptic('success');
      { const st = (S.tasks[key] || {}).stay; if (st > 0) ui[key].msg += ' ' + tr('stayClaimed', { t: stayTxt(st) }); }
      applyState(r.state);
    } catch (e) {
      u.busy = false;
      if (e.code === 'CAPTCHA_REQUIRED') { pendingClaim = key; setMsg(key, 'warn', tr('capDesc')); showCaptcha(); }
      else if (e.code === 'TOO_EARLY') { u.readyAt = Date.now() + (e.data.retryMs || 1000) + 300; u.readyShown = false; setMsg(key, 'err', errText(e)); }
      else { if (['BAD_SESSION', 'EXPIRED', 'NOT_CONFIGURED', 'ALREADY_DONE', 'LIMIT'].includes(e.code)) { ui[key] = {}; refreshState(); } setMsg(key, 'err', errText(e)); haptic('error'); }
    }
    refreshCard(key);
  }
  // sponsored TADS widget: shown only when a widget id is set in the admin panel. Clicks are rewarded by the server (TADS webhook), never by this page.
  let tadsState = '';
  function setupTads() {
    const cfg = S && S.tads; const box = $('tadsBox'); if (!box) return;
    if (!cfg) { box.classList.add('hidden'); return; }
    $('tadsNote').textContent = cfg.coins > 0 ? tr('tadsNote', { n: cfg.coins }) : '';
    if (tadsState === cfg.id + '|' + cfg.debug + '|' + cfg.test) return; tadsState = cfg.id + '|' + cfg.debug + '|' + cfg.test;
    const st = $('tadsStatus'); const dbg = !!cfg.debug; // debug mode (admin setting): keep the box visible and say why no ad is shown
    const say = (m) => { st.textContent = dbg ? m : ''; };
    const fail = (why) => { if (dbg) { box.classList.remove('hidden'); say('TADS: ' + why); } else box.classList.add('hidden'); };
    if (dbg) { box.classList.remove('hidden'); say('TADS: loading…'); }
    document.addEventListener('securitypolicyviolation', (e) => { if (dbg) { box.classList.remove('hidden'); say('TADS blocked by security policy: ' + e.blockedURI + ' (' + e.violatedDirective + ')'); } });
    const host = $('tadsHost'); host.replaceChildren(); const c = el('div'); c.id = 'tads-container-' + cfg.id; host.append(c);
    const keys = (o) => { try { return Object.keys(o || {}).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(o) || {})).filter((k) => k !== 'constructor').slice(0, 14).join(',') || '-'; } catch { return '?'; } };
    if (dbg && !window.__tadsFetchSpy) { // show what TADS' server answers when it refuses a request (status + body), to find out why
      window.__tadsFetchSpy = true; const of = window.fetch.bind(window);
      window.fetch = (...a) => of(...a).then((r) => { try { const u = String((a[0] && a[0].url) || a[0]); if (!r.ok && /tads/i.test(u)) r.clone().text().then((t) => say('TADS ' + r.status + ' from ' + u.replace(/^https?:\/\//, '').slice(0, 220) + ' → ' + t.slice(0, 200))).catch(() => {}); } catch { /* ignore */ } return r; });
    }
    const run = () => {
      try {
        say('TADS: script loaded, requesting ad…');
        const inst = window.tads.init({ widgetId: String(cfg.id), type: 'static', debug: !!cfg.test, // TADS test mode (sample ads, no real stats) is a separate admin switch
          onClickReward: () => setTimeout(refreshState, 3500),
          onAdsNotFound: () => fail('no ad available for this user right now') });
        // the SDK may return a controller (adsgram-style) or expose the methods on window.tads itself
        Promise.resolve(inst).then((ctrl) => {
          const c2 = [ctrl, inst, window.tads].find((o) => o && typeof o.loadAd === 'function');
          if (!c2) return fail('SDK has no loadAd. window.tads: [' + keys(window.tads) + '] init returned: [' + keys(ctrl) + ']');
          return Promise.resolve(c2.loadAd()).then(() => { box.classList.remove('hidden'); say(''); return typeof c2.showAd === 'function' ? c2.showAd() : undefined; });
        }).catch((e) => fail('ad request failed: ' + String((e && (e.message || e.error)) || e).slice(0, 120)));
      } catch (e) { fail('init error: ' + String((e && e.message) || e).slice(0, 120)); }
    };
    if (window.tads) return run();
    const sc = document.createElement('script'); sc.src = 'https://w.tads.me/widget.js'; sc.async = true; sc.onload = run; sc.onerror = () => fail('could not load https://w.tads.me/widget.js (blocked or offline)'); document.head.append(sc);
  }
  function openHelp() {
    const sp = (S.config && S.config.support) || {}; const nodes = [];
    const items = sp.faq && sp.faq.length ? sp.faq : [1, 2, 3, 4, 5, 6].map((i) => ({ q: tr('faq' + i + 'q'), a: tr('faq' + i + 'a', { h: sp.etaH || 48 }) }));
    items.forEach((it) => { const d = el('details', 'faq-item'); d.append(el('summary', '', it.q), el('p', '', it.a)); nodes.push(d); });
    if (sp.url) { const b = el('button', 'btn-orange faq-support', tr('contactSupport')); b.type = 'button'; b.addEventListener('click', () => openUrl(sp.url)); nodes.push(b); }
    openLotModal(tr('helpBtn'), nodes);
  }
  if ($('notifChk')) $('notifChk').addEventListener('change', async (e) => { try { applyState((await api('/api/notif', { off: !e.target.checked })).state); } catch { /* ignore */ } });

  // ---- in-app announcements (popup once per message + dismissible top banner) ----
  const annShown = {};
  const annPick = (m) => (m && (m[lang] || m.en)) || '';
  function annAct(a) {
    if (a.action === 'tab') switchTab(a.target === 'partners' ? 'home' : a.target);
    if (a.action === 'tab' && a.target === 'partners') { const b = document.querySelector('.section-toggle-btn[data-sec="partners"]'); if (b) b.click(); }
    else if (a.action === 'order') openOrder();
    else if (a.action === 'url' && a.url) openUrl(a.url);
  }
  function renderAnn() {
    const A = (S && S.config && S.config.ann) || {};
    const bn = $('annBanner'); const bs = A.banner;
    if (!bs) { bn.classList.add('hidden'); bn.replaceChildren(); delete annShown.banner; }
    else if (annShown.banner !== bs.ver || !bn.firstChild) {
      annShown.banner = bs.ver; bn.className = 'ann-banner ann-' + bs.type; bn.replaceChildren();
      const tx = el('div', 'ann-txt'); const ti = annPick(bs.title); if (ti) tx.append(el('b', '', ti)); if (annPick(bs.text)) tx.append(el('span', '', annPick(bs.text)));
      bn.append(tx);
      if (bs.action !== 'none' && annPick(bs.btn)) { const b = el('button', 'ann-btn', annPick(bs.btn)); b.type = 'button'; b.addEventListener('click', () => annAct(bs)); bn.append(b); }
      const x = el('button', 'ann-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', tr('annClose')); x.addEventListener('click', () => { bn.classList.add('hidden'); api('/api/ann/banner/close', { ver: bs.ver }).catch(() => {}); }); bn.append(x);
      api('/api/ann/banner/seen', { ver: bs.ver }).catch(() => {});
    }
    const ps = A.popup;
    if (ps && annShown.popup !== ps.ver && !$('lotModal').classList.contains('open')) {
      annShown.popup = ps.ver; const nodes = [];
      if (annPick(ps.text)) nodes.push(el('p', 'ann-pop-text', annPick(ps.text)));
      const close = () => { closeLotModal(); api('/api/ann/popup/close', { ver: ps.ver }).catch(() => {}); };
      if (ps.action !== 'none' && annPick(ps.btn)) { const b = el('button', 'btn-green', annPick(ps.btn)); b.type = 'button'; b.addEventListener('click', () => { close(); annAct(ps); }); nodes.push(b); }
      const ok = el('button', 'btn-orange', tr('annOk')); ok.type = 'button'; ok.addEventListener('click', close); nodes.push(ok);
      openLotModal('📣 ' + (annPick(ps.title) || ''), nodes); api('/api/ann/popup/seen', { ver: ps.ver }).catch(() => {});
    }
  }
  // ---- order page (full tab, opened from the 📣 header button) ----
  let orderSig = ''; let ordChecked = false;
  const ordSeen = () => { try { return +localStorage.getItem('carem_ord_seen') || 0; } catch { return 0; } };
  function openOrder() { switchTab('order'); renderOrderPage(); }
  function renderOrderPage() {
    const o = S.config.order || null; const root = $('orderPage'); if (!o || !root) return;
    const sig = JSON.stringify(o); if (sig === orderSig && root.firstChild) { loadMine(); return; } orderSig = sig;
    root.replaceChildren(); const nodes = [];
    if (o.intro) nodes.push(el('p', 'order-intro', o.intro));
    if (o.unit > 0) nodes.push(el('div', 'order-unit', tr('orderUnitLine', { n: +o.unit.toFixed(4) })));
    if (o.prices.length) { const ul = el('div', 'order-prices'); o.prices.forEach((p) => ul.append(el('div', 'order-price', p))); nodes.push(ul); }
    let editing = 0; // id of the order being edited (0 = new order)
    const form = el('form', 'order-form'); form.noValidate = true;
    const lab = (text, input) => { const l = el('label'); l.append(el('span', '', text), input); form.append(l); return input; };
    const kind = el('select', 'styled'); [['channel', tr('orderKindChannel')], ['group', tr('orderKindGroup')]].forEach(([v, n]) => { const op = el('option', '', n); op.value = v; kind.append(op); }); lab(tr('orderKind'), kind);
    const link = el('input'); link.type = 'text'; link.dir = 'ltr'; link.maxLength = 80; link.placeholder = '@channel_name'; link.autocomplete = 'off'; lab(tr('orderLink'), link);
    const qty = el('input'); qty.type = 'number'; qty.inputMode = 'numeric'; qty.min = String(o.min); qty.step = '1'; qty.value = String(o.min); qty.dir = 'ltr'; lab(tr('orderQty', { min: o.min }), qty);
    const contact = el('input'); contact.type = 'text'; contact.dir = 'ltr'; contact.maxLength = 80; contact.placeholder = '@username'; contact.autocomplete = 'off'; lab(tr('orderContactLbl'), contact);
    const note = el('textarea'); note.rows = 2; note.maxLength = 300; note.placeholder = tr('orderNotePh'); lab(tr('orderNoteLbl'), note);
    const total = el('div', 'order-total'); form.append(total);
    const calc = () => { const n = parseInt(qty.value, 10) || 0; total.textContent = o.unit > 0 && n > 0 ? tr('orderTotal', { n: +(Math.round(n * o.unit * 100) / 100).toFixed(2) }) : ''; };
    qty.addEventListener('input', calc); calc();
    const msg = el('div', 'channel-status-msg'); msg.setAttribute('role', 'status');
    const send = el('button', 'btn-green', tr('orderSubmit')); send.type = 'submit';
    const stopEdit = el('button', 'btn-orange hidden', tr('orderCancelEdit')); stopEdit.type = 'button';
    form.append(send, stopEdit, msg);
    const reset = () => { editing = 0; link.value = ''; note.value = ''; qty.value = String(o.min); send.textContent = tr('orderSubmit'); stopEdit.classList.add('hidden'); calc(); };
    stopEdit.addEventListener('click', reset);
    const mine = el('div', 'order-mine');
    async function loadMine() {
      try {
        const r = await api('/api/ad-orders'); mine.replaceChildren();
        const top = r.items.reduce((m, it) => Math.max(m, it.updated_at || 0), 0); try { if (top) localStorage.setItem('carem_ord_seen', String(top)); } catch { /* ignore */ } $('orderDot').classList.add('hidden');
        if (!r.items.length) return;
        mine.append(el('b', 'order-mine-h', tr('orderMine')));
        r.items.forEach((it) => {
          const row = el('div', 'order-mine-row'); row.append(el('span', '', `#${it.id} · ${it.link} · ${it.qty.toLocaleString('en-US')}`), el('span', 'order-st st-' + it.status, tr('orderSt_' + it.status))); mine.append(row);
          if (it.admin_note) mine.append(el('div', 'hint small', it.admin_note));
          if (it.canEdit || it.canCancel) {
            const act = el('div', 'order-acts');
            if (it.canEdit) { const eb = el('button', 'btn-orange', tr('orderEdit')); eb.type = 'button'; eb.addEventListener('click', () => { editing = it.id; kind.value = it.kind; link.value = it.link; qty.value = String(it.qty); note.value = it.note || ''; contact.value = it.contact || ''; send.textContent = tr('orderSave'); stopEdit.classList.remove('hidden'); calc(); form.scrollIntoView({ behavior: 'smooth' }); }); act.append(eb); }
            if (it.canCancel) { const cb = el('button', 'btn-orange', tr('orderCancel')); cb.type = 'button'; cb.addEventListener('click', async () => { if (!window.confirm(tr('orderCancelAsk'))) return; try { await api('/api/ad-order/' + it.id + '/cancel', {}); haptic('success'); loadMine(); } catch (er) { msg.className = 'channel-status-msg err'; msg.textContent = errText(er); } }); act.append(cb); }
            mine.append(act);
          }
        });
      } catch { /* ignore */ }
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); send.disabled = true; msg.className = 'channel-status-msg'; msg.textContent = '';
      const body = { kind: kind.value, link: link.value.trim(), qty: parseInt(qty.value, 10) || 0, note: note.value.trim(), contact: contact.value.trim() };
      try {
        await api(editing ? '/api/ad-order/' + editing + '/edit' : '/api/ad-order', body);
        msg.className = 'channel-status-msg ok'; msg.textContent = tr(editing ? 'orderSaved' : 'orderSent'); reset(); haptic('success'); loadMine();
      } catch (er) { msg.className = 'channel-status-msg err'; msg.textContent = errText(er); } finally { send.disabled = false; }
    });
    const mineCh = el('div', 'order-mine'); nodes.push(mineCh);
    nodes.push(form, mine, el('p', 'hint', tr('orderNote')));
    if (o.url) { const b = el('button', 'btn-orange faq-support', tr('orderContact')); b.type = 'button'; b.addEventListener('click', () => openUrl(o.url)); nodes.push(b); }
    const back = el('button', 'btn-orange order-back', tr('orderBack')); back.type = 'button'; back.addEventListener('click', () => switchTab('home'));
    root.append(back, ...nodes); loadMine();
    api('/api/my-channel-orders').then((r) => { if (!r.items.length) return; mineCh.append(el('b', 'order-mine-h', tr('chOrdersTitle'))); r.items.forEach((it) => mineCh.append(orderCard(it))); }).catch(() => { /* ignore */ });
  }
  // red dot on 📣 when one of my orders changed since I last opened the page
  async function checkOrderDot() {
    if (!S || !S.config.order) return;
    try { const r = await api('/api/ad-orders'); const top = r.items.reduce((m, it) => Math.max(m, it.updated_at || 0), 0); $('orderDot').classList.toggle('hidden', !(top > ordSeen())); } catch { /* ignore */ }
  }
  setInterval(() => { if (!document.hidden) checkOrderDot(); }, 90000);
  // progress card of a channel order (used for "my channel orders" and for the owner deep link)
  function orderCard(d) {
    const box = el('div', 'order-card'); box.append(el('b', '', d.channel));
    box.append(el('div', '', tr('chOrderProg', { done: d.done, target: d.target || '∞' })));
    box.append(el('div', 'order-st ' + (d.complete ? 'st-done' : d.active ? 'st-running' : 'st-rejected'), tr(d.complete ? 'chOrderDone' : d.active ? 'chOrderRun' : 'chOrderPaused')));
    if (d.stayHours > 0) box.append(el('div', 'hint small', d.stayFinal ? tr('chStayFinal', { t: stayTxt(d.stayHours) }) : d.stayEndsAt ? tr('chStayUntil', { t: stayTxt(d.stayHours), d: new Date(d.stayEndsAt).toLocaleDateString() }) : tr('chStayOnly', { t: stayTxt(d.stayHours) })));
    return box;
  }
  async function openOwnerOrder(token) { // deep link t.me/<bot>?startapp=o_<token>
    try { const d = await api('/api/order/' + encodeURIComponent(token)); openLotModal(tr('chOrdersTitle'), [orderCard(d)]); } catch { /* invalid or revoked link */ }
  }
  { const sp = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || ''; const m = /^o_([A-Za-z0-9_-]{8,64})$/.exec(sp); if (m) { let tries = 0; const iv = setInterval(() => { if (S) { clearInterval(iv); openOwnerOrder(m[1]); } else if (++tries > 40) clearInterval(iv); }, 500); } }
  $('orderBtn').addEventListener('click', openOrder);
  if ($('helpBtn')) $('helpBtn').addEventListener('click', () => { toggleModal(false); openHelp(); });
  const termsLink = $('termsLink');
  if (termsLink) termsLink.addEventListener('click', (e) => { if (tg && tg.openLink) { e.preventDefault(); tg.openLink(location.origin + '/terms.html'); } });
  async function refreshState() { try { applyState((await api('/api/state')).state); } catch { /* ignore */ } }

  // ───────── captcha ─────────
  async function showCaptcha() {
    $('authSection').classList.add('show'); $('captchaMsg').textContent = ''; $('captchaInput').value = '';
    try { const r = await api('/api/captcha'); $('captchaImg').src = 'data:image/svg+xml;utf8,' + encodeURIComponent(r.svg); }
    catch (e) { $('captchaMsg').textContent = errText(e); }
    $('authSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  async function submitCaptcha() {
    const answer = $('captchaInput').value.trim(); if (!answer) return;
    try {
      const r = await api('/api/captcha/verify', { answer });
      $('authSection').classList.remove('show'); applyState(r.state);
      if (r.reward > 0) toast(tr('capReward', { n: fmt(r.reward) }));
      const k = pendingClaim; pendingClaim = null;
      if (k) claimTask(k);
    } catch (e) { $('captchaMsg').textContent = errText(e); if (e.code === 'CAPTCHA_WRONG') showCaptcha().then(() => { $('captchaMsg').textContent = errText(e); }); }
  }

  // ───────── streak path (progress bar with reward markers) ─────────
  function renderStreak() {
    const d = S.daily; const box = $('streakPath'); box.replaceChildren();
    if (d.streakOn === false || !d.days || d.days.length < 2) return;
    const n = d.days.length; const claimable = d.nextAt <= srvNow();
    const cur = Math.min(n, claimable ? d.streak + 1 : d.streak); // the day we are on
    const done = claimable ? d.streak : cur; // days already collected
    const pos = (day) => ((day - 1) / (n - 1)) * 100;
    const bar = el('div', 'sp-bar'); const fill = el('div', 'sp-fill'); fill.style.width = Math.max(0, pos(Math.max(1, done))) + '%'; bar.append(fill); box.append(bar);
    const days = new Set([...(d.marks || []), n, cur]);
    [...days].sort((a, b) => a - b).forEach((day) => {
      const m = el('div', 'sp-m' + (day <= done ? ' on' : '') + (day === cur ? ' now' : ''), day === cur ? '🔥' : day === n ? '🎁' : String(day)); m.style.left = pos(day) + '%';
      m.append(el('b', '', '+' + fmt(d.days[day - 1]))); box.append(m);
    });
    const f = el('div', 'sp-fire', '🔥'); f.style.left = pos(Math.max(1, done)) + '%'; if (done >= 1) box.append(f);
  }

  // ───────── daily ─────────
  async function claimDaily() {
    $('dailyBtn').disabled = true;
    try {
      const r = await api('/api/daily', {});
      applyState(r.state); $('dailyStatus').className = 'channel-status-msg ok'; $('dailyStatus').textContent = tr('dailyClaimed', { n: fmt(r.reward) }); haptic('success');
    } catch (e) { $('dailyStatus').className = 'channel-status-msg err'; $('dailyStatus').textContent = errText(e); if (S) refreshState(); }
  }
  // ───────── Adsgram rewarded ad (server hands out a one-time token, pays after the ad finished) ─────────
  let adsgSdk = null; let adsgBusy = false;
  const adsgLoad = () => adsgSdk || (adsgSdk = new Promise((res, rej) => { if (window.Adsgram) return res(); const s = document.createElement('script'); s.src = 'https://sad.adsgram.ai/js/sad.min.js'; s.onload = res; s.onerror = () => { adsgSdk = null; rej(new Error('load')); }; document.head.append(s); }));
  function renderAdsg() {
    const cfg = S && S.adsg; const box = $('adsgBox'); if (!box) return;
    if (!cfg) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    $('adsgReward').textContent = cfg.rtype === 'coins' ? '🪙 ' + cfg.reward : '⭐ ' + fmt(cfg.reward);
    const left = cfg.nextAt - srvNow(); const b = $('adsgBtn');
    $('adsgInfo').textContent = tr('adsgLeft', { n: cfg.left, d: cfg.daily });
    if (adsgBusy) return;
    if (cfg.left <= 0) { b.disabled = true; b.textContent = tr('adsgDone'); }
    else if (left > 0) { b.disabled = true; b.textContent = tr('dailyIn', { t: hms(left) }); }
    else { b.disabled = false; b.textContent = tr('adsgBtn'); }
  }
  async function watchAdsg() {
    const cfg = S && S.adsg; if (!cfg || adsgBusy) return; adsgBusy = true; const b = $('adsgBtn'); const st = $('adsgStatus'); b.disabled = true; st.className = 'channel-status-msg'; st.textContent = '';
    const say = (m, cls) => { st.className = 'channel-status-msg ' + (cls || ''); st.textContent = m; };
    try {
      const { token } = await api('/api/adsgram/start', {});
      await adsgLoad();
      const ctrl = window.Adsgram.init(cfg.debug ? { blockId: String(cfg.id), debug: true, debugBannerType: 'RewardedVideo' } : { blockId: String(cfg.id) });
      let res; try { res = await ctrl.show(); } catch (r) { say(tr('adsgFail') + (cfg.debug && r ? ' [' + (r.description || r.state || JSON.stringify(r)) + ']' : ''), 'err'); return; }
      if (res && res.done === false) { say(tr('adsgFail'), 'err'); return; }
      const r = await api('/api/adsgram/claim', { token });
      applyState(r.state); haptic('success'); say(tr('adsgGot', { n: r.rtype === 'coins' ? r.reward + ' 🪙' : fmt(r.reward) + ' ⭐' }), 'ok');
    } catch (e) { say(e && e.code ? errText(e) : tr('adsgFail'), 'err'); if (S) refreshState(); } finally { adsgBusy = false; renderAdsg(); }
  }
  // ───────── GigaPub rewarded ad (server hands out a one-time token, pays after the ad finished) ─────────
  let gigaSdk = null; let gigaBusy = false;
  const gigaLoad = (id) => gigaSdk || (gigaSdk = new Promise((res, rej) => { if (window.showGiga) return res(); const s = document.createElement('script'); s.src = 'https://ad.gigapub.tech/script?id=' + encodeURIComponent(id); s.onload = res; s.onerror = () => { gigaSdk = null; rej(new Error('sdk')); }; document.head.append(s); }));
  function renderGiga() {
    const cfg = S && S.giga; const box = $('gigaBox'); if (!box) return;
    if (!cfg) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    $('gigaReward').textContent = cfg.rtype === 'coins' ? '🪙 ' + cfg.reward : '⭐ ' + fmt(cfg.reward);
    const left = cfg.nextAt - srvNow(); const b = $('gigaBtn');
    $('gigaInfo').textContent = tr('adsgLeft', { n: cfg.left, d: cfg.daily });
    if (gigaBusy) return;
    if (cfg.left <= 0) { b.disabled = true; b.textContent = tr('adsgDone'); }
    else if (left > 0) { b.disabled = true; b.textContent = tr('dailyIn', { t: hms(left) }); }
    else { b.disabled = false; b.textContent = tr('adsgBtn'); }
  }
  async function watchGiga() {
    const cfg = S && S.giga; if (!cfg || gigaBusy) return; gigaBusy = true; const b = $('gigaBtn'); const st = $('gigaStatus'); b.disabled = true; st.className = 'channel-status-msg'; st.textContent = '';
    const say = (m, cls) => { st.className = 'channel-status-msg ' + (cls || ''); st.textContent = m; };
    try {
      const { token } = await api('/api/giga/start', {});
      try { await gigaLoad(cfg.id); } catch (r) { say(tr('adsgFail') + (cfg.debug ? ' [sdk load failed]' : ''), 'err'); return; }
      if (typeof window.showGiga !== 'function') { say(tr('adsgFail') + (cfg.debug ? ' [showGiga missing]' : ''), 'err'); return; }
      try { await window.showGiga(); } catch (r) { say(tr('adsgFail') + (cfg.debug ? ' [' + ((r && (r.message || r.description || r.error || r.state)) || JSON.stringify(r) || 'rejected') + ']' : ''), 'err'); return; } // GigaPub resolves the promise only after the ad was watched
      const r = await api('/api/giga/claim', { token });
      applyState(r.state); haptic('success'); say(tr('adsgGot', { n: r.rtype === 'coins' ? r.reward + ' 🪙' : fmt(r.reward) + ' ⭐' }), 'ok');
    } catch (e) { say(e && e.code ? errText(e) : tr('adsgFail'), 'err'); if (S) refreshState(); } finally { gigaBusy = false; renderGiga(); }
  }
  function refreshDaily() {
    const b = $('dailyBtn'); const left = S.daily.nextAt - srvNow();
    if (left > 0) { b.disabled = true; b.textContent = tr('dailyIn', { t: hms(left) }); }
    else { b.disabled = false; b.textContent = tr('dailyBtn'); }
  }

  // ───────── wheel ─────────
  // Galaxy Orb wheel. Three canvases: back ring (static) · slices+labels+stars (rotates) · rim/shading/hub (static).
  const WHEEL_PAL = [['#312e81', '#6366f1'], ['#581c87', '#c084fc'], ['#831843', '#f472b6'], ['#1e3a8a', '#38bdf8'], ['#4c1d95', '#8b5cf6'], ['#9d174d', '#fb7185'], ['#92400e', '#fbbf24'], ['#134e4a', '#2dd4bf']];
  const COIN_PAL = ['#083344', '#22d3ee']; // coin slices are teal, like the coin task frames
  function wStar(ctx, cx, cy, R, r, fill) {
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r : R; ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }
  function drawWheel() {
    const TAU = Math.PI * 2; const slices = S.config.wheel; const n = slices.length; const arc = TAU / n;
    // 1) rotating disc
    const canvas = $('wheelCanvas'); const ctx = canvas.getContext('2d'); const c = canvas.width / 2; const R = c - 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save(); ctx.translate(c, c); ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.clip();
    slices.forEach((v, i) => {
      const a = i * arc - Math.PI / 2; const pal = v.t === 'coins' ? COIN_PAL : WHEEL_PAL[i % WHEEL_PAL.length];
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, a, a + arc); ctx.closePath(); ctx.fill();
    });
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // fixed star-dust pattern
    for (let i = 0; i < 110; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * R; ctx.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.6})`; ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, rnd() * 1.8 + 0.4, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2;
    for (let i = 0; i < n; i++) { const a = i * arc - Math.PI / 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); ctx.stroke(); }
    ctx.restore();
    const fs = R * 0.15;
    slices.forEach((v, i) => {
      const a = i * arc + arc / 2 - Math.PI / 2;
      ctx.save(); ctx.translate(c + Math.cos(a) * R * 0.66, c + Math.sin(a) * R * 0.66); ctx.rotate(a + Math.PI / 2);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.shadowColor = 'rgba(0,0,40,.9)'; ctx.shadowBlur = 8; ctx.fillStyle = '#fff';
      if (v.t === 'stars') { ctx.font = `800 ${fs}px sans-serif`; ctx.fillText(fmt(v.a), 0, -fs * 0.18); ctx.shadowBlur = 0; wStar(ctx, 0, fs * 0.95, fs * 0.42, fs * 0.18, '#fde047'); }
      else if (v.t === 'coins') { ctx.font = `800 ${fs}px sans-serif`; ctx.fillText(String(v.a), 0, -fs * 0.18); ctx.shadowBlur = 0; if (window.LotteryArt) { const ic = LotteryArt.coin(40); ctx.drawImage(ic, -fs * 0.45, fs * 0.45, fs * 0.9, fs * 0.9); } }
      else { ctx.shadowBlur = 0; ctx.font = `${fs * 1.2}px sans-serif`; ctx.fillText('💨', 0, 0); }
      ctx.restore();
    });
    // 2) static layers (ring behind / rim + sphere shading + hub + ring in front)
    const bk = $('wheelBack'); const bc = bk.getContext('2d'); const fx = $('wheelFx'); const fc = fx.getContext('2d');
    const m = bk.width / 2; const WR = R; const RR = WR * 1.17;
    bc.clearRect(0, 0, bk.width, bk.height); fc.clearRect(0, 0, fx.width, fx.height);
    bc.save(); bc.translate(m, m); bc.scale(1, 0.28); bc.strokeStyle = 'rgba(253,224,71,.35)'; bc.lineWidth = 20; bc.beginPath(); bc.arc(0, 0, RR, Math.PI, TAU); bc.stroke(); bc.restore();
    fc.save(); fc.translate(m, m);
    const sp = fc.createRadialGradient(-WR * 0.35, -WR * 0.4, WR * 0.1, 0, 0, WR);
    sp.addColorStop(0, 'rgba(255,255,255,.38)'); sp.addColorStop(0.35, 'rgba(255,255,255,0)'); sp.addColorStop(0.75, 'rgba(0,0,10,.1)'); sp.addColorStop(1, 'rgba(0,0,15,.6)');
    fc.fillStyle = sp; fc.beginPath(); fc.arc(0, 0, WR, 0, TAU); fc.fill();
    fc.save(); fc.strokeStyle = 'rgba(216,180,254,.95)'; fc.lineWidth = 7; fc.shadowColor = '#c084fc'; fc.shadowBlur = 28; fc.beginPath(); fc.arc(0, 0, WR - 1, 0, TAU); fc.stroke(); fc.restore();
    fc.save(); fc.scale(1, 0.28); fc.strokeStyle = 'rgba(253,224,71,.85)'; fc.lineWidth = 20; fc.shadowColor = '#fde047'; fc.shadowBlur = 24; fc.beginPath(); fc.arc(0, 0, RR, 0, Math.PI); fc.stroke(); fc.restore();
    const hg = fc.createRadialGradient(-WR * 0.04, -WR * 0.05, 3, 0, 0, WR * 0.18); hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.4, '#c4b5fd'); hg.addColorStop(1, '#4c1d95');
    fc.shadowColor = '#a855f7'; fc.shadowBlur = 30; fc.fillStyle = hg; fc.beginPath(); fc.arc(0, 0, WR * 0.17, 0, TAU); fc.fill(); fc.shadowBlur = 0;
    wStar(fc, 0, 0, WR * 0.1, WR * 0.042, '#fde047');
    fc.restore();
  }
  const spinClaim = { sessionId: '', readyAt: 0, busy: false };
  function renderWheelState() {
    const sp = S.spin; const b = $('spinBtn'); const cb = $('spinClaimBtn');
    $('wheelDesc').textContent = tr('wheelDesc', { n: fmt(sp.need), a: fmt(sp.progress), b: fmt(sp.need) });
    $('wheelBar').style.width = Math.min(100, (sp.progress / sp.need) * 100) + '%';
    if (spinning) return;
    const pend = sp.pending;
    b.disabled = !sp.ready || !!pend;
    b.textContent = sp.ready ? tr('spin') : tr('spinLocked', { n: fmt(sp.need - sp.progress) });
    cb.classList.toggle('hidden', !pend);
    if (!pend) { spinClaim.sessionId = ''; return; }
    const left = Math.ceil((spinClaim.readyAt - Date.now()) / 1000);
    const pn = pend.coins ? pend.prize : fmt(pend.prize);
    if (!spinClaim.sessionId) { cb.textContent = tr(pend.coins ? 'spinClaimAdCoins' : 'spinClaimAd', { n: pn }); cb.disabled = false; }
    else if (left > 0) { cb.textContent = tr('wait', { s: left }); cb.disabled = true; }
    else { cb.textContent = tr(pend.coins ? 'spinClaimGoCoins' : 'spinClaimGo', { n: pn }); cb.disabled = spinClaim.busy; }
  }
  async function spinWheel() {
    if (spinning || !S.spin.ready || S.spin.pending) return;
    spinning = true; const b = $('spinBtn'); const res = $('wheelResult'); b.disabled = true; res.className = 'warn wheel-result'; res.textContent = tr('spinning');
    try {
      const r = await api('/api/spin', {}); // no ad before the spin: the only ad comes after it
      // cumulative rotation: every spin keeps rotating forward and lands on the server's slice
      const n = S.config.wheel.length; const deg = 360 / n;
      const jitter = (Math.random() - 0.5) * deg * 0.6;
      const target = 360 - (r.index * deg + deg / 2) + jitter;
      wheelRot = wheelRot - (wheelRot % 360) + 360 * 6 + target;
      $('wheelCanvas').style.transform = `rotate(${wheelRot}deg)`;
      await new Promise((rs) => setTimeout(rs, 4200));
      spinning = false; spinClaim.sessionId = ''; applyState(r.state);
      if (r.prize > 0) { res.className = 'ok wheel-result'; res.textContent = r.coins ? tr('wonPendingCoins', { n: r.prize }) : tr('wonPending', { n: fmt(r.prize) }); haptic('success'); }
      else { res.className = 'err wheel-result'; res.textContent = tr('lost'); }
    } catch (e) { spinning = false; res.className = 'err wheel-result'; res.textContent = errText(e); refreshState(); }
  }
  // the prize is paid only after a second ad
  async function claimSpinPrize() {
    if (!S.spin.pending || spinClaim.busy) return;
    const res = $('wheelResult');
    if (!spinClaim.sessionId) {
      try {
        const st = await api('/api/spin/claim/start', {});
        spinClaim.sessionId = st.sessionId; spinClaim.readyAt = Date.now() + st.waitSec * 1000 + 400;
        res.className = 'warn wheel-result'; res.textContent = tr('spinAd'); openUrl(st.url);
      } catch (e) { res.className = 'err wheel-result'; res.textContent = errText(e); }
      return renderWheelState();
    }
    if (Date.now() < spinClaim.readyAt) return;
    spinClaim.busy = true; renderWheelState();
    try {
      const r = await api('/api/spin/claim', { sessionId: spinClaim.sessionId });
      spinClaim.sessionId = ''; spinClaim.busy = false; applyState(r.state);
      res.className = 'ok wheel-result'; res.textContent = r.coins ? tr('wonCoins', { n: r.prize }) : tr('won', { n: fmt(r.prize) }); haptic('success');
    } catch (e) {
      spinClaim.busy = false;
      if (e.code === 'TOO_EARLY') spinClaim.readyAt = Date.now() + (e.data.retryMs || 1000) + 300;
      else spinClaim.sessionId = '';
      res.className = 'err wheel-result'; res.textContent = errText(e); renderWheelState();
    }
  }

  // ───────── lucky boxes (lottery) ─────────
  const TIERS = ['gold', 'silver', 'bronze']; const MEDAL = { gold: '🥇', silver: '🥈', bronze: '🥉' };
  const lot = { sig: '', revealing: false, busy: false, rows: {}, boxesBuilt: false };
  const dhms = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(s / 86400); return (d ? d + ' · ' : '') + hms((s % 86400) * 1000); };
  function lotMsg(cls, text) { const m = $('lotMsg'); m.className = 'lot-msg ' + (cls || ''); m.textContent = text || ''; }
  function buildBoxes() {
    if (lot.boxesBuilt || !window.LotteryArt) return; lot.boxesBuilt = true;
    const wrap = $('vaultBoxes');
    for (let i = 0; i < 9; i++) {
      const b = el('button', 'vbox'); b.type = 'button'; b.dataset.i = i; b.setAttribute('aria-label', 'box ' + (i + 1));
      const art = el('div', 'art'); art.innerHTML = LotteryArt.boxSVG('v' + i); // static markup, no user data
      const prize = el('div', 'prize'); b.append(art, prize); b.addEventListener('click', () => openBox(i)); wrap.append(b);
    }
  }
  function renderLottery() {
    const L = S && S.lottery; if (!L || !window.LotteryArt) return;
    buildBoxes();
    $('lotCoins').textContent = String(S.coins || 0);
    $('lotPrizes').innerHTML = rich(tr('lotPrizes', { g: fmt(L.prizeCaps.gold), s: fmt(L.prizeCaps.silver), b: fmt(L.prizeCaps.bronze) }));
    const rare = $('lotRare'); const rsig = lang + '|' + TIERS.map((t) => L.chances[t]).join(',');
    if (rare.dataset.sig !== rsig) { // small legend under the boxes: how rare each piece is (from the admin-configured chances)
      rare.dataset.sig = rsig; rare.replaceChildren();
      const sum = TIERS.reduce((a, t) => a + (L.chances[t] || 0), 0) || 1; const row = el('div', 'rare-row');
      TIERS.forEach((t) => { const pct = (L.chances[t] || 0) / sum * 100; const s = el('span', 'rare-i'); s.append(LotteryArt.gem(t, 16), document.createTextNode(tr('tier_' + t) + ' ' + (+pct.toFixed(1)).toLocaleString(lang) + (lang === 'fa' ? '٪' : '%'))); row.append(s); });
      rare.append(row, el('div', 'rare-note', tr('lotRare')));
    }
    // tickets: rebuilt only when the pieces (or the language) change
    const per = L.perTicket; const sig = lang + '|' + TIERS.map((t) => L.pieces[t]).join(',') + '|' + per + '|' + L.maxTickets;
    if (sig !== lot.sig) {
      lot.sig = sig; const box = $('lotTix'); box.replaceChildren();
      TIERS.forEach((t) => {
        const p = L.pieces[t]; const done = Math.min(L.maxTickets, Math.floor(p / per)); const cur = p >= L.maxTickets * per ? 0 : p % per;
        const w = el('div', 'tk ' + t); const hd = el('div', 'hd'); const r = el('div', 'r'); r.append(el('span', 'tn', tr('tier_' + t)));
        const ic = el('span', 'ic'); for (let k = 0; k < L.maxTickets; k++) ic.append(LotteryArt.mini(t, k < done)); r.append(ic, el('small', '', tr('lotTickets', { n: done })));
        hd.append(r, el('small', '', tr('lotPieces', { a: cur, b: per, p: Math.round((cur / per) * 100) })));
        const pic = el('div', 'pic'); pic.append(LotteryArt.ticketCanvas(t, per === 9 ? cur : Math.round((cur / per) * 9), 358, 150));
        w.append(hd, pic); box.append(w);
      });
    }
    // vault: blurred until a box has been paid for
    const unlocked = L.pendingBox || lot.revealing; $('vault').classList.toggle('locked', !unlocked);
    const ub = $('unlockBtn'); ub.replaceChildren(el('span', '', tr('lotUnlock')), LotteryArt.coin(26), el('span', '', String(L.boxCost)));
    const ended = L.event.ended; ub.disabled = lot.busy || !L.enabled || ended || L.boxesLeft <= 0 || S.coins < L.boxCost;
    if (!lot.revealing) $('vaultHint').textContent = L.pendingBox ? tr('lotPick') : '';
    tickLot();
  }
  function tickLot() {
    const L = S && S.lottery; if (!L) return;
    const left = L.event.endAt - srvNow(); $('lotTimer').textContent = left > 0 ? dhms(left) : '00:00:00';
    if (left <= 0 && !lot.refetch) { lot.refetch = true; setTimeout(() => { refreshState().then(() => { lot.refetch = false; }); }, 6000); lotMsg('warn', tr('lotEventEnded')); }
  }
  async function unlockBoxes() {
    if (lot.busy) return; lot.busy = true; lotMsg('', '');
    try { const r = await api('/api/lottery/unlock', {}); lot.busy = false; applyState(r.state); haptic('success'); }
    catch (e) { lot.busy = false; lotMsg('err', errText(e)); refreshState(); }
  }
  // cosmetic layout of the other 8 boxes: 1 gold + 3 silver + 5 bronze in total, the picked box holds what the server rolled
  function layoutFor(tier, i) {
    const pool = ['gold', 'silver', 'silver', 'silver', 'bronze', 'bronze', 'bronze', 'bronze', 'bronze']; pool.splice(pool.indexOf(tier), 1);
    for (let k = pool.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
    const out = []; for (let k = 0; k < 9; k++) out.push(k === i ? tier : pool.pop()); return out;
  }
  const FX = { bronze: { n: 8, ms: 2600, dist: 110 }, silver: { n: 20, ms: 3400, dist: 150 }, gold: { n: 44, ms: 4600, dist: 190 } };
  function haptics(tier) {
    const h = tg && tg.HapticFeedback; if (!h) return;
    try {
      if (tier === 'bronze') h.impactOccurred('light');
      else if (tier === 'silver') { h.impactOccurred('medium'); setTimeout(() => h.notificationOccurred('success'), 450); }
      else { h.impactOccurred('heavy'); [250, 500, 750].forEach((t) => setTimeout(() => h.impactOccurred('heavy'), t)); setTimeout(() => h.notificationOccurred('success'), 1000); }
    } catch { /* ignore */ }
  }
  // the reveal: the box shakes, the lid flips open, the ticket piece rises out — richer for every tier
  function playReveal(tier, done) {
    const st = $('lotStage'); st.replaceChildren(); const fx = FX[tier];
    const sc = el('div', 'st-scene t-' + tier);
    const box = el('div', 'st-box'); box.innerHTML = LotteryArt.boxSVG('st'); // static markup, no user data
    const piece = el('div', 'st-piece'); piece.append(LotteryArt.pieceCanvas(tier, 150, 96));
    sc.append(el('div', 'st-rays'), el('div', 'st-glow'), el('div', 'st-flash'), box, piece);
    for (let k = 0; k < fx.n; k++) {
      let p; if (tier === 'gold' && k % 5 === 0) p = LotteryArt.coin(16); else p = el('i', 'st-p', ['✦', '★', '●'][k % (tier === 'bronze' ? 1 : 3)]);
      p.classList.add('st-p'); const ang = Math.random() * Math.PI * 2, d = fx.dist * (0.45 + Math.random() * 0.75);
      p.style.setProperty('--dx', Math.round(Math.cos(ang) * d) + 'px'); p.style.setProperty('--dy', Math.round(Math.sin(ang) * d - 40) + 'px');
      p.style.setProperty('--r', Math.round(Math.random() * 540 - 270) + 'deg'); p.style.setProperty('--d', (0.55 + Math.random() * 0.5).toFixed(2) + 's'); p.style.setProperty('--s', (0.7 + Math.random() * 0.9).toFixed(2));
      sc.append(p);
    }
    const lab = el('div', 'st-label'); lab.append(LotteryArt.gem(tier, 34), el('span', '', tr('lotGot', { t: tr('tier_' + tier) }))); sc.append(lab, el('div', 'st-tap', tr('lotTap')));
    st.append(sc); st.classList.add('open'); void sc.offsetWidth; sc.classList.add('go'); haptics(tier);
    let closed = false; const close = () => { if (closed) return; closed = true; st.classList.remove('open'); st.replaceChildren(); done(); };
    const t = setTimeout(close, fx.ms); st.onclick = () => { if (sc.classList.contains('go') && Date.now() - t0 > 900) { clearTimeout(t); close(); } }; const t0 = Date.now();
  }
  async function openBox(i) {
    if (lot.busy || lot.revealing || !S.lottery.pendingBox) return; lot.busy = true; lotMsg('', '');
    try {
      const r = await api('/api/lottery/open', {}); lot.busy = false; lot.revealing = true;
      const boxes = $('vaultBoxes').children; const lay = layoutFor(r.tier, i);
      for (let k = 0; k < boxes.length; k++) boxes[k].classList.toggle('picked', k === i);
      $('vaultHint').textContent = '';
      applyState(r.state);
      playReveal(r.tier, () => {
        // after the show: every box opens and shows what it held
        for (let k = 0; k < boxes.length; k++) { const b = boxes[k]; b.classList.add('open', 't-' + lay[k]); b.classList.toggle('faded', k !== i); b.querySelector('.prize').replaceChildren(LotteryArt.gem(lay[k], 26)); }
        $('vaultHint').textContent = tr('lotGot', { t: tr('tier_' + r.tier) });
        setTimeout(() => { lot.revealing = false; for (const b of boxes) { b.className = 'vbox'; b.querySelector('.prize').replaceChildren(); } $('vaultHint').textContent = ''; renderLottery(); }, 2600);
      });
    } catch (e) { lot.busy = false; lotMsg('err', errText(e)); refreshState(); }
  }
  function openLotModal(title, bodyNodes) {
    $('lotModalTitle').textContent = title; $('lotModalBody').replaceChildren(...bodyNodes); $('lotModal').classList.add('open');
  }
  const closeLotModal = () => $('lotModal').classList.remove('open');
  function showConvert() {
    const L = S.lottery; const rows = [['bronze', 'silver', L.convert.bronzeToSilver], ['silver', 'gold', L.convert.silverToGold]];
    const nodes = rows.map(([a, b, n]) => {
      const row = el('div', 'lot-row'); row.append(el('span', '', tr('lotConvertRow', { n, a: tr('tier_' + a), b: tr('tier_' + b) })));
      const btn = el('button', '', tr('lotDoConvert')); btn.type = 'button'; btn.disabled = L.pieces[a] < n || L.pieces[b] >= L.maxTickets * L.perTicket;
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try { const r = await api('/api/lottery/convert', { from: a }); applyState(r.state); lotMsg('ok', tr('lotConverted', { t: tr('tier_' + b) })); closeLotModal(); haptic('success'); }
        catch (e) { lotMsg('err', errText(e)); closeLotModal(); refreshState(); }
      });
      row.append(btn); return row;
    });
    openLotModal(tr('lotConvertTitle'), nodes);
  }
  function showLast() {
    const last = S.lottery.last; const nodes = [];
    if (!last) nodes.push(el('p', 'hint center', tr('lotNoLast')));
    else {
      TIERS.forEach((t) => { if (last.prizes[t] > 0) { const kv = el('div', 'lot-kv'); kv.append(el('span', '', MEDAL[t] + ' ' + tr('tier_' + t)), el('b', '', fmt(last.prizes[t]) + ' ⭐')); nodes.push(kv); } });
      const wins = last.mine.filter((m) => m.kind === 'win'); const cons = last.mine.filter((m) => m.kind === 'consolation').reduce((a, m) => a + m.amount, 0);
      wins.forEach((w) => nodes.push(el('p', 'ok center', tr('lotYouWon', { n: fmt(w.amount), t: tr('tier_' + w.tier) }))));
      if (cons > 0) nodes.push(el('p', 'warn center', tr('lotConsol', { n: fmt(cons) })));
      if (!wins.length && cons <= 0) nodes.push(el('p', 'hint center', last.joined ? tr('lotNoWin') : tr('lotNothing')));
      nodes.push(el('p', 'lot-seed', tr('lotSeed')), el('p', 'lot-seed', 'seed: ' + last.seed), el('p', 'lot-seed', 'sha256: ' + last.seedHash));
    }
    openLotModal(tr('lotLastTitle'), nodes);
  }

  // ───────── referral / league / wallet ─────────
  async function copyRef() {
    if (!S.refs.link) { $('refStatus').textContent = tr('refNoLink'); return; }
    try { await navigator.clipboard.writeText(S.refs.link); }
    catch { const i = $('refLinkInput'); i.select(); document.execCommand && document.execCommand('copy'); }
    $('refStatus').textContent = tr('copied'); haptic('success');
  }
  async function loadLeague() {
    try {
      const r = await api('/api/league'); const box = $('leagueList'); box.replaceChildren();
      if (!r.top.length) { box.append(el('div', 'hint center', tr('leagueEmpty'))); return; }
      r.top.forEach((row) => {
        const d = el('div', 'leaderboard-item' + (row.rank <= 3 ? ' top-' + row.rank : '') + (row.me ? ' me' : ''));
        d.append(el('span', 'rank-badge', ['🥇', '🥈', '🥉'][row.rank - 1] || String(row.rank)), el('span', 'name', row.name + (row.me ? ' ' + tr('you') : '')));
        d.append(el('span', row.rank <= 3 ? 'prize' : 'score', row.rank <= 3 ? '🎁 ' + fmt(r.prizes[row.rank - 1]) + ' ⭐' : fmt(row.score) + ' ⭐'));
        box.append(d);
      });
      $('userRank').textContent = r.me.rank ? '#' + r.me.rank : '—'; $('userScore').textContent = fmt(r.me.score);
    } catch { /* ignore */ }
  }
  function renderWithdrawals() {
    const box = $('wdList'); box.replaceChildren();
    const all = S.withdrawals; const shown = all.slice(0, 3);
    const line = (w) => {
      const row = el('div', 'wd-row'); row.append(el('span', '', (w.gift_name ? w.gift_name + ' · ' : w.type === 'crypto' ? '💎 ' + w.crypto_net + ' ≈ $' + w.crypto_usd + ' · ' : '') + fmt(w.amount) + ' ⭐ · ' + new Date(w.created_at).toLocaleDateString(lang)), el('span', 'st-' + w.status, tr('st_' + w.status)));
      return row;
    };
    shown.forEach((w) => box.append(line(w)));
    if (all.length > shown.length) {
      const more = el('button', 'wd-more', tr('showAll') + ' (' + all.length + ')'); more.type = 'button';
      more.addEventListener('click', () => { box.replaceChildren(); all.forEach((w) => box.append(line(w))); box.classList.add('wd-scroll'); });
      box.append(more);
    }
  }
  // gift payout: the user picks the Telegram gift; its price becomes the amount
  let giftList = null;
  async function loadGifts() {
    if (giftList) return; const sel = $('giftSelect');
    try { const r = await api('/api/gifts'); giftList = r.gifts.filter((g) => g.stars * 1000 >= S.config.minWithdraw); } catch { giftList = []; }
    sel.replaceChildren(...giftList.map((g) => { const o = el('option', '', `${g.emoji}  ${g.stars} ⭐`); o.value = g.id; return o; }));
    syncPayout();
  }
  function syncPayoutOptions() {
    const p = (S.config && S.config.payout) || { gift: true, balance: true, crypto: false, nets: [] }; const sel = $('payoutType');
    [...sel.options].forEach((o) => { o.hidden = o.disabled = !p[o.value]; });
    if (!p[sel.value]) { const f = [...sel.options].find((o) => !o.disabled); if (f) sel.value = f.value; }
    const none = ![...sel.options].some((o) => !o.disabled); $('withdrawBtn').disabled = none; sel.disabled = none;
    const ns = $('cryptoNet'); if (ns.options.length !== (p.nets || []).length) ns.replaceChildren(...(p.nets || []).map((n) => { const o = el('option', '', 'USDT · ' + n); o.value = n; return o; }));
    syncPayout();
  }
  function syncPayout() {
    const cr = $('payoutType').value === 'crypto'; $('cryptoField').classList.toggle('hidden', !cr);
    if (cr) { const p = S.config.payout; const v = parseFloat($('withdrawAmount').value); const usd = Number.isFinite(v) ? Math.floor(v * p.rate * 100) / 100 : 0; $('cryptoUsd').textContent = tr('cryptoUsd', { usd: usd.toFixed(2), min: p.minUsd, rate: p.rate }); }
    const gift = $('payoutType').value === 'gift'; $('giftField').classList.toggle('hidden', !gift); const amt = $('withdrawAmount'); amt.readOnly = gift;
    if (gift) { const g = (giftList || []).find((x) => x.id === $('giftSelect').value); amt.value = g ? String(g.stars) : ''; if (!giftList) loadGifts(); }
  }
  async function requestWithdrawal() {
    const sm = $('statusMsg'); const gift = $('payoutType').value === 'gift'; const crypto = $('payoutType').value === 'crypto'; const v = parseFloat($('withdrawAmount').value);
    const amount_m = Math.round(v * 1000);
    if (!Number.isFinite(v) || amount_m < S.config.minWithdraw) { sm.className = 'err'; sm.textContent = tr('e_MIN_WITHDRAW'); return; }
    try {
      const r = await api('/api/withdraw', gift ? { type: 'gift', gift_id: $('giftSelect').value } : crypto ? { amount_m, type: 'crypto', net: $('cryptoNet').value, address: $('cryptoAddr').value.trim() } : { amount_m, type: 'balance' });
      applyState(r.state); sm.className = 'ok'; sm.textContent = tr('wdOk', { n: fmt(amount_m) }); $('withdrawAmount').value = ''; $('cryptoAddr').value = ''; syncPayout(); haptic('success');
    } catch (e) { sm.className = 'err'; sm.textContent = errText(e); }
  }

  // ───────── UI wiring ─────────
  function switchTab(name) {
    document.querySelectorAll('.tab-content').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach((i) => { const on = i.dataset.tab === name; i.classList.toggle('active', on); if (on) i.setAttribute('aria-current', 'page'); else i.removeAttribute('aria-current'); });
    $('tab-' + name).classList.add('active'); $('statusMsg').textContent = '';
    if (name === 'league') loadLeague();
    if (tg && tg.BackButton) { name === 'home' ? tg.BackButton.hide() : tg.BackButton.show(); }
  }
  function toggleModal(open) {
    const m = $('settingsModal'); m.classList.toggle('open', open);
    if (open) $('langSelect').focus(); else $('settingsBtn').focus();
  }
  let leagueRefetched = false;
  function renderLeagueTimer() {
    if (!S) return;
    const ms = Math.max(0, S.league.endsAt - srvNow());
    const mins = Math.floor(ms / 60000);
    $('cdD').textContent = String(Math.floor(mins / 1440));
    $('cdH').textContent = String(Math.floor((mins % 1440) / 60));
    $('cdM').textContent = String(mins % 60);
    if (ms === 0 && !leagueRefetched) { leagueRefetched = true; setTimeout(() => { refreshState().then(() => { leagueRefetched = false; }); loadLeague(); }, 5000); }
  }
  function tick() {
    if (!S) return;
    refreshDaily();
    if (S.adsg) renderAdsg();
    if (S.giga) renderGiga();
    renderLeagueTimer();
    if (S.spin.pending) renderWheelState();
    tickLot();
    Object.keys(cards).forEach(refreshCard);
  }
  let toastTimer = 0;
  function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3500); haptic('success'); }
  function notice(text) { const n = $('noticeScreen'); n.textContent = text; n.classList.remove('hidden'); $('loadingScreen').style.display = 'none'; }

  function wire() {
    document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    document.querySelectorAll('.section-toggle-btn').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('.home-sub-section').forEach((s) => s.classList.remove('active'));
      document.querySelectorAll('.section-toggle-btn').forEach((x) => x.classList.remove('active'));
      $('home-sec-' + b.dataset.sec).classList.add('active'); b.classList.add('active');
    }));
    $('settingsBtn').addEventListener('click', () => toggleModal(true));
    $('closeModal').addEventListener('click', () => toggleModal(false));
    $('settingsModal').addEventListener('click', (e) => { if (e.target === $('settingsModal')) toggleModal(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { toggleModal(false); closeLotModal(); } });
    $('langSelect').addEventListener('change', (e) => applyLang(e.target.value));
    $('dailyBtn').addEventListener('click', claimDaily); $('adsgBtn').addEventListener('click', watchAdsg); $('gigaBtn').addEventListener('click', watchGiga);
    $('captchaBtn').addEventListener('click', submitCaptcha);
    $('captchaInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitCaptcha(); });
    $('copyBtn').addEventListener('click', copyRef);
    $('spinBtn').addEventListener('click', spinWheel);
    $('spinClaimBtn').addEventListener('click', claimSpinPrize);
    $('withdrawBtn').addEventListener('click', requestWithdrawal);
    $('payoutType').addEventListener('change', syncPayout); $('withdrawAmount').addEventListener('input', syncPayout);
    $('giftSelect').addEventListener('change', syncPayout);
    $('unlockBtn').addEventListener('click', unlockBoxes);
    $('convertBtn').addEventListener('click', showConvert);
    $('lastBtn').addEventListener('click', showLast);
    $('lotModalClose').addEventListener('click', closeLotModal);
    $('lotModal').addEventListener('click', (e) => { if (e.target === $('lotModal')) closeLotModal(); });
    if (tg && tg.BackButton) tg.BackButton.onClick(() => switchTab('home'));
  }

  async function init() {
    wire(); applyLang(detectLang());
    if (!authHeader()) { notice(tr('openInTg')); return; }
    [deviceId, fingerprint] = await Promise.all([loadDeviceId(), computeFingerprint()]);
    try {
      const r = await api('/api/auth', {});
      applyState(r.state);
      document.body.classList.remove('loading'); const ls = $('loadingScreen'); ls.style.opacity = '0'; setTimeout(() => { ls.style.display = 'none'; }, 500);
      setInterval(tick, 1000);
      setInterval(() => { if (!document.hidden && !spinning) refreshState(); }, 60000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshState(); });
    } catch (e) { notice(errText(e)); }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
